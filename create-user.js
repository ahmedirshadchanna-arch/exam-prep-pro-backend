// Create a user, or reset their password:  node create-user.js <username>
// The password is typed at the prompt so it never lands in shell history.
const path = require('path');
const readline = require('readline');
const sqlite3 = require('sqlite3');
const { createTables, saveUser } = require('./auth');

const username = process.argv[2];
if (!username) {
    console.error('Usage: node create-user.js <username>');
    process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
rl._writeToOutput = (text) => { if (!muted) process.stdout.write(text); };

rl.question('Password (hidden, at least 12 characters): ', async (password) => {
    rl.close();
    process.stdout.write('\n');
    const db = new sqlite3.Database(path.join(__dirname, 'curriculum.db'));
    try {
        await createTables(db);
        await saveUser(db, username, password);
        console.log(`Saved user "${username}"`);
    } catch (err) {
        console.error(err.message);
        process.exitCode = 1;
    } finally {
        db.close();
    }
});
muted = true;
