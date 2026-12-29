// User login: scrypt password hashes and random session tokens stored in SQLite.
// There is no public sign-up. Accounts come from create-user.js or the
// ADMIN_USERNAME / ADMIN_PASSWORD environment variables.
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

const SESSION_MS = 8 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 200;
const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

const run = (db, sql, params = []) => new Promise((resolve, reject) => {
    db.run(sql, params, (err) => (err ? reject(err) : resolve()));
});
const get = (db, sql, params = []) => new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
});

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hashPassword = async (password, salt) => (await scrypt(password, salt, 64)).toString('hex');

async function createTables(db) {
    await run(db, `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        salt TEXT NOT NULL,
        password_hash TEXT NOT NULL
    )`);
    await run(db, `CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    )`);
}

// Creates the user, or changes the password and signs out their sessions
async function saveUser(db, username, password) {
    if (!username || username.length > 100) {
        throw new Error('Username must be 1-100 characters');
    }
    if (!password || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
        throw new Error(`Password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters`);
    }
    const existing = await get(db, 'SELECT * FROM users WHERE username = ?', [username]);
    if (existing && existing.password_hash === await hashPassword(password, existing.salt)) return;

    const salt = crypto.randomBytes(16).toString('hex');
    await run(db, `INSERT INTO users (username, salt, password_hash) VALUES (?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET salt = excluded.salt, password_hash = excluded.password_hash`,
        [username, salt, await hashPassword(password, salt)]);
    if (existing) await run(db, 'DELETE FROM sessions WHERE user_id = ?', [existing.id]);
}

// Failed logins per address and username. Held in memory, so a restart clears it.
const failures = new Map();

async function login(db, req, res) {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' ||
        username.length > 100 || password.length > MAX_PASSWORD_LENGTH) {
        return res.status(400).json({ error: 'username and password are required' });
    }

    const now = Date.now();
    for (const [key, entry] of failures) {
        if (entry.resetAt <= now) failures.delete(key);
    }
    const key = `${req.ip} ${username}`;
    const entry = failures.get(key) || { count: 0, resetAt: now + LOCKOUT_MS };
    if (entry.count >= MAX_FAILURES) {
        return res.status(429).json({ error: 'Too many failed logins. Try again later.' });
    }
    // Count the attempt before any await, so parallel guesses cannot slip past
    entry.count += 1;
    failures.set(key, entry);

    const user = await get(db, 'SELECT * FROM users WHERE username = ?', [username]);
    // Hash even for unknown users, so response time does not reveal which names exist
    const actual = await hashPassword(password, user ? user.salt : 'no-such-user');
    const valid = user && crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(user.password_hash, 'hex'));
    if (!valid) {
        return res.status(401).json({ error: 'Invalid username or password' });
    }
    failures.delete(key);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + SESSION_MS;
    await run(db, 'DELETE FROM sessions WHERE expires_at <= ?', [now]);
    await run(db, 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        [sha256(token), user.id, expiresAt]);
    res.json({ token, expiresAt: new Date(expiresAt).toISOString() });
}

// Expects "Authorization: Bearer <token>"
function requireAuth(db) {
    return async (req, res, next) => {
        const match = /^Bearer ([0-9a-f]{64})$/.exec(req.get('authorization') || '');
        const session = match && await get(db,
            'SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?',
            [sha256(match[1]), Date.now()]);
        if (!session) {
            return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Login required' });
        }
        req.tokenHash = session.token_hash;
        next();
    };
}

async function logout(db, req, res) {
    await run(db, 'DELETE FROM sessions WHERE token_hash = ?', [req.tokenHash]);
    res.status(204).end();
}

module.exports = { createTables, saveUser, login, logout, requireAuth };
