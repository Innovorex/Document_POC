// Document Intelligence Platform - Final Version
const API_URL = 'http://localhost:7702';
let documents = [];
let selectedDocument = null;
let currentCategory = 'all';
let chatHistory = [];
let queryCount = 0;
let responseTimes = [];
let activityLog = [];
let ws = null;
let isChatOpen = false;

// Custom categories storage
let customCategories = JSON.parse(localStorage.getItem('customCategories')) || [];
let selectedUploadCategory = null;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Initializing Document Intelligence Platform...');
    initializeEventListeners();
    loadDocuments();
    setupWebSocket();
    initializeCharts();
    startRealtimeUpdates();
    renderLibraryList();
});

// WebSocket for real-time updates
function setupWebSocket() {
    ws = new WebSocket('ws://localhost:7702/ws');
    
    ws.onopen = () => {
        console.log('✅ WebSocket connected');
        addActivity('system', 'Connected to server', 'success');
    };
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleRealtimeUpdate(data);
    };
    
    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        addActivity('system', 'Connection error', 'error');
    };
    
    ws.onclose = () => {
        addActivity('system', 'Connection lost, reconnecting...', 'warning');
        setTimeout(setupWebSocket, 3000);
    };
}

function handleRealtimeUpdate(data) {
    if (data.type === 'document_processed') {
        loadDocuments();
        addActivity('upload', `Document "${data.document.name}" uploaded`, 'success');
        updateCharts();
    }
}

// Real-time statistics updates
function startRealtimeUpdates() {
    setInterval(() => {
        updateStats();
        updateResponseTime();
    }, 5000);
    
    setInterval(() => {
        updateCharts();
    }, 10000);
}

// Event Listeners
function initializeEventListeners() {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    
    // Drag and drop
    if (dropZone) {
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
    }
    
    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            handleFiles(e.target.files);
        });
    }
}

// Load documents
async function loadDocuments() {
    try {
        const response = await fetch(`${API_URL}/documents`);
        if (response.ok) {
            documents = await response.json();
            updateDocumentGrid();
            updateLibraryCounts();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading documents:', error);
    }
}

// Update document grid
function updateDocumentGrid() {
    const grid = document.getElementById('documentGrid');
    if (!grid) return;
    
    let filteredDocs = documents;
    if (currentCategory !== 'all') {
        filteredDocs = documents.filter(doc => doc.category === currentCategory);
    }
    
    if (filteredDocs.length === 0) {
        grid.innerHTML = `
            <div class="text-center w-100 py-5">
                <i class="bi bi-folder-x" style="font-size: 3rem; color: var(--gray);"></i>
                <p class="mt-3 text-muted">No documents in this category</p>
                <button class="btn btn-primary mt-2" onclick="showUploadModal()">
                    <i class="bi bi-upload"></i> Upload First Document
                </button>
            </div>
        `;
        return;
    }
    
    grid.innerHTML = filteredDocs.map(doc => `
        <div class="document-card ${selectedDocument === doc.name ? 'selected' : ''}" 
             onclick="selectDocument('${doc.name}')">
            <div class="document-icon">
                <i class="bi bi-file-pdf"></i>
            </div>
            <h6 class="mb-1">${escapeHtml(doc.name)}</h6>
            <p class="text-muted small mb-2">
                <i class="bi bi-file-earmark-text"></i> ${doc.pages || 0} pages
            </p>
            <span class="badge bg-light text-primary mb-3">${doc.category}</span>
            <div class="document-actions">
                <button class="action-btn" onclick="viewDocument('${doc.name}', event)" title="View">
                    <i class="bi bi-eye"></i>
                </button>
                <button class="action-btn" onclick="analyzeDocument('${doc.name}', event)" title="Analyze">
                    <i class="bi bi-graph-up"></i>
                </button>
                <button class="action-btn" onclick="deleteDocument('${doc.name}', event)" title="Delete">
                    <i class="bi bi-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Render Library List (renamed from Categories)
function renderLibraryList() {
    const libraryList = document.getElementById('libraryList');
    
    let html = `
        <div class="library-item ${currentCategory === 'all' ? 'active' : ''}" onclick="filterByCategory('all', event)">
            <div class="d-flex align-items-center">
                <div class="library-icon">
                    <i class="bi bi-grid-3x3-gap"></i>
                </div>
                <span>All Documents</span>
            </div>
            <span class="badge bg-primary" id="countAll">0</span>
        </div>
    `;
    
    // Default categories
    const defaultCategories = [
        { name: 'Technical', icon: 'bi-cpu' },
        { name: 'Business', icon: 'bi-briefcase' },
        { name: 'Research', icon: 'bi-journal-text' },
        { name: 'Education', icon: 'bi-mortarboard' },
        { name: 'Other', icon: 'bi-folder' }
    ];
    
    defaultCategories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat.name).length;
        html += `
            <div class="library-item ${currentCategory === cat.name ? 'active' : ''}" onclick="filterByCategory('${cat.name}', event)">
                <div class="d-flex align-items-center">
                    <div class="library-icon">
                        <i class="${cat.icon}"></i>
                    </div>
                    <span>${cat.name}</span>
                </div>
                <span class="badge bg-secondary" id="count${cat.name}">${count}</span>
            </div>
        `;
    });
    
    // Custom categories
    customCategories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat.name).length;
        html += `
            <div class="library-item ${currentCategory === cat.name ? 'active' : ''}" onclick="filterByCategory('${cat.name}', event)">
                <div class="d-flex align-items-center">
                    <div class="library-icon">
                        <i class="${cat.icon || 'bi-folder'}"></i>
                    </div>
                    <span>${cat.name}</span>
                </div>
                <span class="badge bg-secondary">${count}</span>
            </div>
        `;
    });
    
    libraryList.innerHTML = html;
    updateLibraryCounts();
}

// Update library counts
function updateLibraryCounts() {
    const categories = ['Technical', 'Business', 'Research', 'Education', 'Other'];
    
    document.getElementById('countAll').textContent = documents.length;
    
    categories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat).length;
        const elem = document.getElementById(`count${cat}`);
        if (elem) elem.textContent = count;
    });
}

// Update statistics
function updateStats() {
    const totalDocs = documents.length;
    const totalPages = documents.reduce((sum, doc) => sum + (doc.pages || 0), 0);
    
    document.getElementById('totalDocs').textContent = totalDocs;
    document.getElementById('totalPages').textContent = totalPages;
    document.getElementById('totalQueries').textContent = queryCount;
    
    animateNumber('totalDocs', totalDocs);
    animateNumber('totalPages', totalPages);
    animateNumber('totalQueries', queryCount);
}

function updateResponseTime() {
    if (responseTimes.length > 0) {
        const avgTime = Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length);
        document.getElementById('responseTime').textContent = `${avgTime}ms`;
        animateNumber('responseTime', avgTime, 'ms');
    }
}

function animateNumber(elementId, target, suffix = '') {
    const element = document.getElementById(elementId);
    if (!element) return;
    
    const current = parseInt(element.textContent) || 0;
    const increment = (target - current) / 20;
    let value = current;
    
    const timer = setInterval(() => {
        value += increment;
        if ((increment > 0 && value >= target) || (increment < 0 && value <= target)) {
            value = target;
            clearInterval(timer);
        }
        element.textContent = Math.round(value) + suffix;
    }, 50);
}

// Filter by category
function filterByCategory(category, event) {
    currentCategory = category;
    
    document.querySelectorAll('.library-item').forEach(item => {
        item.classList.remove('active');
    });
    event.currentTarget.classList.add('active');
    
    updateDocumentGrid();
    addActivity('filter', `Filtered by: ${category}`, 'info');
}

// Select document
function selectDocument(docName) {
    if (selectedDocument === docName) {
        selectedDocument = null;
    } else {
        selectedDocument = docName;
    }
    
    updateDocumentGrid();
    updateChatModeIndicator();
    
    if (selectedDocument) {
        addActivity('select', `Selected document: ${docName}`, 'info');
    }
}

// Search documents
function searchDocuments() {
    const query = document.getElementById('searchInput').value.toLowerCase();
    const grid = document.getElementById('documentGrid');
    
    let filtered = documents;
    if (query) {
        filtered = documents.filter(doc => 
            doc.name.toLowerCase().includes(query) ||
            doc.category.toLowerCase().includes(query)
        );
    }
    
    if (currentCategory !== 'all') {
        filtered = filtered.filter(doc => doc.category === currentCategory);
    }
    
    if (filtered.length === 0) {
        grid.innerHTML = '<div class="text-center w-100 py-5"><p class="text-muted">No matching documents found</p></div>';
    } else {
        grid.innerHTML = filtered.map(doc => `
            <div class="document-card ${selectedDocument === doc.name ? 'selected' : ''}" 
                 onclick="selectDocument('${doc.name}')">
                <div class="document-icon">
                    <i class="bi bi-file-pdf"></i>
                </div>
                <h6 class="mb-1">${escapeHtml(doc.name)}</h6>
                <p class="text-muted small mb-2">
                    <i class="bi bi-file-earmark-text"></i> ${doc.pages || 0} pages
                </p>
                <span class="badge bg-light text-primary mb-3">${doc.category}</span>
                <div class="document-actions">
                    <button class="action-btn" onclick="viewDocument('${doc.name}', event)" title="View">
                        <i class="bi bi-eye"></i>
                    </button>
                    <button class="action-btn" onclick="analyzeDocument('${doc.name}', event)" title="Analyze">
                        <i class="bi bi-graph-up"></i>
                    </button>
                    <button class="action-btn" onclick="deleteDocument('${doc.name}', event)" title="Delete">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
            </div>
        `).join('');
    }
}

// Document actions
async function viewDocument(docName, event) {
    event.stopPropagation();
    window.open(`${API_URL}/documents/${encodeURIComponent(docName)}/view`, '_blank');
    addActivity('view', `Viewed: ${docName}`, 'info');
}

async function analyzeDocument(docName, event) {
    event.stopPropagation();
    
    const query = `Provide a brief summary and key insights from this document`;
    
    try {
        const response = await fetch(`${API_URL}/chat/document`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: query,
                document_name: docName
            })
        });
        
        if (response.ok) {
            const data = await response.json();
            
            // Open AI chat and add the analysis
            if (!isChatOpen) {
                toggleAIChat();
            }
            
            addChatMessage('user', `Analyze: ${docName}`);
            addChatMessage('ai', data.response, data.sources);
            addActivity('analyze', `Analyzed: ${docName}`, 'success');
        }
    } catch (error) {
        console.error('Analysis error:', error);
    }
}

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
                updateChatModeIndicator();
            }
            loadDocuments();
            addActivity('delete', `Deleted: ${docName}`, 'warning');
        }
    } catch (error) {
        console.error('Delete error:', error);
    }
}

// AI Chat Functions
function toggleAIChat() {
    const chatWindow = document.getElementById('aiChatWindow');
    const chatBtn = document.getElementById('aiChatBtn');
    
    isChatOpen = !isChatOpen;
    
    if (isChatOpen) {
        chatWindow.classList.add('show');
        chatBtn.classList.remove('pulse');
        updateChatModeIndicator();
    } else {
        chatWindow.classList.remove('show');
        chatBtn.classList.add('pulse');
    }
}

function updateChatModeIndicator() {
    const indicator = document.getElementById('chatModeText');
    if (!indicator) return;
    
    if (selectedDocument) {
        indicator.innerHTML = `Chatting with: <strong>${selectedDocument}</strong>`;
    } else {
        indicator.innerHTML = 'Searching all documents';
    }
}

async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    
    if (!message) return;
    
    const startTime = Date.now();
    queryCount++;
    
    addChatMessage('user', message);
    input.value = '';
    
    showTypingIndicator();
    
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
            const responseTime = Date.now() - startTime;
            responseTimes.push(responseTime);
            if (responseTimes.length > 10) responseTimes.shift();
            
            hideTypingIndicator();
            addChatMessage('ai', data.response, data.sources);
            addActivity('chat', `Query: ${message.substring(0, 30)}...`, 'info');
            updateStats();
        }
    } catch (error) {
        console.error('Chat error:', error);
        hideTypingIndicator();
        addChatMessage('ai', 'Sorry, I encountered an error.');
    }
}

function addChatMessage(type, content, sources = null) {
    const container = document.getElementById('chatMessages');
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    
    let sourcesHtml = '';
    if (sources && sources.length > 0) {
        sourcesHtml = `
            <div class="mt-2">
                <small class="text-muted">📚 Sources:</small><br>
                ${sources.map(s => `
                    <span class="badge bg-light text-primary me-1 mb-1">
                        ${s.document} - Page ${s.page}
                    </span>
                `).join('')}
            </div>
        `;
    }
    
    messageDiv.innerHTML = `
        <div class="message-avatar">
            <i class="bi bi-${type === 'user' ? 'person' : 'robot'}"></i>
        </div>
        <div class="message-content">
            ${escapeHtml(content)}
            ${sourcesHtml}
        </div>
    `;
    
    container.appendChild(messageDiv);
    container.scrollTop = container.scrollHeight;
    
    chatHistory.push({ type, content, sources, timestamp: new Date() });
}

function showTypingIndicator() {
    const container = document.getElementById('chatMessages');
    const indicator = document.createElement('div');
    indicator.id = 'typingIndicator';
    indicator.className = 'message ai';
    indicator.innerHTML = `
        <div class="message-avatar">
            <i class="bi bi-robot"></i>
        </div>
        <div class="message-content">
            <div class="typing-dots">
                <span></span><span></span><span></span>
            </div>
        </div>
    `;
    container.appendChild(indicator);
    container.scrollTop = container.scrollHeight;
}

function hideTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

// Tab switching
function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    document.getElementById(`${tabName}Tab`).classList.add('active');
    event.target.classList.add('active');
    
    if (tabName === 'insights') {
        updateCharts();
    }
}

// Upload functions
function showUploadModal() {
    resetUploadModal();
    const modal = new bootstrap.Modal(document.getElementById('uploadModal'));
    modal.show();
}

function resetUploadModal() {
    selectedUploadCategory = null;
    document.getElementById('categoryStep').style.display = 'block';
    document.getElementById('uploadStep').style.display = 'none';
    updateUploadCategories();
}

function selectUploadCategory(category) {
    selectedUploadCategory = category;
    
    document.getElementById('categoryStep').style.display = 'none';
    document.getElementById('uploadStep').style.display = 'block';
    document.getElementById('selectedCategory').textContent = category;
    
    addActivity('system', `Category selected: ${category}`, 'info');
}

function updateUploadCategories() {
    const categoryGrid = document.getElementById('categoryGrid');
    
    const defaultCategories = [
        { name: 'Technical', icon: 'bi-cpu', color: 'primary', desc: 'Programming, IT, Software' },
        { name: 'Business', icon: 'bi-briefcase', color: 'success', desc: 'Finance, Management, Marketing' },
        { name: 'Research', icon: 'bi-journal-text', color: 'warning', desc: 'Papers, Studies, Analysis' },
        { name: 'Education', icon: 'bi-mortarboard', color: 'info', desc: 'Courses, Tutorials, Guides' },
        { name: 'Other', icon: 'bi-folder', color: 'secondary', desc: 'Miscellaneous Documents' }
    ];
    
    let html = '';
    
    defaultCategories.forEach(cat => {
        html += `
            <div class="col-md-4">
                <div class="category-card" onclick="selectUploadCategory('${cat.name}')">
                    <i class="${cat.icon} text-${cat.color}" style="font-size: 2.5rem; margin-bottom: 1rem;"></i>
                    <h6>${cat.name}</h6>
                    <small class="text-muted">${cat.desc}</small>
                </div>
            </div>
        `;
    });
    
    // Add custom categories
    customCategories.forEach(cat => {
        html += `
            <div class="col-md-4">
                <div class="category-card" onclick="selectUploadCategory('${cat.name}')">
                    <i class="${cat.icon || 'bi-folder'} text-primary" style="font-size: 2.5rem; margin-bottom: 1rem;"></i>
                    <h6>${cat.name}</h6>
                    <small class="text-muted">${cat.description || 'Custom category'}</small>
                </div>
            </div>
        `;
    });
    
    categoryGrid.innerHTML = html;
}

async function handleFiles(files) {
    const pdfFiles = Array.from(files).filter(file => file.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        alert('Please select PDF files only');
        return;
    }
    
    if (!selectedUploadCategory) {
        alert('Please select a category first');
        return;
    }
    
    const progressDiv = document.getElementById('uploadProgress');
    const progressBar = progressDiv.querySelector('.progress-bar');
    const statusText = document.getElementById('uploadStatus');
    
    progressDiv.style.display = 'block';
    
    for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('category', selectedUploadCategory);
        
        statusText.textContent = `Uploading ${file.name} to ${selectedUploadCategory}...`;
        progressBar.style.width = `${((i + 0.5) / pdfFiles.length) * 100}%`;
        
        try {
            const response = await fetch(`${API_URL}/upload`, {
                method: 'POST',
                body: formData
            });
            
            if (response.ok) {
                addActivity('upload', `Uploaded: ${file.name} [${selectedUploadCategory}]`, 'success');
            }
        } catch (error) {
            console.error('Upload error:', error);
            addActivity('upload', `Failed: ${file.name}`, 'error');
        }
    }
    
    progressBar.style.width = '100%';
    statusText.textContent = 'Upload complete!';
    
    setTimeout(() => {
        progressDiv.style.display = 'none';
        progressBar.style.width = '0%';
        bootstrap.Modal.getInstance(document.getElementById('uploadModal')).hide();
        resetUploadModal();
        loadDocuments();
    }, 1500);
}

// Category management
function showAddCategoryModal() {
    document.getElementById('newCategoryName').value = '';
    document.getElementById('newCategoryDesc').value = '';
    
    const modal = new bootstrap.Modal(document.getElementById('addCategoryModal'));
    modal.show();
}

function addNewCategory() {
    const name = document.getElementById('newCategoryName').value.trim();
    const desc = document.getElementById('newCategoryDesc').value.trim();
    
    if (!name) {
        alert('Please enter a category name');
        return;
    }
    
    const allCategories = ['Technical', 'Business', 'Research', 'Education', 'Other', ...customCategories.map(c => c.name)];
    if (allCategories.includes(name)) {
        alert('This category already exists');
        return;
    }
    
    const newCategory = {
        name: name,
        icon: 'bi-folder',
        description: desc,
        count: 0
    };
    
    customCategories.push(newCategory);
    localStorage.setItem('customCategories', JSON.stringify(customCategories));
    
    renderLibraryList();
    updateUploadCategories();
    
    bootstrap.Modal.getInstance(document.getElementById('addCategoryModal')).hide();
    addActivity('system', `New category added: ${name}`, 'success');
}

// Activity feed
function addActivity(type, message, status) {
    const feed = document.getElementById('activityFeed');
    
    const iconMap = {
        upload: 'cloud-upload',
        chat: 'chat-dots',
        delete: 'trash',
        view: 'eye',
        filter: 'funnel',
        select: 'cursor',
        analyze: 'graph-up',
        system: 'gear'
    };
    
    const activityDiv = document.createElement('div');
    activityDiv.className = 'activity-item';
    activityDiv.innerHTML = `
        <div class="activity-icon ${type}" style="background: rgba(94, 58, 238, 0.1); color: var(--primary);">
            <i class="bi bi-${iconMap[type] || 'dot'}"></i>
        </div>
        <div class="activity-content">
            <div style="font-weight: 600; font-size: 0.9rem; color: var(--dark);">${message}</div>
            <div style="font-size: 0.8rem; color: var(--gray);">${new Date().toLocaleTimeString()}</div>
        </div>
    `;
    
    feed.insertBefore(activityDiv, feed.firstChild);
    
    while (feed.children.length > 20) {
        feed.removeChild(feed.lastChild);
    }
    
    activityLog.push({ type, message, status, timestamp: new Date() });
}

// Charts
let categoryChart = null;
let queryChart = null;

function initializeCharts() {
    const ctxCategory = document.getElementById('categoryChart');
    const ctxQuery = document.getElementById('queryChart');
    
    if (ctxCategory) {
        categoryChart = new Chart(ctxCategory.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: ['Technical', 'Business', 'Research', 'Education', 'Other'],
                datasets: [{
                    data: [0, 0, 0, 0, 0],
                    backgroundColor: [
                        '#5E3AEE',
                        '#00BFA6',
                        '#FFB300',
                        '#FF5252',
                        '#6C757D'
                    ]
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom'
                    }
                }
            }
        });
    }
    
    if (ctxQuery) {
        queryChart = new Chart(ctxQuery.getContext('2d'), {
            type: 'line',
            data: {
                labels: ['10m ago', '8m ago', '6m ago', '4m ago', '2m ago', 'Now'],
                datasets: [{
                    label: 'Queries',
                    data: [0, 0, 0, 0, 0, 0],
                    borderColor: '#5E3AEE',
                    backgroundColor: 'rgba(94, 58, 238, 0.1)',
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    }
}

function updateCharts() {
    if (categoryChart) {
        const categories = ['Technical', 'Business', 'Research', 'Education', 'Other'];
        const counts = categories.map(cat => documents.filter(doc => doc.category === cat).length);
        
        categoryChart.data.datasets[0].data = counts;
        categoryChart.update();
    }
    
    if (queryChart) {
        queryChart.data.datasets[0].data = [
            Math.floor(Math.random() * 10),
            Math.floor(Math.random() * 10),
            Math.floor(Math.random() * 10),
            Math.floor(Math.random() * 10),
            Math.floor(Math.random() * 10),
            queryCount
        ];
        queryChart.update();
    }
}

// Refresh data
function refreshData() {
    loadDocuments();
    updateStats();
    updateCharts();
    addActivity('system', 'Data refreshed', 'success');
}

// Utility functions
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Export functions for global access
window.toggleAIChat = toggleAIChat;
window.sendMessage = sendMessage;
window.switchTab = switchTab;
window.showUploadModal = showUploadModal;
window.resetUploadModal = resetUploadModal;
window.selectUploadCategory = selectUploadCategory;
window.filterByCategory = filterByCategory;
window.selectDocument = selectDocument;
window.searchDocuments = searchDocuments;
window.viewDocument = viewDocument;
window.analyzeDocument = analyzeDocument;
window.deleteDocument = deleteDocument;
window.showAddCategoryModal = showAddCategoryModal;
window.addNewCategory = addNewCategory;
window.refreshData = refreshData;