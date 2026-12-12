import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@libsql/client';

dotenv.config();

const app = express();
app.use(cors()); // Allows your GitHub Pages frontend to call this API
app.use(express.json()); // Allows parsing JSON bodies from fetch() requests

// 1. Connect to Turso
const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// 2. Create the table automatically if it doesn't exist
await db.execute(`
  CREATE TABLE IF NOT EXISTS words (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word TEXT NOT NULL,
    definition TEXT NOT NULL
  )
`);

// 3. GET all records
app.get('/api/words', async (req, res) => {
  try {
    const result = await db.execute('SELECT * FROM words ORDER BY id DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. POST (Add) a new record
app.post('/api/words', async (req, res) => {
  const { word, definition } = req.body;
  try {
    const result = await db.execute({
      sql: 'INSERT INTO words (word, definition) VALUES (?, ?) RETURNING *',
      args: [word, definition],
    });
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. PUT (Edit) an existing record
app.put('/api/words/:id', async (req, res) => {
  const { id } = req.params;
  const { word, definition } = req.body;
  try {
    await db.execute({
      sql: 'UPDATE words SET word = ?, definition = ? WHERE id = ?',
      args: [word, definition, id],
    });
    res.json({ message: 'Updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. DELETE a record
app.delete('/api/words/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.execute({
      sql: 'DELETE FROM words WHERE id = ?',
      args: [id],
    });
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
