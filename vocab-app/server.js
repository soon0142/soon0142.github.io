const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Connect to SQLite database (creates vocab.db automatically)
const db = new sqlite3.Database('./vocab.db', (err) => {
    if (err) console.error('Database error:', err.message);
    else console.log('Connected to SQLite database.');
});

// Create vocabulary table
db.run(`
    CREATE TABLE IF NOT EXISTS vocabulary (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        word TEXT NOT NULL,
        part_of_speech TEXT,
        definition TEXT NOT NULL,
        example TEXT
    )
`);

// Add a new word
app.post('/api/words', (req, res) => {
    const { word, part_of_speech, definition, example } = req.body;
    if (!word || !definition) {
        return res.status(400).json({ error: 'Word and definition are required.' });
    }

    const sql = `INSERT INTO vocabulary (word, part_of_speech, definition, example) VALUES (?, ?, ?, ?)`;
    db.run(sql, [word.trim(), part_of_speech, definition.trim(), (example || '').trim()], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, word, part_of_speech, definition, example });
    });
});

// Search or list all words
app.get('/api/words', (req, res) => {
    const search = req.query.q ? `%${req.query.q}%` : '%';
    const sql = `
        SELECT * FROM vocabulary 
        WHERE word LIKE ? OR definition LIKE ? 
        ORDER BY word ASC
    `;
    db.all(sql, [search, search], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// Delete a word
app.delete('/api/words/:id', (req, res) => {
    db.run(`DELETE FROM vocabulary WHERE id = ?`, req.params.id, function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ deleted: this.changes });
    });
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
