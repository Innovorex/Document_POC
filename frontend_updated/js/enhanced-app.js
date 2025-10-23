// Enhanced Document Library with Real-time Insights
const API_URL = 'https://backendscan.innovorex.co.in';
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
let selectedCategoryIcon = 'bi-folder';

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Initializing Enhanced Document Library...');
    initializeEventListeners();
    loadDocuments();
    setupWebSocket();
    initializeCharts();
    startRealtimeUpdates();
    
    // Load custom categories
    if (customCategories.length > 0) {
        renderCategoryList();
    }
});

// WebSocket for real-time updates
function setupWebSocket() {
    ws = new WebSocket('wss://backendscan.innovorex.co.in/ws');
    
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

// Handle real-time updates
function handleRealtimeUpdate(data) {
    if (data.type === 'document_processed') {
        loadDocuments();
        addActivity('upload', `Document "${data.document.name}" uploaded`, 'success');
        updateCharts();
    }
}

// Real-time statistics updates
function startRealtimeUpdates() {
    // Update stats every 5 seconds
    setInterval(() => {
        updateStats();
        updateResponseTime();
    }, 5000);
    
    // Update charts every 10 seconds
    setInterval(() => {
        updateCharts();
    }, 10000);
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
    
    fileInput.addEventListener('change', (e) => {
        handleFiles(e.target.files);
    });
}

// Load documents
async function loadDocuments() {
    try {
        const response = await fetch(`${API_URL}/api/documents`);
        if (response.ok) {
            const rawDocuments = await response.json();
            // Map backend format to frontend format
            documents = rawDocuments.map(doc => ({
                id: doc.id,
                name: doc.filename || 'Untitled',
                pages: doc.metadata?.page_count || 0,
                category: doc.metadata?.category || 'General',
                status: doc.status,
                uploadTime: doc.upload_time,
                uploadPath: doc.upload_path
            }));
            updateDocumentGrid();
            updateCategoryCounts();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading documents:', error);
    }
}

// Update document grid
function updateDocumentGrid() {
    const grid = document.getElementById('documentGrid');
    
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
        <div class="document-card ${selectedDocument === doc.id ? 'selected' : ''}"
             onclick="selectDocument('${doc.id}')">
            <div class="document-icon">
                <i class="bi bi-file-pdf"></i>
            </div>
            <h6 class="mb-1">${doc.name}</h6>
            <p class="text-muted small mb-2">
                <i class="bi bi-file-earmark-text"></i> ${doc.pages || 0} pages
            </p>
            <span class="badge bg-light text-primary mb-3">${doc.category}</span>
            <div class="document-actions">
                <button class="action-btn" onclick="viewDocument('${doc.id}', event)" title="View">
                    <i class="bi bi-eye"></i>
                </button>
                <button class="action-btn" onclick="analyzeDocument('${doc.id}', event)" title="Analyze">
                    <i class="bi bi-graph-up"></i>
                </button>
                <button class="action-btn" onclick="deleteDocument('${doc.id}', event)" title="Delete">
                    <i class="bi bi-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Update category counts
function updateCategoryCounts() {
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
    
    // Animate numbers
    animateNumber('totalDocs', totalDocs);
    animateNumber('totalPages', totalPages);
    animateNumber('totalQueries', queryCount);
}

// Update response time
function updateResponseTime() {
    if (responseTimes.length > 0) {
        const avgTime = Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length);
        document.getElementById('responseTime').textContent = `${avgTime}ms`;
        animateNumber('responseTime', avgTime, 'ms');
    }
}

// Animate numbers
function animateNumber(elementId, target, suffix = '') {
    const element = document.getElementById(elementId);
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

// Select document
function selectDocument(docId) {
    if (selectedDocument === docId) {
        selectedDocument = null;
        updateMode('reference');
    } else {
        selectedDocument = docId;
        updateMode('document');
    }
    updateDocumentGrid();
    const doc = documents.find(d => d.id === docId);
    const docName = doc ? doc.name : 'Document';
    addActivity('select', `Selected document: ${docName}`, 'info');
}

// Update mode indicator
function updateMode(mode) {
    const modeElem = document.getElementById('currentMode');
    // Check if element exists before trying to modify it
    if (!modeElem) {
        console.warn('currentMode element not found, skipping mode update');
        return;
    }

    if (mode === 'document' && selectedDocument) {
        modeElem.className = 'badge bg-warning text-dark px-3 py-2';
        modeElem.innerHTML = `<i class="bi bi-file-text"></i> Document: ${selectedDocument.substring(0, 20)}...`;
    } else {
        modeElem.className = 'badge bg-primary px-3 py-2';
        modeElem.innerHTML = `<i class="bi bi-search"></i> Reference Mode`;
    }
}

// Filter by category
function filterByCategory(category, event) {
    currentCategory = category;
    
    document.querySelectorAll('.category-item').forEach(item => {
        item.classList.remove('active');
    });
    event.currentTarget.classList.add('active');
    
    updateDocumentGrid();
    addActivity('filter', `Filtered by: ${category}`, 'info');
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
    
    // Re-render with filtered documents
    if (filtered.length === 0) {
        grid.innerHTML = '<div class="text-center w-100 py-5"><p class="text-muted">No matching documents found</p></div>';
    } else {
        grid.innerHTML = filtered.map(doc => `
            <div class="document-card ${selectedDocument === doc.name ? 'selected' : ''}" 
                 onclick="selectDocument('${doc.name}')">
                <div class="document-icon">
                    <i class="bi bi-file-pdf"></i>
                </div>
                <h6 class="mb-1">${doc.name}</h6>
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

// Show upload modal
function showUploadModal() {
    const modal = new bootstrap.Modal(document.getElementById('uploadModal'));
    modal.show();
}

// Global variable for selected upload category
let selectedUploadCategory = null;

// Select category for upload
function selectUploadCategory(category) {
    selectedUploadCategory = category;
    
    // Update UI
    document.getElementById('categoryStep').style.display = 'none';
    document.getElementById('uploadStep').style.display = 'block';
    document.getElementById('selectedCategory').textContent = category;
    
    // Highlight selected category
    document.querySelectorAll('.category-card').forEach(card => {
        card.classList.remove('selected');
    });
    event.currentTarget.classList.add('selected');
    
    addActivity('system', `Category selected: ${category}`, 'info');
}

// Reset upload modal to category selection
function resetUploadModal() {
    selectedUploadCategory = null;
    document.getElementById('categoryStep').style.display = 'block';
    document.getElementById('uploadStep').style.display = 'none';
    document.querySelectorAll('.category-card').forEach(card => {
        card.classList.remove('selected');
    });
}

// Handle file upload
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
            const response = await fetch(`${API_URL}/api/upload`, {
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
        resetUploadModal(); // Reset for next upload
        loadDocuments();
    }, 1500);
}

// Show upload modal with reset
function showUploadModal() {
    resetUploadModal();
    const modal = new bootstrap.Modal(document.getElementById('uploadModal'));
    modal.show();
}

// View document
async function viewDocument(docId, event) {
    event.stopPropagation();
    const doc = documents.find(d => d.id === docId);
    const docName = doc ? doc.name : 'Document';
    window.open(`${API_URL}/api/documents/${encodeURIComponent(docId)}/view`, '_blank');
    addActivity('view', `Viewed: ${docName}`, 'info');
}

// Analyze document (new feature)
async function analyzeDocument(docId, event) {
    event.stopPropagation();
    const doc = documents.find(d => d.id === docId);
    const docName = doc ? doc.name : 'Document';

    // Send a special query to analyze the document
    const query = `Provide a brief summary and key insights from this document`;

    try {
        const response = await fetch(`${API_URL}/api/chat/document`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: query,
                document_id: docId
            })
        });

        if (response.ok) {
            const data = await response.json();
            addMessage('user', `Analyze: ${docName}`);
            addMessage('ai', data.response);
            switchTab('chat');
            addActivity('analyze', `Analyzed: ${docName}`, 'success');
        }
    } catch (error) {
        console.error('Analysis error:', error);
    }
}

// Delete document
async function deleteDocument(docId, event) {
    event.stopPropagation();
    const doc = documents.find(d => d.id === docId);
    const docName = doc ? doc.name : 'Document';

    if (!confirm(`Delete "${docName}"?`)) return;

    try {
        const response = await fetch(`${API_URL}/api/documents/${encodeURIComponent(docId)}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            if (selectedDocument === docId) {
                selectedDocument = null;
                updateMode('reference');
            }
            loadDocuments();
            addActivity('delete', `Deleted: ${docName}`, 'warning');
        }
    } catch (error) {
        console.error('Delete error:', error);
    }
}

// Send chat message
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    
    if (!message) return;
    
    const startTime = Date.now();
    queryCount++;
    
    addMessage('user', message);
    input.value = '';
    
    // Show typing indicator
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
            addMessage('ai', data.response, data.sources);
            addActivity('chat', `Query: ${message.substring(0, 30)}...`, 'info');
            updateStats();
        }
    } catch (error) {
        console.error('Chat error:', error);
        hideTypingIndicator();
        addMessage('ai', 'Sorry, I encountered an error.');
    }
}

// Add message to chat
function addMessage(type, content, sources = null) {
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
            ${content}
            ${sourcesHtml}
        </div>
    `;
    
    container.appendChild(messageDiv);
    container.scrollTop = container.scrollHeight;
    
    chatHistory.push({ type, content, sources, timestamp: new Date() });
}

// Typing indicator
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
            <span class="spinner"></span> AI is thinking...
        </div>
    `;
    container.appendChild(indicator);
    container.scrollTop = container.scrollHeight;
}

function hideTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

// Switch tabs
function switchTab(tabName) {
    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Show selected tab
    document.getElementById(`${tabName}Tab`).classList.add('active');
    event.target.classList.add('active');
    
    // Update charts if insights tab
    if (tabName === 'insights') {
        updateCharts();
    }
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
    
    const colorMap = {
        success: 'success',
        error: 'danger',
        warning: 'warning',
        info: 'primary'
    };
    
    const activityDiv = document.createElement('div');
    activityDiv.className = 'activity-item';
    activityDiv.innerHTML = `
        <div class="activity-icon ${type}">
            <i class="bi bi-${iconMap[type] || 'dot'}"></i>
        </div>
        <div class="activity-content">
            <div class="activity-title">${message}</div>
            <div class="activity-time">${new Date().toLocaleTimeString()}</div>
        </div>
    `;
    
    feed.insertBefore(activityDiv, feed.firstChild);
    
    // Keep only last 20 activities
    while (feed.children.length > 20) {
        feed.removeChild(feed.lastChild);
    }
    
    activityLog.push({ type, message, status, timestamp: new Date() });
}

// Charts
let categoryChart = null;
let queryChart = null;

function initializeCharts() {
    // Category distribution chart
    const ctxCategory = document.getElementById('categoryChart').getContext('2d');
    categoryChart = new Chart(ctxCategory, {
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
    
    // Query trends chart
    const ctxQuery = document.getElementById('queryChart').getContext('2d');
    queryChart = new Chart(ctxQuery, {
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

function updateCharts() {
    // Update category chart
    const categories = ['Technical', 'Business', 'Research', 'Education', 'Other'];
    const counts = categories.map(cat => documents.filter(doc => doc.category === cat).length);
    
    categoryChart.data.datasets[0].data = counts;
    categoryChart.update();
    
    // Update query trend (simulated data)
    queryChart.data.datasets[0].data = [
        Math.floor(Math.random() * 10),
        Math.floor(Math.random() * 10),
        Math.floor(Math.random() * 10),
        Math.floor(Math.random() * 10),
        Math.floor(Math.random() * 10),
        queryCount
    ];
    queryChart.update();
    
    // Update keyword cloud
    updateKeywordCloud();
}

function updateKeywordCloud() {
    const keywords = [
        'AI', 'Machine Learning', 'Data', 'Analysis', 'Document',
        'PDF', 'Research', 'Business', 'Technical', 'Education'
    ];
    
    const cloud = document.getElementById('keywordCloud');
    cloud.innerHTML = keywords.map(keyword => {
        const size = Math.random() * 20 + 12;
        const color = ['primary', 'secondary', 'success', 'info', 'warning'][Math.floor(Math.random() * 5)];
        return `<span class="badge bg-${color} m-1" style="font-size: ${size}px">${keyword}</span>`;
    }).join('');
}

// Refresh data
function refreshData() {
    loadDocuments();
    updateStats();
    updateCharts();
    addActivity('system', 'Data refreshed', 'success');
}

// Custom Category Management
function showAddCategoryModal() {
    selectedCategoryIcon = 'bi-folder';
    document.getElementById('newCategoryName').value = '';
    document.getElementById('newCategoryDesc').value = '';
    document.querySelectorAll('.icon-option').forEach(opt => opt.classList.remove('selected'));
    
    const modal = new bootstrap.Modal(document.getElementById('addCategoryModal'));
    modal.show();
}

function selectCategoryIcon(iconClass) {
    selectedCategoryIcon = iconClass;
    document.querySelectorAll('.icon-option').forEach(opt => opt.classList.remove('selected'));
    event.currentTarget.classList.add('selected');
}

function addNewCategory() {
    const name = document.getElementById('newCategoryName').value.trim();
    const desc = document.getElementById('newCategoryDesc').value.trim();
    
    if (!name) {
        alert('Please enter a category name');
        return;
    }
    
    // Check if category already exists
    const allCategories = ['Technical', 'Business', 'Research', 'Education', 'Other', ...customCategories.map(c => c.name)];
    if (allCategories.includes(name)) {
        alert('This category already exists');
        return;
    }
    
    // Add to custom categories
    const newCategory = {
        name: name,
        icon: selectedCategoryIcon,
        description: desc,
        count: 0
    };
    
    customCategories.push(newCategory);
    localStorage.setItem('customCategories', JSON.stringify(customCategories));
    
    // Update UI
    renderCategoryList();
    
    // Update upload modal with new category
    updateUploadCategories();
    
    // Close modal
    bootstrap.Modal.getInstance(document.getElementById('addCategoryModal')).hide();
    
    addActivity('system', `New category added: ${name}`, 'success');
}

function renderCategoryList() {
    const categoryList = document.getElementById('categoryList');
    
    // Keep the "All Documents" category
    let html = `
        <div class="category-item ${currentCategory === 'all' ? 'active' : ''}" onclick="filterByCategory('all', event)">
            <div class="d-flex align-items-center">
                <div class="category-icon">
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
    
    // Render default categories
    defaultCategories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat.name).length;
        html += `
            <div class="category-item ${currentCategory === cat.name ? 'active' : ''}" onclick="filterByCategory('${cat.name}', event)">
                <div class="d-flex align-items-center">
                    <div class="category-icon">
                        <i class="${cat.icon}"></i>
                    </div>
                    <span>${cat.name}</span>
                </div>
                <span class="badge bg-secondary" id="count${cat.name}">${count}</span>
            </div>
        `;
    });
    
    // Render custom categories
    customCategories.forEach(cat => {
        const count = documents.filter(doc => doc.category === cat.name).length;
        html += `
            <div class="category-item ${currentCategory === cat.name ? 'active' : ''}" onclick="filterByCategory('${cat.name}', event)">
                <div class="d-flex align-items-center">
                    <div class="category-icon">
                        <i class="${cat.icon}"></i>
                    </div>
                    <span>${cat.name}</span>
                </div>
                <span class="badge bg-secondary">${count}</span>
            </div>
        `;
    });
    
    categoryList.innerHTML = html;
    updateCategoryCounts();
}

function updateUploadCategories() {
    // Update the category cards in upload modal
    const categoryStep = document.getElementById('categoryStep');
    if (!categoryStep) return;
    
    let html = `
        <h6 class="mb-3">
            <span class="badge bg-primary me-2">Step 1</span>
            Select Document Category
        </h6>
        <div class="row g-3">
    `;
    
    // Default categories
    const defaultCategories = [
        { name: 'Technical', icon: 'bi-cpu', color: 'primary', desc: 'Programming, IT, Software' },
        { name: 'Business', icon: 'bi-briefcase', color: 'success', desc: 'Finance, Management, Marketing' },
        { name: 'Research', icon: 'bi-journal-text', color: 'warning', desc: 'Papers, Studies, Analysis' },
        { name: 'Education', icon: 'bi-mortarboard', color: 'info', desc: 'Courses, Tutorials, Guides' },
        { name: 'Other', icon: 'bi-folder', color: 'secondary', desc: 'Miscellaneous Documents' }
    ];
    
    defaultCategories.forEach(cat => {
        html += `
            <div class="col-md-4">
                <div class="category-card" onclick="selectUploadCategory('${cat.name}')">
                    <i class="${cat.icon} text-${cat.color}"></i>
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
                    <i class="${cat.icon} text-primary"></i>
                    <h6>${cat.name}</h6>
                    <small class="text-muted">${cat.description || 'Custom category'}</small>
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    categoryStep.innerHTML = html;
}

// Floating AI Chat Functions
function toggleAIChat() {
    isChatOpen = !isChatOpen;
    const chatBtn = document.querySelector('.ai-chat-btn');

    if (isChatOpen) {
        // Initialize our enhanced AI panel instead of floating window
        if (typeof initializeAIChat === 'function') {
            initializeAIChat();
        }
        chatBtn.style.display = 'none';
    } else {
        // Hide AI panel
        const aiPanel = document.getElementById('aiChatPanel');
        const mainContent = document.querySelector('.main-content');
        if (aiPanel) {
            aiPanel.classList.remove('active');
            if (mainContent) {
                mainContent.style.marginRight = '0';
            }
        }
        chatBtn.style.display = 'flex';
    }
}

function sendFloatingMessage() {
    const input = document.getElementById('floatingChatInput');
    const message = input.value.trim();
    if (!message) return;

    addFloatingChatMessage('user', message);
    input.value = '';

    // Send to AI
    sendToAI(message);
}

function addFloatingChatMessage(sender, message) {
    const chatBody = document.getElementById('chatBody');
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${sender}`;
    messageDiv.innerHTML = `
        <div class="message-bubble">
            ${message}
        </div>
    `;
    chatBody.appendChild(messageDiv);
    chatBody.scrollTop = chatBody.scrollHeight;
}

async function sendToAI(message) {
    const startTime = Date.now();
    
    try {
        const endpoint = selectedDocument ? '/chat/document' : '/chat/reference';
        const payload = {
            query: message,
            ...(selectedDocument && { document_id: selectedDocument.id })
        };

        const response = await fetch(`${API_URL}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });

        const result = await response.json();
        const responseTime = Date.now() - startTime;
        
        addFloatingChatMessage('ai', result.response || 'Sorry, I could not process your request.');
        
        // Update stats
        queryCount++;
        responseTimes.push(responseTime);
        updateInsights();
        
        addActivity('chat', `Query: ${message.substring(0, 30)}...`, 'info');
        
    } catch (error) {
        console.error('Error sending message:', error);
        addFloatingChatMessage('ai', 'Sorry, there was an error processing your request.');
    }
}

// Content Tab Switching
function switchContentTab(tabName) {
    // Remove active class from all tabs and content
    document.querySelectorAll('.content-tabs .tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelectorAll('.content-area .tab-content').forEach(content => {
        content.classList.remove('active');
    });

    // Add active class to selected tab and content
    document.querySelector(`[onclick="switchContentTab('${tabName}')"]`).classList.add('active');
    
    if (tabName === 'documents') {
        document.getElementById('documentsContentTab').classList.add('active');
    } else if (tabName === 'insights') {
        document.getElementById('insightsContentTab').classList.add('active');
        updateInsightsTab();
    }
}

function updateInsightsTab() {
    // Update insight stats
    document.getElementById('insightTotalDocs').textContent = documents.length;
    
    const categories = [...new Set(documents.map(doc => doc.category))].length;
    document.getElementById('insightCategories').textContent = categories;
    
    const today = new Date().toDateString();
    const recentUploads = documents.filter(doc => 
        new Date(doc.uploadDate || doc.created_at).toDateString() === today
    ).length;
    document.getElementById('insightRecent').textContent = recentUploads;
    
    document.getElementById('insightInteractions').textContent = queryCount;
    
    // Update charts
    updateInsightCharts();
}

function updateInsightCharts() {
    // Update category distribution chart
    const categoryData = {};
    documents.forEach(doc => {
        categoryData[doc.category] = (categoryData[doc.category] || 0) + 1;
    });

    const categoryChartCanvas = document.getElementById('categoryChart');
    if (categoryChartCanvas && categoryChartCanvas.getContext) {
        const ctx = categoryChartCanvas.getContext('2d');
        // Destroy existing chart if it exists - check both possible variables
        if (window.insightCategoryChart) {
            window.insightCategoryChart.destroy();
        }
        if (categoryChart) {
            categoryChart.destroy();
        }

        // Create new chart and store in consistent variable
        categoryChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: Object.keys(categoryData),
                datasets: [{
                    data: Object.values(categoryData),
                    backgroundColor: [
                        '#5E3AEE', '#7C5CFF', '#00BFA6', '#00C853', 
                        '#FFB300', '#FF5252', '#36A2EB', '#FF6384'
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
}

// Export functions for global access
window.selectUploadCategory = selectUploadCategory;
window.resetUploadModal = resetUploadModal;
window.showUploadModal = showUploadModal;
window.filterByCategory = filterByCategory;
window.searchDocuments = searchDocuments;
window.selectDocument = selectDocument;
window.viewDocument = viewDocument;
window.analyzeDocument = analyzeDocument;
window.deleteDocument = deleteDocument;
window.sendMessage = sendMessage;
window.switchTab = switchTab;
window.refreshData = refreshData;
window.showAddCategoryModal = showAddCategoryModal;
window.selectCategoryIcon = selectCategoryIcon;
window.addNewCategory = addNewCategory;
window.toggleAIChat = toggleAIChat;
window.sendFloatingMessage = sendFloatingMessage;
window.switchContentTab = switchContentTab;