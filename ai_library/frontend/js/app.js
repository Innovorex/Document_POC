// DocuMind AI - Professional Document Intelligence Platform
// Main Application JavaScript

const API_BASE_URL = 'http://localhost:7702';
const WS_URL = 'ws://localhost:7702/ws';

// Global state
const AppState = {
    chatMode: 'reference', // 'document' or 'reference'  
    documents: [],
    selectedDocument: null,
    websocket: null,
    chatHistory: [],
    isProcessing: false
};

// Initialize application
document.addEventListener('DOMContentLoaded', async () => {
    console.log('🚀 Initializing DocuMind AI...');
    
    // Initialize components
    initializeWebSocket();
    initializeEventListeners();
    await loadDocuments();
    updateModeIndicator();
    
    console.log('✅ Application initialized successfully');
});

// WebSocket Connection
function initializeWebSocket() {
    AppState.websocket = new WebSocket(WS_URL);
    
    AppState.websocket.onopen = () => {
        console.log('✅ WebSocket connected');
        showNotification('Connected to server', 'success');
    };
    
    AppState.websocket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleWebSocketMessage(data);
    };
    
    AppState.websocket.onclose = () => {
        console.log('❌ WebSocket disconnected');
        showNotification('Connection lost. Reconnecting...', 'warning');
        setTimeout(initializeWebSocket, 3000);
    };
    
    AppState.websocket.onerror = (error) => {
        console.error('WebSocket error:', error);
        showNotification('Connection error', 'error');
    };
}

function handleWebSocketMessage(data) {
    switch(data.type) {
        case 'processing_update':
            updateProcessingStatus(data.message, data.progress);
            break;
        case 'document_processed':
            onDocumentProcessed(data.document);
            break;
        case 'error':
            showNotification(data.message, 'error');
            break;
    }
}

// Event Listeners
function initializeEventListeners() {
    // File upload
    const uploadBtn = document.getElementById('uploadBtn');
    const fileInput = document.getElementById('fileInput');
    const dropZone = document.getElementById('dropZone');
    
    if (uploadBtn) uploadBtn.addEventListener('click', () => fileInput?.click());
    if (fileInput) fileInput.addEventListener('change', (e) => handleFileUpload(e.target.files));
    
    // Drag and drop
    if (dropZone) {
        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });
        
        dropZone.addEventListener('dragleave', () => {
            dropZone.classList.remove('drag-over');
        });
        
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            handleFileUpload(e.dataTransfer.files);
        });
    }
    
    // Chat interface
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    
    if (sendBtn) sendBtn.addEventListener('click', () => sendMessage());
    if (chatInput) {
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
    }
}

// Document Management
async function loadDocuments() {
    try {
        const response = await fetch(`${API_BASE_URL}/documents`);
        if (response.ok) {
            AppState.documents = await response.json();
            renderDocuments();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading documents:', error);
        // Don't show error notification on initial load as server might not be ready
    }
}

function renderDocuments() {
    const documentGrid = document.getElementById('documentGrid');
    if (!documentGrid) return;
    
    documentGrid.innerHTML = '';
    
    if (AppState.documents.length === 0) {
        documentGrid.innerHTML = `
            <div class="empty-state">
                <i class="ph-upload-simple"></i>
                <p>No documents uploaded yet</p>
                <span>Upload PDF files to get started</span>
            </div>
        `;
        return;
    }
    
    AppState.documents.forEach(doc => {
        const docCard = document.createElement('div');
        docCard.className = 'document-card';
        if (AppState.selectedDocument === doc.name) {
            docCard.classList.add('selected');
        }
        
        docCard.innerHTML = `
            <div class="doc-icon">
                <i class="ph-file-pdf"></i>
            </div>
            <div class="doc-info">
                <h4>${escapeHtml(doc.name)}</h4>
                <span>${doc.pages || 0} pages</span>
            </div>
            <div class="doc-actions">
                <button class="btn-icon" onclick="selectDocument('${escapeHtml(doc.name)}')" title="Select for chat">
                    <i class="ph-chat-circle"></i>
                </button>
                <button class="btn-icon" onclick="viewDocument('${escapeHtml(doc.name)}')" title="View PDF">
                    <i class="ph-eye"></i>
                </button>
                <button class="btn-icon" onclick="deleteDocument('${escapeHtml(doc.name)}')" title="Delete">
                    <i class="ph-trash"></i>
                </button>
            </div>
            ${doc.category ? `<div class="doc-category">${escapeHtml(doc.category)}</div>` : ''}
        `;
        
        documentGrid.appendChild(docCard);
    });
}

// Document Selection
function selectDocument(documentName) {
    if (AppState.selectedDocument === documentName) {
        // Deselect if clicking the same document
        AppState.selectedDocument = null;
        AppState.chatMode = 'reference';
    } else {
        AppState.selectedDocument = documentName;
        AppState.chatMode = 'document';
    }
    
    updateModeIndicator();
    renderDocuments();
    showNotification(
        AppState.selectedDocument 
            ? `Selected: ${documentName}` 
            : 'Switched to Reference Mode',
        'info'
    );
}

async function viewDocument(documentName) {
    try {
        const response = await fetch(`${API_BASE_URL}/documents/${encodeURIComponent(documentName)}/view`);
        if (response.ok) {
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank');
        }
    } catch (error) {
        console.error('Error viewing document:', error);
        showNotification('Failed to open document', 'error');
    }
}

async function deleteDocument(documentName) {
    if (!confirm(`Are you sure you want to delete "${documentName}"?`)) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE_URL}/documents/${encodeURIComponent(documentName)}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showNotification('Document deleted successfully', 'success');
            if (AppState.selectedDocument === documentName) {
                AppState.selectedDocument = null;
                AppState.chatMode = 'reference';
                updateModeIndicator();
            }
            await loadDocuments();
        }
    } catch (error) {
        console.error('Error deleting document:', error);
        showNotification('Failed to delete document', 'error');
    }
}

// File Upload
async function handleFileUpload(files) {
    const pdfFiles = Array.from(files).filter(file => file.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        showNotification('Please select PDF files only', 'warning');
        return;
    }
    
    for (const file of pdfFiles) {
        await uploadFile(file);
    }
}

async function uploadFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    showProcessing(true, `Uploading ${file.name}...`);
    
    try {
        const response = await fetch(`${API_BASE_URL}/upload`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            const result = await response.json();
            showNotification(`${file.name} uploaded successfully`, 'success');
            await loadDocuments();
        } else {
            const error = await response.json();
            showNotification(error.detail || 'Upload failed', 'error');
        }
    } catch (error) {
        console.error('Upload error:', error);
        showNotification('Failed to upload file', 'error');
    } finally {
        showProcessing(false);
    }
}

// Chat Interface - DUAL MODE IMPLEMENTATION
async function sendMessage() {
    const chatInput = document.getElementById('chatInput');
    const message = chatInput.value.trim();
    
    if (!message) return;
    
    // Add user message to chat
    addChatMessage('user', message);
    chatInput.value = '';
    
    // Determine endpoint based on mode
    const endpoint = AppState.chatMode === 'document' && AppState.selectedDocument
        ? '/chat/document'
        : '/chat/reference';
    
    const requestBody = AppState.chatMode === 'document' && AppState.selectedDocument
        ? { query: message, document_name: AppState.selectedDocument }
        : { query: message, num_sources: 5 };
    
    showTypingIndicator(true);
    
    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });
        
        if (response.ok) {
            const result = await response.json();
            addChatMessage('ai', result.response, result.sources);
        } else {
            const error = await response.json();
            showNotification(error.detail || 'Failed to get response', 'error');
        }
    } catch (error) {
        console.error('Chat error:', error);
        showNotification('Failed to send message', 'error');
    } finally {
        showTypingIndicator(false);
    }
}

function addChatMessage(type, content, sources = null) {
    const chatContainer = document.getElementById('chatContainer');
    if (!chatContainer) return;
    
    // Remove welcome message if exists
    const welcome = chatContainer.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${type}-message fade-in`;
    
    if (type === 'user') {
        messageDiv.innerHTML = `
            <div class="message-avatar">
                <i class="ph-user"></i>
            </div>
            <div class="message-content">
                <p>${escapeHtml(content)}</p>
            </div>
        `;
    } else {
        messageDiv.innerHTML = `
            <div class="message-avatar">
                <i class="ph-robot"></i>
            </div>
            <div class="message-content">
                <p>${escapeHtml(content)}</p>
                ${sources ? renderSources(sources) : ''}
            </div>
        `;
    }
    
    chatContainer.appendChild(messageDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;
    
    // Add to history
    AppState.chatHistory.push({ type, content, sources, timestamp: new Date() });
}

function renderSources(sources) {
    if (!sources || sources.length === 0) return '';
    
    return `
        <div class="message-sources">
            <div class="sources-header">
                <i class="ph-books"></i>
                <span>References</span>
            </div>
            <div class="sources-list">
                ${sources.map(source => `
                    <div class="source-item">
                        <span class="source-doc">${escapeHtml(source.document)}</span>
                        <span class="source-page">Page ${source.page}</span>
                        <span class="source-score">${(source.score * 100).toFixed(1)}% match</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

// Mode Management
function updateModeIndicator() {
    const modeIndicator = document.getElementById('modeIndicator');
    const modeName = document.getElementById('modeName');
    const modeDesc = document.getElementById('modeDesc');
    
    if (!modeIndicator || !modeName || !modeDesc) return;
    
    if (AppState.chatMode === 'document' && AppState.selectedDocument) {
        modeIndicator.className = 'mode-indicator document-mode';
        modeName.textContent = 'Document Mode';
        modeDesc.textContent = `Chatting with: ${AppState.selectedDocument}`;
    } else {
        modeIndicator.className = 'mode-indicator reference-mode';
        modeName.textContent = 'Reference Mode';
        modeDesc.textContent = 'Searching across all documents';
    }
}

// UI Helpers
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type} slide-in`;
    notification.innerHTML = `
        <i class="ph-${getNotificationIcon(type)}"></i>
        <span>${message}</span>
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('slide-out');
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

function getNotificationIcon(type) {
    const icons = {
        success: 'check-circle',
        error: 'warning-circle',
        warning: 'warning',
        info: 'info'
    };
    return icons[type] || 'info';
}

function showProcessing(show, message = 'Processing...') {
    let overlay = document.getElementById('processingOverlay');
    
    if (!overlay && show) {
        overlay = document.createElement('div');
        overlay.id = 'processingOverlay';
        overlay.className = 'processing-overlay';
        overlay.innerHTML = `
            <div class="processing-content">
                <div class="spinner"></div>
                <h3>Processing...</h3>
                <p id="processingMessage">${message}</p>
            </div>
        `;
        document.body.appendChild(overlay);
    }
    
    if (overlay) {
        if (show) {
            overlay.style.display = 'flex';
            const messageEl = overlay.querySelector('#processingMessage');
            if (messageEl) messageEl.textContent = message;
        } else {
            overlay.style.display = 'none';
        }
    }
    
    AppState.isProcessing = show;
}

function updateProcessingStatus(message, progress) {
    const messageEl = document.getElementById('processingMessage');
    
    if (messageEl) messageEl.textContent = message;
}

function showTypingIndicator(show) {
    const indicator = document.getElementById('typingIndicator');
    const chatContainer = document.getElementById('chatContainer');
    
    if (!chatContainer) return;
    
    if (!indicator && show) {
        const div = document.createElement('div');
        div.id = 'typingIndicator';
        div.className = 'typing-indicator';
        div.innerHTML = `
            <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
            </div>
        `;
        chatContainer.appendChild(div);
    } else if (indicator && !show) {
        indicator.remove();
    }
}

function onDocumentProcessed(document) {
    AppState.documents.push(document);
    renderDocuments();
    showNotification(`${document.name} processed successfully`, 'success');
}

function updateStats() {
    const totalDocs = document.getElementById('totalDocs');
    const totalPages = document.getElementById('totalPages');
    
    if (totalDocs) totalDocs.textContent = AppState.documents.length;
    if (totalPages) {
        const pages = AppState.documents.reduce((sum, doc) => sum + (doc.pages || 0), 0);
        totalPages.textContent = pages;
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Export functions for global access
window.selectDocument = selectDocument;
window.viewDocument = viewDocument;
window.deleteDocument = deleteDocument;
window.sendMessage = sendMessage;

// Add notification styles dynamically
const style = document.createElement('style');
style.textContent = `
.notification {
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 12px 20px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: rgba(30, 30, 46, 0.95);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(139, 92, 246, 0.2);
    color: #E4E4E7;
    font-size: 14px;
    z-index: 10000;
    animation: slideIn 0.3s ease;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
}

.notification.success {
    border-color: #10b981;
    background: rgba(16, 185, 129, 0.1);
}

.notification.error {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.1);
}

.notification.warning {
    border-color: #f59e0b;
    background: rgba(245, 158, 11, 0.1);
}

.notification.slide-out {
    animation: slideOut 0.3s ease;
}

@keyframes slideIn {
    from {
        transform: translateX(100%);
        opacity: 0;
    }
    to {
        transform: translateX(0);
        opacity: 1;
    }
}

@keyframes slideOut {
    from {
        transform: translateX(0);
        opacity: 1;
    }
    to {
        transform: translateX(100%);
        opacity: 0;
    }
}

.typing-indicator {
    display: flex;
    align-items: center;
    padding: 15px;
    margin: 10px 0;
}

.typing-dots {
    display: flex;
    gap: 4px;
}

.typing-dots span {
    width: 8px;
    height: 8px;
    background: linear-gradient(135deg, #667EEA 0%, #764BA2 100%);
    border-radius: 50%;
    animation: typing 1.4s infinite;
}

.typing-dots span:nth-child(2) {
    animation-delay: 0.2s;
}

.typing-dots span:nth-child(3) {
    animation-delay: 0.4s;
}

@keyframes typing {
    0%, 60%, 100% {
        transform: translateY(0);
        opacity: 0.5;
    }
    30% {
        transform: translateY(-10px);
        opacity: 1;
    }
}

.processing-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    backdrop-filter: blur(10px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
}

.processing-content {
    text-align: center;
    color: white;
}

.spinner {
    width: 50px;
    height: 50px;
    margin: 0 auto 20px;
    border: 3px solid rgba(255, 255, 255, 0.3);
    border-top: 3px solid #667EEA;
    border-radius: 50%;
    animation: spin 1s linear infinite;
}

@keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
}

.message-sources {
    margin-top: 10px;
    padding: 10px;
    background: rgba(139, 92, 246, 0.05);
    border-radius: 8px;
    border: 1px solid rgba(139, 92, 246, 0.2);
}

.sources-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    font-weight: 600;
    color: #8B5CF6;
}

.sources-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.source-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 6px;
    font-size: 0.85em;
}

.source-doc {
    flex: 1;
    color: #E4E4E7;
}

.source-page {
    color: #06B6D4;
}

.source-score {
    color: #10B981;
    font-weight: 600;
}
`;
document.head.appendChild(style);