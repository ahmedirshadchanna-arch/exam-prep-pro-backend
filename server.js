const express = require('express');
const cors = require('cors');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const auth = require('./auth');

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Setup Multer for file uploads
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const PARSER_TIMEOUT_MS = 60 * 1000;
// Letters, numbers, spaces and common punctuation; must start with a letter or number
const DOMAIN_PATTERN = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _&().,'-]{0,99}$/u;

const upload = multer({
    dest: path.join(__dirname, 'uploads'),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 1024 },
    fileFilter: (req, file, cb) => {
        if (path.extname(file.originalname).toLowerCase() !== '.xlsx') {
            const err = new Error('Only .xlsx files are accepted');
            err.status = 415;
            return cb(err);
        }
        cb(null, true);
    }
});

function removeUpload(filePath) {
    fs.unlink(filePath, (err) => {
        if (err) console.error(`Failed to delete upload ${filePath}: ${err.message}`);
    });
}

// Initialize SQLite DB
const dbFile = path.join(__dirname, 'curriculum.db');
const db = new sqlite3.Database(dbFile, (err) => {
    if (err) {
        console.error("Error opening database " + err.message);
    } else {
        db.run(`CREATE TABLE IF NOT EXISTS subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE
        )`);
        db.run(`CREATE TABLE IF NOT EXISTS strands (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER,
            name TEXT,
            FOREIGN KEY(subject_id) REFERENCES subjects(id)
        )`);
        db.run(`CREATE TABLE IF NOT EXISTS competencies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            strand_id INTEGER,
            name TEXT,
            FOREIGN KEY(strand_id) REFERENCES strands(id)
        )`);
        db.run(`CREATE TABLE IF NOT EXISTS learning_objectives (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            competency_id INTEGER,
            objective TEXT,
            grade TEXT
        )`);
        db.run(`CREATE TABLE IF NOT EXISTS content_blocks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            objective_id INTEGER,
            type TEXT,
            content TEXT,
            ao_level TEXT,
            FOREIGN KEY(objective_id) REFERENCES learning_objectives(id)
        )`);

        // Login tables, plus the admin account from the environment if configured
        const { ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
        auth.createTables(db)
            .then(() => ADMIN_USERNAME && ADMIN_PASSWORD
                ? auth.saveUser(db, ADMIN_USERNAME, ADMIN_PASSWORD)
                : null)
            .catch((e) => console.error('Error setting up login: ' + e.message));
    }
});

app.post('/api/auth/login', (req, res) => auth.login(db, req, res));
app.post('/api/auth/logout', auth.requireAuth(db), (req, res) => auth.logout(db, req, res));

// Endpoint to upload and parse Excel Domain
// Login is checked first, so anonymous uploads are never written to disk
app.post('/api/domain/import', auth.requireAuth(db), upload.single('excel_file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const filePath = req.file.path;

    // e.g., 'Physics', 'Mathematics'. Not a string if missing or sent more than once.
    const rawDomain = req.body.domain;
    const domainName = typeof rawDomain === 'string' ? rawDomain.trim() : '';
    if (!DOMAIN_PATTERN.test(domainName)) {
        removeUpload(filePath);
        return res.status(400).json({ error: 'A valid "domain" field is required (1-100 characters)' });
    }

    // Call Python Parser using python3 (native cloud environment).
    // Arguments are passed as an array, so no shell ever interprets them.
    const pythonScript = path.join(__dirname, 'parser.py');
    const args = [pythonScript, filePath, domainName, dbFile];

    execFile('python3', args, { timeout: PARSER_TIMEOUT_MS }, (error, stdout, stderr) => {
        // Cleanup uploaded file
        removeUpload(filePath);

        if (error) {
            // Details stay in the server log
            console.error(`Parser error: ${error.message}\n${stdout}`);
            return res.status(500).json({ error: 'Failed to process Excel file' });
        }
        res.json({ message: 'Domain imported successfully', output: stdout });
    });
});

// Endpoint to fetch full hierarchy for Student Player
app.get('/api/curriculum/:domain', (req, res) => {
    const domain = req.params.domain;
    db.get('SELECT id FROM subjects WHERE name = ?', [domain], (err, subject) => {
        if (err || !subject) return res.status(404).json({ error: 'Domain not found' });
        
        db.all('SELECT * FROM strands WHERE subject_id = ?', [subject.id], (err, strands) => {
            if (err) return res.status(500).json({ error: err.message });
            // For brevity in this skeleton, returning strands. 
            // We would do JOINs to get full tree.
            res.json({ domain, strands });
        });
    });
});

// Return upload and request errors as JSON, without stack traces
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof multer.MulterError) {
        const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({ error: err.message });
    }
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status < 500 ? err.message : 'Internal server error' });
});

app.listen(port, () => {
    console.log(`Curriculum Engine Backend running on http://localhost:${port}`);
});
