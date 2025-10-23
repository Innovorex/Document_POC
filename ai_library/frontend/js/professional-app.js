// Professional AI DocHub Application
const API_BASE = 'http://localhost:7702';
const WS_URL = 'ws://localhost:7702/ws';

// Application State
const AppState = {
    selectedDocument: null,
    chatMode: 'reference', // 'document' or 'reference'
    documents: [],
    chatHistory: [],
    ws: null,
    sessionId: generateSessionId(),
    metrics: {
        queries: 0,
        tokens: 0,
        responseTime: []
    }
};

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
    console.log('🚀 Initializing AI DocHub Professional...');
    
    // Initialize WebSocket
    initWebSocket();
    
    // Load documents
    await loadDocuments();
    
    // Initialize event handlers
    initEventHandlers();
    
    // Update metrics
    setInterval(updateMetrics, 30000);
    
    console.log('✅ Application initialized');
});

// WebSocket Connection
function initWebSocket() {
    AppState.ws = new WebSocket(WS_URL);
    
    AppState.ws.onopen = () => {
        console.log('✅ WebSocket connected');
        updateConnectionStatus(true);
    };
    
    AppState.ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleWebSocketMessage(data);
    };
    
    AppState.ws.onclose = () => {
        console.log('❌ WebSocket disconnected');
        updateConnectionStatus(false);
        setTimeout(initWebSocket, 3000);
    };
    
    AppState.ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };
}

function handleWebSocketMessage(data) {
    switch(data.type) {
        case 'document_uploaded':
            addDocumentToList(data.document);
            showNotification('Document uploaded successfully', 'success');
            break;
        case 'processing_complete':
            updateDocumentStatus(data.doc_id, 'ready');
            showNotification('Document processed successfully', 'success');
            break;
        case 'status_update':
            updateDocumentStatus(data.doc_id, data.status);
            break;
    }
}

// Document Management
async function loadDocuments() {
    try {
        const response = await fetch(`${API_BASE}/api/documents`);
        if (response.ok) {
            AppState.documents = await response.json();
            renderDocuments();
            updateDocumentStats();
        }
    } catch (error) {
        console.error('Error loading documents:', error);
    }
}

function renderDocuments() {
    const container = document.getElementById('documentList');
    
    if (AppState.documents.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-folder-open"></i>
                <p>No documents uploaded</p>
                <button class="btn btn-primary" onclick="triggerUpload()">
                    Upload Documents
                </button>
            </div>
        `;
        return;
    }
    
    container.innerHTML = AppState.documents.map(doc => `
        <div class="doc-card ${doc.id === AppState.selectedDocument?.id ? 'selected' : ''}" 
             data-doc-id="${doc.id}"
             onclick="selectDocument('${doc.id}')">
            <div class="doc-card-header">
                <div class="doc-icon-wrapper">
                    <i class="fas fa-file-pdf"></i>
                </div>
                <div class="doc-status ${doc.status}">
                    ${doc.status === 'ready' ? '<span class="pulse"></span> Ready' : 
                      doc.status === 'processing' ? '<span class="pulse"></span> Processing' : 
                      'Queued'}
                </div>
            </div>
            <div class="doc-title">${doc.filename}</div>
            <div class="doc-meta">
                <span class="meta-item">
                    <i class="fas fa-file"></i> ${doc.metadata?.page_count || 0} pages
                </span>
            </div>
            <div class="doc-category">
                <i class="fas fa-tag"></i>
                ${doc.metadata?.category || 'Uncategorized'}
            </div>
            <div class="doc-actions">
                <button class="btn-icon primary" onclick="viewDocument('${doc.id}', event)" title="View">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="btn-icon" onclick="summarizeDocument('${doc.id}', event)" title="Summarize">
                    <i class="fas fa-file-alt"></i>
                </button>
                <button class="btn-icon" onclick="deleteDocument('${doc.id}', event)" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Document Selection for Chat Mode
async function selectDocument(docId) {
    const doc = AppState.documents.find(d => d.id === docId);
    if (!doc) return;
    
    if (doc.status !== 'ready') {
        showNotification('Document is still processing', 'warning');
        return;
    }
    
    // Update selection
    AppState.selectedDocument = doc;
    AppState.chatMode = 'document';
    
    // Update UI
    updateContextBadge();
    renderDocuments();
    
    // Notify backend
    try {
        await fetch(`${API_BASE}/api/chat/select-document`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                document_id: docId,
                session_id: AppState.sessionId
            })
        });
        
        showNotification(`Switched to Document Mode: ${doc.filename}`, 'info');
    } catch (error) {
        console.error('Error selecting document:', error);
    }
}

function clearDocumentSelection() {
    AppState.selectedDocument = null;
    AppState.chatMode = 'reference';
    updateContextBadge();
    renderDocuments();
    
    // Notify backend
    fetch(`${API_BASE}/api/chat/deselect-document`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: AppState.sessionId })
    });
    
    showNotification('Switched to Reference Mode', 'info');
}

// Context Badge Management
function updateContextBadge() {
    const badge = document.getElementById('contextBadge');
    const clearBtn = document.getElementById('clearSelection');
    
    if (AppState.chatMode === 'document' && AppState.selectedDocument) {
        badge.className = 'context-badge document-mode';
        badge.innerHTML = `
            <div class="badge-icon">
                <i class="fas fa-file-alt"></i>
            </div>
            <div class="badge-content">
                <span class="badge-title">Document Mode</span>
                <span class="badge-subtitle">${AppState.selectedDocument.filename}</span>
            </div>
        `;
        clearBtn.style.display = 'block';
    } else {
        badge.className = 'context-badge reference-mode';
        badge.innerHTML = `
            <div class="badge-icon">
                <i class="fas fa-globe-americas"></i>
            </div>
            <div class="badge-content">
                <span class="badge-title">Reference Mode</span>
                <span class="badge-subtitle">Searching all documents</span>
            </div>
        `;
        clearBtn.style.display = 'none';
    }
}

// Chat Functionality
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const query = input.value.trim();
    
    if (!query) return;
    
    // Clear input
    input.value = '';
    updateCharCount();
    
    // Add user message to chat
    addChatMessage(query, 'user');
    
    // Show typing indicator
    showTypingIndicator();
    
    const startTime = performance.now();
    
    try {
        let endpoint, body;
        
        if (AppState.chatMode === 'document' && AppState.selectedDocument) {
            // Document mode
            endpoint = `${API_BASE}/api/chat/document`;
            body = {
                query: query,
                document_id: AppState.selectedDocument.id,
                session_id: AppState.sessionId
            };
        } else {
            // Reference mode
            endpoint = `${API_BASE}/api/chat/reference`;
            body = {
                query: query,
                session_id: AppState.sessionId,
                max_results: 5
            };
        }
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        
        if (response.ok) {
            const data = await response.json();
            const responseTime = performance.now() - startTime;
            
            // Update metrics
            AppState.metrics.queries++;
            AppState.metrics.tokens += data.metadata?.tokens_used || 0;
            AppState.metrics.responseTime.push(responseTime);
            
            // Remove typing indicator
            removeTypingIndicator();
            
            // Add AI response
            addAIResponse(data);
            
            // Save to history
            AppState.chatHistory.push({
                query: query,
                response: data,
                timestamp: new Date()
            });
        } else {
            removeTypingIndicator();
            addChatMessage('Sorry, an error occurred processing your request.', 'ai');
        }
    } catch (error) {
        console.error('Chat error:', error);
        removeTypingIndicator();
        addChatMessage('Failed to connect to the server.', 'ai');
    }
}

function addChatMessage(message, sender) {
    const container = document.getElementById('chatMessages');
    
    // Remove welcome message
    const welcome = container.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}`;
    
    if (sender === 'user') {
        messageDiv.innerHTML = `
            <div class="message-bubble">
                <div class="message-text">${escapeHtml(message)}</div>
                <div class="message-time">${formatTime(new Date())}</div>
            </div>
        `;
    }
    
    container.appendChild(messageDiv);
    container.scrollTop = container.scrollHeight;
}

function addAIResponse(response) {
    const container = document.getElementById('chatMessages');
    
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message ai';
    
    let sourcesHtml = '';
    if (response.sources && response.sources.length > 0) {
        if (response.mode === 'document') {
            // Document mode sources (pages)
            sourcesHtml = `
                <div class="message-sources">
                    <div class="sources-header">
                        <i class="fas fa-bookmark"></i> Sources
                    </div>
                    ${response.sources.map(source => `
                        <div class="source-item">
                            <i class="fas fa-file-alt"></i>
                            <span>Page ${source.page}</span>
                            <span class="confidence">${Math.round(source.confidence * 100)}%</span>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            // Reference mode sources (documents)
            sourcesHtml = `
                <div class="message-sources">
                    <div class="sources-header">
                        <i class="fas fa-books"></i> References
                    </div>
                    ${response.sources.map((source, idx) => `
                        <div class="source-card" onclick="selectDocument('${source.document_id}')">
                            <div class="source-number">${idx + 1}</div>
                            <div class="source-content">
                                <div class="source-title">${source.document_name}</div>
                                <div class="source-meta">
                                    Pages: ${source.pages ? source.pages.join(', ') : source.best_match_page}
                                    • ${Math.round(source.confidence * 100)}% match
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        }
    }
    
    messageDiv.innerHTML = `
        <div class="message-bubble">
            <div class="message-header">
                <i class="fas fa-robot"></i>
                <span class="ai-label">AI ${response.mode === 'document' ? '📄' : '🌐'}</span>
                <span class="confidence-badge">${Math.round(response.confidence * 100)}% confident</span>
            </div>
            <div class="message-text">${response.answer}</div>
            ${sourcesHtml}
            <div class="message-footer">
                <span class="message-time">${formatTime(new Date())}</span>
                <span class="processing-time">${response.metadata?.processing_time_ms?.toFixed(0)}ms</span>
            </div>
        </div>
    `;
    
    container.appendChild(messageDiv);
    container.scrollTop = container.scrollHeight;
}

function showTypingIndicator() {
    const container = document.getElementById('chatMessages');
    const indicator = document.createElement('div');
    indicator.className = 'message ai typing-indicator';
    indicator.id = 'typingIndicator';
    indicator.innerHTML = `
        <div class="message-bubble">
            <div class="typing-dots">
                <span></span><span></span><span></span>
            </div>
        </div>
    `;
    container.appendChild(indicator);
    container.scrollTop = container.scrollHeight;
}

function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

// File Upload
async function handleFileUpload(files) {
    const pdfFiles = Array.from(files).filter(f => f.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        showNotification('Please select PDF files', 'warning');
        return;
    }
    
    showProcessingOverlay('Uploading documents...');
    
    for (const file of pdfFiles) {
        const formData = new FormData();
        formData.append('file', file);
        
        try {
            const response = await fetch(`${API_BASE}/api/upload`, {
                method: 'POST',
                body: formData
            });
            
            if (response.ok) {
                const doc = await response.json();
                AppState.documents.push(doc);
                renderDocuments();
                showNotification(`${file.name} uploaded successfully`, 'success');
            }
        } catch (error) {
            console.error('Upload error:', error);
            showNotification(`Failed to upload ${file.name}`, 'error');
        }
    }
    
    hideProcessingOverlay();
    updateDocumentStats();
}

// Event Handlers
function initEventHandlers() {
    // Chat input
    document.getElementById('chatInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    
    document.getElementById('chatInput').addEventListener('input', updateCharCount);
    document.getElementById('sendBtn').addEventListener('click', sendMessage);
    
    // Document selection
    document.getElementById('clearSelection').addEventListener('click', clearDocumentSelection);
    
    // File upload
    const uploadZone = document.getElementById('panelUploadZone');
    const fileInput = document.getElementById('fileInput');
    
    uploadZone.addEventListener('click', () => fileInput.click());
    uploadZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadZone.classList.add('dragover');
    });
    uploadZone.addEventListener('dragleave', () => {
        uploadZone.classList.remove('dragover');
    });
    uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadZone.classList.remove('dragover');
        handleFileUpload(e.dataTransfer.files);
    });
    
    fileInput.addEventListener('change', (e) => {
        handleFileUpload(e.target.files);
    });
    
    // Upload button
    document.getElementById('uploadNavBtn').addEventListener('click', () => fileInput.click());
    
    // Refresh documents
    document.getElementById('refreshDocs').addEventListener('click', loadDocuments);
    
    // Panel tabs
    document.querySelectorAll('.panel-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
            
            tab.classList.add('active');
            const tabName = tab.dataset.tab;
            document.getElementById(`${tabName}Tab`).style.display = 'block';
        });
    });
}

// Utility Functions
function updateCharCount() {
    const input = document.getElementById('chatInput');
    const count = input.value.length;
    document.getElementById('charCount').textContent = `${count}/500`;
    document.getElementById('tokenEstimate').textContent = `~${Math.ceil(count / 4)} tokens`;
}

function updateDocumentStats() {
    document.getElementById('totalDocs').textContent = AppState.documents.length;
    
    const totalPages = AppState.documents.reduce((sum, doc) => 
        sum + (doc.metadata?.page_count || 0), 0
    );
    document.getElementById('totalPages').textContent = totalPages;
}

async function updateMetrics() {
    try {
        const response = await fetch(`${API_BASE}/api/metrics`);
        if (response.ok) {
            const metrics = await response.json();
            
            // Update performance metrics
            if (metrics.performance) {
                document.getElementById('avgResponseTime').textContent = 
                    `${Math.round(metrics.performance.query_speed_ms)}ms`;
                
                const cacheRate = Math.round(metrics.performance.cache_hit_rate * 100);
                document.getElementById('cacheBar').style.width = `${cacheRate}%`;
            }
            
            // Update usage metrics
            document.getElementById('queriesToday').textContent = AppState.metrics.queries;
            document.getElementById('tokensUsed').textContent = AppState.metrics.tokens;
        }
    } catch (error) {
        console.error('Error updating metrics:', error);
    }
}

function updateConnectionStatus(connected) {
    const statusBtn = document.getElementById('statusBtn');
    const statusDot = statusBtn.querySelector('.status-dot');
    const statusText = statusBtn.querySelector('span:last-child');
    
    if (connected) {
        statusDot.className = 'status-dot status-healthy';
        statusText.textContent = 'System Online';
    } else {
        statusDot.className = 'status-dot status-error';
        statusText.textContent = 'Reconnecting...';
    }
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : 
                         type === 'error' ? 'exclamation-circle' : 
                         type === 'warning' ? 'exclamation-triangle' : 
                         'info-circle'}"></i>
        <span>${message}</span>
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('show');
    }, 10);
    
    setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

function showProcessingOverlay(message) {
    const overlay = document.getElementById('processingOverlay');
    document.getElementById('processingMessage').textContent = message;
    overlay.style.display = 'flex';
}

function hideProcessingOverlay() {
    document.getElementById('processingOverlay').style.display = 'none';
}

async function viewDocument(docId, event) {
    event.stopPropagation();
    const modal = document.getElementById('documentModal');
    const doc = AppState.documents.find(d => d.id === docId);
    
    if (doc) {
        document.getElementById('modalDocTitle').textContent = doc.filename;
        document.getElementById('documentFrame').src = `${API_BASE}/api/documents/${docId}/view`;
        modal.style.display = 'flex';
    }
}

async function summarizeDocument(docId, event) {
    event.stopPropagation();
    showProcessingOverlay('Generating summary...');
    
    try {
        const response = await fetch(`${API_BASE}/api/documents/${docId}/summarize`, {
            method: 'POST'
        });
        
        if (response.ok) {
            const data = await response.json();
            hideProcessingOverlay();
            
            // Add summary to chat
            const doc = AppState.documents.find(d => d.id === docId);
            addChatMessage(`Summarize ${doc.filename}`, 'user');
            addChatMessage(data.summary, 'ai');
        }
    } catch (error) {
        console.error('Error summarizing:', error);
        hideProcessingOverlay();
        showNotification('Failed to generate summary', 'error');
    }
}

async function deleteDocument(docId, event) {
    event.stopPropagation();
    
    if (!confirm('Are you sure you want to delete this document?')) return;
    
    try {
        const response = await fetch(`${API_BASE}/api/documents/${docId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            AppState.documents = AppState.documents.filter(d => d.id !== docId);
            if (AppState.selectedDocument?.id === docId) {
                clearDocumentSelection();
            }
            renderDocuments();
            updateDocumentStats();
            showNotification('Document deleted successfully', 'success');
        }
    } catch (error) {
        console.error('Error deleting document:', error);
        showNotification('Failed to delete document', 'error');
    }
}

function closeModal() {
    document.getElementById('documentModal').style.display = 'none';
    document.getElementById('documentFrame').src = '';
}

function triggerUpload() {
    document.getElementById('fileInput').click();
}

function formatTime(date) {
    return date.toLocaleTimeString('en-US', { 
        hour: 'numeric', 
        minute: '2-digit',
        hour12: true 
    });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function generateSessionId() {
    return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// Add notification styles
const style = document.createElement('style');
style.textContent = `
.notification {
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: rgba(30, 41, 59, 0.95);
    color: white;
    padding: 1rem 1.5rem;
    border-radius: 12px;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    transform: translateX(400px);
    transition: transform 0.3s ease;
    z-index: 10000;
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.1);
}

.notification.show {
    transform: translateX(0);
}

.notification.success {
    background: rgba(16, 185, 129, 0.95);
}

.notification.error {
    background: rgba(239, 68, 68, 0.95);
}

.notification.warning {
    background: rgba(245, 158, 11, 0.95);
}

.typing-dots {
    display: flex;
    gap: 4px;
}

.typing-dots span {
    width: 8px;
    height: 8px;
    background: var(--primary);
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

.modal {
    display: none;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.8);
    z-index: 9999;
    align-items: center;
    justify-content: center;
}

.modal-content {
    background: var(--dark-secondary);
    border-radius: 20px;
    width: 90%;
    max-width: 1200px;
    max-height: 90vh;
    overflow: hidden;
}

.modal-header {
    padding: 1.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.modal-body {
    padding: 1.5rem;
    overflow-y: auto;
    max-height: calc(90vh - 100px);
}

.processing-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
}

.processing-content {
    text-align: center;
    color: white;
}

.panel-header {
    padding: 1.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.panel-header h3 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 600;
    display: flex;
    align-items: center;
}

.panel-search {
    padding: 1rem 1.5rem;
}

.panel-search-input {
    width: 100%;
    padding: 0.5rem 1rem;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    color: white;
    font-size: 0.9rem;
}

.documents-section {
    flex: 1;
    overflow-y: auto;
    padding: 1rem;
}

.section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;
    padding: 0 0.5rem;
}

.view-toggles {
    display: flex;
    gap: 0.25rem;
}

.view-btn {
    padding: 0.25rem 0.5rem;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: var(--gray-400);
    cursor: pointer;
    transition: all 0.2s;
}

.view-btn.active {
    background: var(--primary);
    color: white;
    border-color: var(--primary);
}

.empty-state {
    text-align: center;
    padding: 3rem 1rem;
    color: var(--gray-500);
}

.empty-state i {
    font-size: 3rem;
    margin-bottom: 1rem;
    opacity: 0.5;
}

.panel-upload {
    padding: 1.5rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    text-align: center;
    cursor: pointer;
    transition: all 0.3s;
}

.panel-upload:hover {
    background: rgba(99, 102, 241, 0.1);
}

.panel-upload.dragover {
    background: rgba(99, 102, 241, 0.2);
    border-color: var(--primary);
}

.right-panel {
    border-left: 1px solid rgba(255, 255, 255, 0.1);
    border-right: none;
}

.panel-tabs {
    display: flex;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.panel-tab {
    flex: 1;
    padding: 1rem;
    background: transparent;
    border: none;
    color: var(--gray-400);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    transition: all 0.2s;
}

.panel-tab:hover {
    background: rgba(255, 255, 255, 0.05);
}

.panel-tab.active {
    color: var(--primary);
    border-bottom: 2px solid var(--primary);
}

.panel-content {
    padding: 1.5rem;
    overflow-y: auto;
    height: calc(100% - 60px);
}

.stats-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    margin-top: 1rem;
}

.stat {
    text-align: center;
}

.stat-value {
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--primary);
}

.stat-label {
    font-size: 0.85rem;
    color: var(--gray-500);
    display: block;
    margin-top: 0.25rem;
}

.status-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0;
}

.metric-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.metric-value {
    font-weight: 600;
    color: var(--primary);
}

.progress-bar {
    width: 100px;
    height: 8px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 4px;
    overflow: hidden;
}

.progress-fill {
    height: 100%;
    background: var(--primary);
    transition: width 0.3s;
}

.chat-welcome {
    text-align: center;
    padding: 3rem;
    color: var(--gray-400);
}

.welcome-icon {
    font-size: 4rem;
    margin-bottom: 1rem;
    color: var(--primary);
}

.mode-cards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    margin-top: 2rem;
}

.mode-card {
    padding: 1.5rem;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
}

.mode-card i {
    font-size: 2rem;
    color: var(--primary);
    margin-bottom: 0.5rem;
}

.mode-card h4 {
    margin: 0.5rem 0;
    font-size: 1rem;
}

.mode-card p {
    font-size: 0.85rem;
    color: var(--gray-500);
    margin: 0;
}

.message {
    margin-bottom: 1rem;
    animation: messageSlide 0.3s ease;
}

.message.user {
    text-align: right;
}

.message.user .message-bubble {
    background: var(--gradient-primary);
    color: white;
    display: inline-block;
    max-width: 70%;
    text-align: left;
}

.message.ai .message-bubble {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    max-width: 85%;
}

.message-bubble {
    padding: 1rem;
    border-radius: 16px;
    display: inline-block;
}

.message-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    color: var(--gray-400);
    font-size: 0.85rem;
}

.ai-label {
    font-weight: 500;
}

.confidence-badge {
    margin-left: auto;
    padding: 0.25rem 0.5rem;
    background: rgba(99, 102, 241, 0.2);
    border-radius: 12px;
    font-size: 0.75rem;
    color: var(--primary-light);
}

.message-text {
    color: white;
    line-height: 1.5;
}

.message-sources {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.sources-header {
    font-size: 0.85rem;
    font-weight: 500;
    margin-bottom: 0.5rem;
    color: var(--gray-400);
}

.source-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem 0;
    font-size: 0.85rem;
}

.source-item .confidence {
    margin-left: auto;
    color: var(--primary);
}

.source-card {
    display: flex;
    gap: 1rem;
    padding: 0.75rem;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    margin-top: 0.5rem;
    cursor: pointer;
    transition: all 0.2s;
}

.source-card:hover {
    background: rgba(255, 255, 255, 0.05);
    border-color: var(--primary);
}

.source-number {
    width: 24px;
    height: 24px;
    background: var(--primary);
    color: white;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    font-weight: 600;
}

.source-content {
    flex: 1;
}

.source-title {
    font-weight: 500;
    margin-bottom: 0.25rem;
}

.source-meta {
    font-size: 0.75rem;
    color: var(--gray-500);
}

.message-footer {
    display: flex;
    justify-content: space-between;
    margin-top: 0.5rem;
    font-size: 0.75rem;
    color: var(--gray-500);
}

.chat-input-wrapper {
    display: flex;
    gap: 0.5rem;
    align-items: center;
}

.input-info {
    display: flex;
    gap: 1rem;
    margin-top: 0.5rem;
    font-size: 0.75rem;
    color: var(--gray-500);
}

.separator {
    opacity: 0.5;
}

.btn-send {
    padding: 0.75rem 1.5rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.category-section {
    padding: 1rem 1.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.category-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.5rem;
    font-size: 0.85rem;
    color: var(--gray-400);
}

.category-count {
    background: rgba(255, 255, 255, 0.1);
    padding: 0.125rem 0.5rem;
    border-radius: 10px;
}

.doc-card.selected {
    border-color: var(--primary) !important;
    background: rgba(99, 102, 241, 0.1) !important;
}

.context-badge {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
    transition: all 0.3s;
}

.context-badge.document-mode {
    background: rgba(99, 102, 241, 0.1);
    border-color: rgba(99, 102, 241, 0.3);
}

.context-badge.reference-mode {
    background: rgba(6, 182, 212, 0.1);
    border-color: rgba(6, 182, 212, 0.3);
}

.badge-icon {
    width: 40px;
    height: 40px;
    background: var(--gradient-primary);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
}

.badge-content {
    flex: 1;
}

.badge-title {
    display: block;
    font-weight: 600;
    color: white;
}

.badge-subtitle {
    display: block;
    font-size: 0.85rem;
    color: var(--gray-400);
    margin-top: 0.125rem;
}

.badge-close {
    background: transparent;
    border: none;
    color: var(--gray-400);
    cursor: pointer;
    padding: 0.5rem;
    transition: all 0.2s;
}

.badge-close:hover {
    color: white;
}

.chat-actions {
    display: flex;
    gap: 0.5rem;
}
`;
document.head.appendChild(style);