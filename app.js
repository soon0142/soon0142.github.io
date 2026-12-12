const form = document.getElementById('vocab-form');
const searchInput = document.getElementById('search-input');
const wordList = document.getElementById('word-list');

// Fetch and display words
async function loadWords(query = '') {
    const res = await fetch(`/api/words?q=${encodeURIComponent(query)}`);
    const words = await res.json();

    wordList.innerHTML = '';

    if (words.length === 0) {
        wordList.innerHTML = '<p style="text-align:center; color:#64748b;">No vocabulary words found.</p>';
        return;
    }

    words.forEach(item => {
        const div = document.createElement('div');
        div.className = 'word-item';
        div.innerHTML = `
            <div>
                <div class="word-header">
                    <span class="word-title">${escapeHTML(item.word)}</span>
                    <span class="pos-tag">${escapeHTML(item.part_of_speech || '')}</span>
                </div>
                <p>${escapeHTML(item.definition)}</p>
                ${item.example ? `<p class="example-text">"${escapeHTML(item.example)}"</p>` : ''}
            </div>
            <button class="delete-btn" onclick="deleteWord(${item.id})">Delete</button>
        `;
        wordList.appendChild(div);
    });
}

// Add a new word
form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const payload = {
        word: document.getElementById('word').value,
        part_of_speech: document.getElementById('part-of-speech').value,
        definition: document.getElementById('definition').value,
        example: document.getElementById('example').value
    };

    const res = await fetch('/api/words', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (res.ok) {
        form.reset();
        loadWords(searchInput.value);
    }
});

// Live search
searchInput.addEventListener('input', (e) => {
    loadWords(e.target.value);
});

// Delete a word
async function deleteWord(id) {
    await fetch(`/api/words/${id}`, { method: 'DELETE' });
    loadWords(searchInput.value);
}

// Escape HTML to prevent XSS
function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, tag => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;'
    }[tag]));
}

// Initial load
loadWords();
