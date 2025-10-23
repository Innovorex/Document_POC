class DocumentLibraryApp {
    constructor() {
        this.currentTab = 'documents';
        this.selectedCategory = null;
        this.selectedDocument = null;
        this.documents = [];
        this.categories = [];
        this.isAIChatOpen = false;
        this.init();
    }

    async init() {
        await this.loadCategories();
        await this.loadDocuments();
        this.setupEventListeners();
        this.renderCategories();
        this.renderDocuments();
        this.showDocumentsTab();
    }

    setupEventListeners() {
        document.getElementById('categoryForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.addCategory();
        });

        document.getElementById('uploadForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.uploadDocument();
        });

        document.getElementById('aiChatForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.sendAIMessage();
        });

        document.getElementById('closeChatBtn').addEventListener('click', () => {
            this.toggleAIChat();
        });

        document.getElementById('chatInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendAIMessage();
            }
        });
    }

    async loadCategories() {
        try {
            const response = await fetch('http://localhost:7702/categories');
            this.categories = await response.json();
        } catch (error) {
            console.error('Error loading categories:', error);
            this.categories = [];
        }
    }

    async loadDocuments() {
        try {
            const response = await fetch('http://localhost:7702/documents');
            this.documents = await response.json();
        } catch (error) {
            console.error('Error loading documents:', error);
            this.documents = [];
        }
    }

    renderCategories() {
        const categoriesList = document.getElementById('categoriesList');
        categoriesList.innerHTML = '';

        if (this.categories.length === 0) {
            categoriesList.innerHTML = '<p class="text-muted small">No categories yet</p>';
            return;
        }

        this.categories.forEach(category => {
            const categoryItem = document.createElement('div');
            categoryItem.className = `category-item ${this.selectedCategory === category.name ? 'active' : ''}`;
            categoryItem.innerHTML = `
                <i class="bi bi-folder"></i>
                <span>${category.name}</span>
                <small class="text-muted">${category.count || 0}</small>
            `;
            categoryItem.addEventListener('click', () => this.selectCategory(category.name));
            categoriesList.appendChild(categoryItem);
        });
    }

    selectCategory(categoryName) {
        this.selectedCategory = this.selectedCategory === categoryName ? null : categoryName;
        this.renderCategories();
        this.renderDocuments();
    }

    renderDocuments() {
        const documentsGrid = document.getElementById('documentsGrid');
        documentsGrid.innerHTML = '';

        let filteredDocs = this.documents;
        if (this.selectedCategory) {
            filteredDocs = this.documents.filter(doc => doc.category === this.selectedCategory);
        }

        if (filteredDocs.length === 0) {
            documentsGrid.innerHTML = '<p class="text-muted">No documents found</p>';
            return;
        }

        filteredDocs.forEach(doc => {
            const docCard = document.createElement('div');
            docCard.className = 'document-card';
            docCard.innerHTML = `
                <div class="document-preview">
                    <i class="bi bi-file-earmark-pdf"></i>
                </div>
                <div class="document-info">
                    <h6>${doc.filename}</h6>
                    <small class="text-muted">${doc.category}</small>
                    <p class="document-summary">${doc.summary || 'No summary available'}</p>
                </div>
                <div class="document-actions">
                    <button class="btn btn-sm btn-outline-primary" onclick="app.viewDocument('${doc.id}')">
                        <i class="bi bi-eye"></i> View
                    </button>
                    <button class="btn btn-sm btn-outline-info" onclick="app.selectDocumentForChat('${doc.id}')">
                        <i class="bi bi-chat"></i> Chat
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="app.deleteDocument('${doc.id}')">
                        <i class="bi bi-trash"></i> Delete
                    </button>
                </div>
            `;
            documentsGrid.appendChild(docCard);
        });
    }

    async addCategory() {
        const categoryName = document.getElementById('categoryName').value.trim();
        if (!categoryName) return;

        try {
            const response = await fetch('http://localhost:7702/categories', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ name: categoryName })
            });

            if (response.ok) {
                document.getElementById('categoryName').value = '';
                await this.loadCategories();
                this.renderCategories();
                this.updateUploadCategorySelect();
            }
        } catch (error) {
            console.error('Error adding category:', error);
        }
    }

    updateUploadCategorySelect() {
        const categorySelect = document.getElementById('uploadCategory');
        categorySelect.innerHTML = '<option value="">Select Category</option>';
        
        this.categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category.name;
            option.textContent = category.name;
            categorySelect.appendChild(option);
        });
    }

    async uploadDocument() {
        const fileInput = document.getElementById('documentFile');
        const categorySelect = document.getElementById('uploadCategory');
        
        if (!fileInput.files[0] || !categorySelect.value) {
            alert('Please select both a file and category');
            return;
        }

        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        formData.append('category', categorySelect.value);

        try {
            const response = await fetch('http://localhost:7702/upload', {
                method: 'POST',
                body: formData
            });

            if (response.ok) {
                fileInput.value = '';
                categorySelect.value = '';
                await this.loadDocuments();
                await this.loadCategories();
                this.renderDocuments();
                this.renderCategories();
            }
        } catch (error) {
            console.error('Error uploading document:', error);
        }
    }

    switchTab(tabName) {
        this.currentTab = tabName;
        
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelector(`[onclick="switchTab('${tabName}')"]`).classList.add('active');

        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));

        if (tabName === 'documents') {
            this.showDocumentsTab();
        } else if (tabName === 'insights') {
            this.showInsightsTab();
        }
    }

    showDocumentsTab() {
        document.getElementById('documentsTab').classList.add('active');
        this.updateUploadCategorySelect();
    }

    showInsightsTab() {
        document.getElementById('insightsTab').classList.add('active');
        this.loadInsights();
    }

    async loadInsights() {
        try {
            const response = await fetch('http://localhost:7702/insights');
            const insights = await response.json();
            this.renderInsights(insights);
        } catch (error) {
            console.error('Error loading insights:', error);
            this.renderInsights({});
        }
    }

    renderInsights(insights) {
        const insightsContent = document.getElementById('insightsContent');
        insightsContent.innerHTML = `
            <div class="row">
                <div class="col-md-3">
                    <div class="insight-card">
                        <div class="insight-icon">
                            <i class="bi bi-files"></i>
                        </div>
                        <div class="insight-info">
                            <h4>${insights.total_documents || this.documents.length}</h4>
                            <p>Total Documents</p>
                        </div>
                    </div>
                </div>
                <div class="col-md-3">
                    <div class="insight-card">
                        <div class="insight-icon">
                            <i class="bi bi-folder"></i>
                        </div>
                        <div class="insight-info">
                            <h4>${insights.total_categories || this.categories.length}</h4>
                            <p>Categories</p>
                        </div>
                    </div>
                </div>
                <div class="col-md-3">
                    <div class="insight-card">
                        <div class="insight-icon">
                            <i class="bi bi-clock"></i>
                        </div>
                        <div class="insight-info">
                            <h4>${insights.recent_uploads || 0}</h4>
                            <p>Recent Uploads</p>
                        </div>
                    </div>
                </div>
                <div class="col-md-3">
                    <div class="insight-card">
                        <div class="insight-icon">
                            <i class="bi bi-chat"></i>
                        </div>
                        <div class="insight-info">
                            <h4>${insights.ai_interactions || 0}</h4>
                            <p>AI Interactions</p>
                        </div>
                    </div>
                </div>
            </div>
            <div class="row mt-4">
                <div class="col-md-6">
                    <div class="chart-container">
                        <h5>Documents by Category</h5>
                        <div id="categoryChart" class="chart-placeholder">
                            <p class="text-muted">Chart visualization will be implemented</p>
                        </div>
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="chart-container">
                        <h5>Upload Activity</h5>
                        <div id="activityChart" class="chart-placeholder">
                            <p class="text-muted">Activity timeline will be implemented</p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    toggleAIChat() {
        this.isAIChatOpen = !this.isAIChatOpen;
        const chatWindow = document.getElementById('aiChatWindow');
        const chatBtn = document.querySelector('.ai-chat-btn');
        
        if (this.isAIChatOpen) {
            chatWindow.classList.add('open');
            chatBtn.style.display = 'none';
        } else {
            chatWindow.classList.remove('open');
            chatBtn.style.display = 'flex';
        }
    }

    selectDocumentForChat(docId) {
        this.selectedDocument = docId;
        this.toggleAIChat();
        this.updateChatHeader();
    }

    updateChatHeader() {
        const chatHeader = document.querySelector('.chat-header h6');
        if (this.selectedDocument) {
            const doc = this.documents.find(d => d.id === this.selectedDocument);
            chatHeader.textContent = `Chat with: ${doc ? doc.filename : 'Document'}`;
        } else {
            chatHeader.textContent = 'AI Assistant - Reference Mode';
        }
    }

    async sendAIMessage() {
        const input = document.getElementById('chatInput');
        const message = input.value.trim();
        if (!message) return;

        this.addMessageToChat('user', message);
        input.value = '';

        try {
            const endpoint = this.selectedDocument ? '/chat/document' : '/chat/reference';
            const payload = {
                query: message,
                ...(this.selectedDocument && { document_id: this.selectedDocument })
            };

            const response = await fetch(`http://localhost:7702${endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            this.addMessageToChat('assistant', result.response || 'Sorry, I could not process your request.');
        } catch (error) {
            console.error('Error sending message:', error);
            this.addMessageToChat('assistant', 'Sorry, there was an error processing your request.');
        }
    }

    addMessageToChat(sender, message) {
        const chatMessages = document.getElementById('chatMessages');
        const messageDiv = document.createElement('div');
        messageDiv.className = `chat-message ${sender}`;
        messageDiv.innerHTML = `
            <div class="message-content">
                ${message}
            </div>
            <div class="message-time">
                ${new Date().toLocaleTimeString()}
            </div>
        `;
        chatMessages.appendChild(messageDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    async viewDocument(docId) {
        try {
            const response = await fetch(`http://localhost:7702/documents/${docId}/view`);
            const result = await response.json();
            
            window.open(result.url, '_blank');
        } catch (error) {
            console.error('Error viewing document:', error);
        }
    }

    async deleteDocument(docId) {
        if (!confirm('Are you sure you want to delete this document?')) return;

        try {
            const response = await fetch(`http://localhost:7702/documents/${docId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                await this.loadDocuments();
                await this.loadCategories();
                this.renderDocuments();
                this.renderCategories();
            }
        } catch (error) {
            console.error('Error deleting document:', error);
        }
    }
}

function switchTab(tabName) {
    window.app.switchTab(tabName);
}

function toggleAIChat() {
    window.app.toggleAIChat();
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new DocumentLibraryApp();
});