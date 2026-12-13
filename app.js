const configPanel = document.getElementById('config-panel');
const configForm = document.getElementById('config-form');
const dbUrlInput = document.getElementById('db-url');
const dbTokenInput = document.getElementById('db-token');
const vocabForm = document.getElementById('vocab-form');
const searchInput = document.getElementById('search-input');
const wordList = document.getElementById('word-list');
const statusMsg = document.getElementById('status-msg');

// Load saved credentials from browser localStorage
let tursoUrl = localStorage.getItem('turso_url') || '';
let tursoToken = localStorage.getItem('turso_token') || '';

if (tursoUrl && tursoToken) {
    dbUrlInput.value = tursoUrl;
    dbTokenInput.value = tursoToken;
    configPanel.open = false;
}

// Save Turso credentials
configForm.addEventListener('submit', (e) => {
    e.preventDefault();
    // Convert libsql:// to https:// for browser fetch
    tursoUrl = dbUrlInput.value.trim().replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
    tursoToken = dbTokenInput.value.trim();

    localStorage.setItem('turso_url', tursoUrl);
    localStorage.setItem('turso_token', tursoToken);
    configPanel.open = false;
    loadWords();
});

// Execute SQL query against Turso HTTP API
async function executeSql(sql, args = []) {
    if (!tursoUrl || !tursoToken) {
        statusMsg.textContent = 'Enter your Turso Database URL and Auth Token above to connect.';
        return null;
    }

    const formattedArgs = args.map(val => {
        if (val === null || val === undefined) return { type: 'null' };
        if (typeof val === 'number') return { type: 'integer', value: String(val) };
        return { type: 'text', value: String(val) };
    });

    const response = await fetch(`${tursoUrl}/v2/pipeline`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${tursoToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            requests: [
                { type: 'execute', stmt: { sql, args: formattedArgs } },
                { type: 'close' }
            ]
        })
    });

    if (!response.ok) {
        throw new Error(`Turso API error: ${response.status}`);
    }

    const data = await response.json();
    const res = data.results[0];
    if (res.type === 'error') {
        throw new Error(res.error.message);
    }
    return res.response.result;
}

// Fetch and render words
async function loadWords(query = '') {
    try {
        statusMsg.textContent = 'Loading from Turso...';
        const searchTerm = `%${query.trim()}%`;
        const result = await executeSql(
            `SELECT id, word, part_of_speech, definition, example 
             FROM vocabulary 
             WHERE word LIKE ? OR definition LIKE ? 
             ORDER BY word COLLATE NOCASE ASC`,
            [searchTerm, searchTerm]
        );

        if (!result) return;

        wordList.innerHTML = '';
        statusMsg.textContent = '';

        if (result.rows.length === 0) {
            statusMsg.textContent = 'No vocabulary words found.';
            return;
        }

        result.rows.forEach(row => {
            const [id, word, pos, definition, example] = row.map(cell => cell.value);
            const div = document.createElement('div');
            div.className = 'word-item';
            div.innerHTML = `
                <div>
                    <div class="word-header">
                        <span class="word-title">${escapeHTML(word)}</span>
                        <span class="pos-tag">${escapeHTML(pos || '')}</span>
                    </div>
                    <p>${escapeHTML(definition)}</p>
                    ${example ? `<p class="example-text">"${escapeHTML(example)}"</p>` : ''}
                </div>
                <button class="delete-btn" data-id="${id}">Delete</button>
            `;
            wordList.appendChild(div);
        });
    } catch (err) {
        statusMsg.textContent = `Connection failed: ${err.message}`;
    }
}

// Add a new word
vocabForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const word = document.getElementById('word').value.trim();
    const pos = document.getElementById('part-of-speech').value;
    const definition = document.getElementById('definition').value.trim();
    const example = document.getElementById('example').value.trim();

    if (!word || !definition) return;

    try {
        await executeSql(
            `INSERT INTO vocabulary (word, part_of_speech, definition, example) VALUES (?, ?, ?, ?)`,
            [word, pos, definition, example]
        );
        vocabForm.reset();
        loadWords(searchInput.value);
    } catch (err) {
        alert(`Error saving word: ${err.message}`);
    }
});

// Live search
searchInput.addEventListener('input', (e) => {
    loadWords(e.target.value);
});

// Delete a word
wordList.addEventListener('click', async (e) => {
    if (e.target.classList.contains('delete-btn')) {
        const id = Number(e.target.dataset.id);
        try {
            await executeSql(`DELETE FROM vocabulary WHERE id = ?`, [id]);
            loadWords(searchInput.value);
        } catch (err) {
            alert(`Error deleting word: ${err.message}`);
        }
    }
});

function escapeHTML(str) {
    return String(str).replace(/[&<>'"]/g, tag => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;'
    }[tag]));
}

// Initial load
loadWords();
