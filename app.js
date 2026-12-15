// ==========================================
// 1. PASTE YOUR TURSO CREDENTIALS HERE
// ==========================================
const RAW_TURSO_URL = "libsql://vocab-soon0142.aws-us-west-2.turso.io"; 
const TURSO_TOKEN = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTcwNjA2ODcsImlkIjoiMDFhMjY5MTEtODEwMS03ZjUyLWIxYjYtMjkxY2ZhYWNjNzBjIiwia2lkIjoiY2J5aU42TU1tWjlMUWY5dTMxakJNb1BNNi1EVklwWmMyVFVoMTVpSzZnMCIsInJpZCI6IjlmMDhmZWFiLWIxZDItNDY3NS05YmI3LTljYjUwYWRiN2VmMiJ9.qsxJXm7wegcdB9KvQxzRmYzyfTiN-IxNrex_vbIhZOfYQ3-EmIlAiTPjByPiVH4c-i9gzaM8qwW4RG7F7wBpDA";

const TURSO_URL = RAW_TURSO_URL.trim().replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
  
const vocabForm = document.getElementById('vocab-form');
const exampleInput = document.getElementById('example');
const checkGrammarBtn = document.getElementById('check-grammar-btn');
const grammarFeedback = document.getElementById('grammar-feedback');
const searchInput = document.getElementById('search-input');
const wordList = document.getElementById('word-list');
const statusMsg = document.getElementById('status-msg');

// ==========================================
// 2. GRAMMAR CHECKER (TEXTGEARS API)
// ==========================================
const TEXTGEARS_KEY = "JVcdmxU19HGt3dJT";

checkGrammarBtn.addEventListener('click', async () => {
    const sentence = exampleInput.value.trim();
    if (!sentence) {
        grammarFeedback.hidden = false;
        grammarFeedback.className = 'grammar-feedback warn';
        grammarFeedback.textContent = 'Please type an example sentence first.';
        return;
    }

    checkGrammarBtn.disabled = true;
    checkGrammarBtn.textContent = 'Checking...';
    grammarFeedback.hidden = true;

    try {
        const params = new URLSearchParams({
            text: sentence,
            language: 'en-US',
            ai: 'true',
            key: TEXTGEARS_KEY
        });

        const apiUrl = "https://api.textgears.com/grammar?" + params.toString();
        const response = await fetch(apiUrl);

        if (!response.ok) throw new Error('Grammar service unavailable');

        const data = await response.json();

        // Check if TextGears returned an API-level error (e.g., invalid key or quota limit)
        if (!data.status) {
            throw new Error(data.description || `API Error ${data.error_code}`);
        }

        const errors = data.response.errors || [];
        grammarFeedback.hidden = false;

        if (errors.length === 0) {
            grammarFeedback.className = 'grammar-feedback ok';
            grammarFeedback.textContent = '✅ Looks good! No grammar or spelling issues found.';
        } else {
            grammarFeedback.className = 'grammar-feedback warn';
            grammarFeedback.innerHTML = '';

            errors.forEach(err => {
                const issueDiv = document.createElement('div');
                issueDiv.className = 'grammar-issue';
                
                // TextGears provides .bad, .description.en, and .better (array of suggestions)
                const badText = err.bad || sentence.substring(err.offset, err.offset + err.length);
                const message = err.description?.en || 'Grammar or spelling issue';
                const topSuggestion = err.better?.[0];

                issueDiv.innerHTML = `⚠️ <strong>"${escapeHTML(badText)}"</strong>: ${escapeHTML(message)}`;

                if (topSuggestion) {
                    const fixBtn = document.createElement('button');
                    fixBtn.type = 'button';
                    fixBtn.className = 'apply-fix-btn';
                    fixBtn.textContent = `Use "${topSuggestion}"`;
                    fixBtn.addEventListener('click', () => {
                        exampleInput.value =
                            exampleInput.value.slice(0, err.offset) +
                            topSuggestion +
                            exampleInput.value.slice(err.offset + err.length);
                        // Re-run check automatically after applying fix
                        checkGrammarBtn.click();
                    });
                    issueDiv.appendChild(fixBtn);
                }

                grammarFeedback.appendChild(issueDiv);
            });
        }
    } catch (err) {
        grammarFeedback.hidden = false;
        grammarFeedback.className = 'grammar-feedback warn';
        grammarFeedback.textContent = `Could not check grammar: ${err.message}`;
    } finally {
        checkGrammarBtn.disabled = false;
        checkGrammarBtn.textContent = '✨ Check Grammar';
    }
});

// Hide feedback box if user clears the sentence
exampleInput.addEventListener('input', () => {
    if (!exampleInput.value.trim()) {
        grammarFeedback.hidden = true;
    }
});

// ==========================================
// 3. CORE TURSO HTTP CONNECTION FUNCTION
// ==========================================
async function executeSql(sql, args = []) {
    const formattedArgs = args.map(val => {
        if (val === null || val === undefined) return { type: 'null' };
        if (typeof val === 'number') return { type: 'integer', value: String(val) };
        return { type: 'text', value: String(val) };
    });

    const response = await fetch(`${TURSO_URL}/v2/pipeline`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${TURSO_TOKEN}`,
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
        throw new Error(`HTTP Error ${response.status}`);
    }

    const data = await response.json();
    const res = data.results[0];
    if (res.type === 'error') {
        throw new Error(res.error.message);
    }
    return res.response.result;
}

// ==========================================
// 4. INITIALIZE TABLE & LOAD WORDS
// ==========================================
async function initAndLoad() {
    try {
        statusMsg.textContent = 'Connecting to Turso...';
        await executeSql(`
            CREATE TABLE IF NOT EXISTS vocabulary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                word TEXT NOT NULL,
                part_of_speech TEXT,
                definition TEXT NOT NULL,
                example TEXT
            )
        `);
        await loadWords();
    } catch (err) {
        statusMsg.textContent = `Connection failed: ${err.message}`;
    }
}

async function loadWords(query = '') {
    try {
        const searchTerm = `%${query.trim()}%`;
        const result = await executeSql(
            `SELECT id, word, part_of_speech, definition, example 
             FROM vocabulary 
             WHERE word LIKE ? OR definition LIKE ? 
             ORDER BY word COLLATE NOCASE ASC`,
            [searchTerm, searchTerm]
        );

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
        statusMsg.textContent = `Error loading words: ${err.message}`;
    }
}

// ==========================================
// 5. ADD, SEARCH, & DELETE EVENT LISTENERS
// ==========================================
vocabForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const word = document.getElementById('word').value.trim();
    const pos = document.getElementById('part-of-speech').value;
    const definition = document.getElementById('definition').value.trim();
    const example = exampleInput.value.trim();

    if (!word || !definition) return;

    try {
        await executeSql(
            `INSERT INTO vocabulary (word, part_of_speech, definition, example) VALUES (?, ?, ?, ?)`,
            [word, pos, definition, example]
        );
        vocabForm.reset();
        grammarFeedback.hidden = true;
        loadWords(searchInput.value);
    } catch (err) {
        alert(`Error saving word: ${err.message}`);
    }
});

searchInput.addEventListener('input', (e) => {
    loadWords(e.target.value);
});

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

initAndLoad();
