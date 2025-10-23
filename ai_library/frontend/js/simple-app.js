// Simple Document Library with AI Chat
const API_URL = 'http://localhost:7702';
let documents = [];
let selectedDocument = null;
let currentCategory = 'all';

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('Initializing Document Library...');
    initializeEventListeners();
    loadDocuments();
    setupWebSocket();
});

// WebSocket for real-time updates
function setupWebSocket() {
    const ws = new WebSocket('ws://localhost:7702/ws');
    
    ws.onopen = () => console.log('WebSocket connected');
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'document_processed') {
            loadDocuments();
        }
    };
    ws.onerror = (error) => console.error('WebSocket error:', error);
    ws.onclose = () => setTimeout(setupWebSocket, 3000);
}

// Event Listeners
function initializeEventListeners() {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    
    // Drag and drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        handleFiles(e.dataTransfer.files);
    });
    
    // File input change
    fileInput.addEventListener('change', (e) => {
        handleFiles(e.target.files);
    });
}

// Load documents from server
async function loadDocuments() {
    try {
        const response = await fetch(`${API_URL}/documents`);
        if (response.ok) {
            documents = await response.json();
            updateDocumentList();
            updateCategoryCounts();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading documents:', error);
    }
}

// Update document list display
function updateDocumentList() {
    const listContainer = document.getElementById('documentList');
    
    // Filter documents by category
    let filteredDocs = documents;
    if (currentCategory !== 'all') {
        filteredDocs = documents.filter(doc => doc.category === currentCategory);
    }
    
    if (filteredDocs.length === 0) {
        listContainer.innerHTML = `
            <div class="text-center text-muted py-5">
                <i class="bi bi-folder-x" style="font-size: 3rem;"></i>
                <p class="mt-2">No documents in this category</p>
            </div>
        `;
        return;
    }
    
    listContainer.innerHTML = filteredDocs.map(doc => `
        <div class="document-card ${selectedDocument === doc.name ? 'selected' : ''}" 
             onclick="selectDocument('${doc.name}')">
            <div class="row align-items-center">
                <div class="col-auto">
                    <i class="bi bi-file-pdf text-danger" style="font-size: 2rem;"></i>
                </div>
                <div class="col">
                    <h6 class="mb-1">${doc.name}</h6>
                    <small class="text-muted">
                        ${doc.pages || 0} pages | ${doc.category || 'Uncategorized'}
                    </small>
                </div>
                <div class="col-auto">
                    <button class="btn btn-sm btn-outline-primary me-1" 
                            onclick="viewDocument('${doc.name}', event)">
                        <i class="bi bi-eye"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" 
                            onclick="deleteDocument('${doc.name}', event)">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
            </div>
        </div>
    `).join('');
}

// Update category counts
function updateCategoryCounts() {
    const categories = ['Technical', 'Business', 'Research', 'Education', 'Other'];
    
    // Count all documents
    document.getElementById('countAll').textContent = documents.length;
    
    // Count by category
    categories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat).length;
        const elem = document.getElementById(`count${cat}`);
        if (elem) elem.textContent = count;
    });
}

// Update statistics
function updateStats() {
    document.getElementById('totalDocs').textContent = documents.length;
    
    const totalPages = documents.reduce((sum, doc) => sum + (doc.pages || 0), 0);
    document.getElementById('totalPages').textContent = totalPages;
}

// Select document for chat
function selectDocument(docName) {
    if (selectedDocument === docName) {
        selectedDocument = null;
        updateMode('reference');
    } else {
        selectedDocument = docName;
        updateMode('document');
    }
    updateDocumentList();
}

// Update chat mode indicator
function updateMode(mode) {
    const modeElem = document.getElementById('currentMode');
    if (mode === 'document' && selectedDocument) {
        modeElem.className = 'mode-badge document-mode';
        modeElem.innerHTML = `<i class="bi bi-file-text"></i> Document: ${selectedDocument.substring(0, 20)}...`;
    } else {
        modeElem.className = 'mode-badge reference-mode';
        modeElem.innerHTML = `<i class="bi bi-search"></i> Reference Mode`;
    }
}

// Filter by category
function filterByCategory(category) {
    currentCategory = category;
    
    // Update active category
    document.querySelectorAll('.category-item').forEach(item => {
        item.classList.remove('active');
    });
    event.target.closest('.category-item').classList.add('active');
    
    updateDocumentList();
}

// Show upload modal
function showUploadModal() {
    const modal = new bootstrap.Modal(document.getElementById('uploadModal'));
    modal.show();
}

// Handle file upload
async function handleFiles(files) {
    const pdfFiles = Array.from(files).filter(file => file.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        alert('Please select PDF files only');
        return;
    }
    
    const category = document.getElementById('categorySelect').value;
    const progressDiv = document.getElementById('uploadProgress');
    const progressBar = progressDiv.querySelector('.progress-bar');
    const statusText = document.getElementById('uploadStatus');
    
    progressDiv.style.display = 'block';
    
    for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('category', category);
        
        statusText.textContent = `Uploading ${file.name}...`;
        progressBar.style.width = `${((i + 0.5) / pdfFiles.length) * 100}%`;
        
        try {
            const response = await fetch(`${API_URL}/upload`, {
                method: 'POST',
                body: formData
            });
            
            if (response.ok) {
                console.log(`Uploaded: ${file.name}`);
            } else {
                console.error(`Failed to upload: ${file.name}`);
            }
        } catch (error) {
            console.error('Upload error:', error);
        }
    }
    
    progressBar.style.width = '100%';
    statusText.textContent = 'Upload complete!';
    
    setTimeout(() => {
        progressDiv.style.display = 'none';
        progressBar.style.width = '0%';
        bootstrap.Modal.getInstance(document.getElementById('uploadModal')).hide();
        loadDocuments();
    }, 1500);
}

// View document
async function viewDocument(docName, event) {
    event.stopPropagation();
    try {
        window.open(`${API_URL}/documents/${encodeURIComponent(docName)}/view`, '_blank');
    } catch (error) {
        console.error('Error viewing document:', error);
    }
}

// Delete document
async function deleteDocument(docName, event) {
    event.stopPropagation();
    
    if (!confirm(`Delete "${docName}"?`)) return;
    
    try {
        const response = await fetch(`${API_URL}/documents/${encodeURIComponent(docName)}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            if (selectedDocument === docName) {
                selectedDocument = null;
                updateMode('reference');
            }
            loadDocuments();
        }
    } catch (error) {
        console.error('Error deleting document:', error);
    }
}

// Send chat message
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    
    if (!message) return;
    
    // Add user message to chat
    addMessage('user', message);
    input.value = '';
    
    // Determine endpoint based on selected document
    const endpoint = selectedDocument ? '/chat/document' : '/chat/reference';
    const body = selectedDocument 
        ? { query: message, document_name: selectedDocument }
        : { query: message, num_sources: 3 };
    
    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        
        if (response.ok) {
            const data = await response.json();
            addMessage('ai', data.response, data.sources);
        } else {
            addMessage('ai', 'Sorry, I encountered an error processing your request.');
        }
    } catch (error) {
        console.error('Chat error:', error);
        addMessage('ai', 'Sorry, I could not connect to the server.');
    }
}

// Add message to chat
function addMessage(type, content, sources = null) {
    const messagesContainer = document.getElementById('chatMessages');
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    
    let sourcesHtml = '';
    if (sources && sources.length > 0) {
        sourcesHtml = `
            <div class="mt-2">
                <small class="text-muted">Sources:</small><br>
                ${sources.map(s => `
                    <span class="source-badge">
                        ${s.document} - Page ${s.page}
                    </span>
                `).join('')}
            </div>
        `;
    }
    
    messageDiv.innerHTML = `
        <div class="message-content">
            ${content}
            ${sourcesHtml}
        </div>
    `;
    
    messagesContainer.appendChild(messageDiv);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}