// Enhanced AI Chat System with Document Context and References
// Senior AI Expert Implementation

let selectedDocumentsForAI = new Set();
let aiChatMode = 'all'; // 'all', 'selected', 'specific'
let aiChatHistory = [];
let currentReferences = [];

// Initialize AI Chat Panel
function initializeAIChat() {
    // Create AI panel structure if it doesn't exist
    createAIPanelStructure();

    // Set initial width to 35%
    setAIPanelWidth(35);

    // Load chat history from localStorage
    loadChatHistory();

    // Initialize event listeners
    setupAIEventListeners();
}

// Create AI Panel Structure
function createAIPanelStructure() {
    const existingPanel = document.getElementById('aiChatPanel');
    if (existingPanel) return;

    const aiPanelHTML = `
        <div id="aiChatPanel" class="ai-chat-panel">
            <div class="ai-panel-header">
                <div class="d-flex justify-content-between align-items-center">
                    <h5 class="mb-0">
                        <i class="bi bi-robot"></i> Innovorex AI
                        <span id="aiModeIndicator" class="badge bg-primary ms-2">All Documents</span>
                    </h5>
                    <div class="ai-panel-controls">
                        <button class="btn btn-sm btn-outline-secondary" onclick="toggleAIMode()">
                            <i class="bi bi-collection"></i> Mode
                        </button>
                        <button class="btn btn-sm btn-outline-secondary" onclick="clearAIChat()">
                            <i class="bi bi-x-circle"></i> Clear
                        </button>
                        <button class="btn btn-sm btn-outline-secondary minimize-btn" onclick="minimizeAIPanel()">
                            <i class="bi bi-dash-lg"></i>
                        </button>
                    </div>
                </div>
                <div id="selectedDocsInfo" class="selected-docs-info mt-2" style="display: none;">
                    <small class="text-muted">Selected Documents:</small>
                    <div id="selectedDocsList" class="selected-docs-list"></div>
                </div>
            </div>

            <div class="ai-chat-messages" id="aiChatMessages">
                <div class="ai-welcome-message">
                    <i class="bi bi-chat-dots text-primary" style="font-size: 3rem;"></i>
                    <h6 class="mt-3">Innovorex AI Ready</h6>
                    <p class="text-muted small">
                        Ask questions about your documents. I can:
                        <ul class="text-start small text-muted">
                            <li>Search across all documents</li>
                            <li>Provide answers with exact page references</li>
                            <li>Focus on specific selected documents</li>
                            <li>Summarize document contents</li>
                        </ul>
                    </p>
                </div>
            </div>

            <div class="ai-references" id="aiReferences" style="display: none;">
                <div class="references-header">
                    <small class="text-muted">📚 References</small>
                    <button class="btn btn-sm btn-link" onclick="toggleReferences()">
                        <i class="bi bi-chevron-down"></i>
                    </button>
                </div>
                <div id="referencesList" class="references-list"></div>
            </div>

            <div class="ai-chat-input">
                <div class="input-group">
                    <input type="text"
                           id="aiChatInput"
                           class="form-control"
                           placeholder="Ask about your documents..."
                           onkeypress="handleAIChatKeypress(event)">
                    <button class="btn btn-primary" onclick="sendAIQuery()">
                        <i class="bi bi-send"></i>
                    </button>
                </div>
                <div class="ai-suggestions mt-2">
                    <small class="text-muted">Suggestions:</small>
                    <div class="suggestion-chips">
                        <span class="chip" onclick="sendSuggestedQuery('Summarize the main topics')">
                            Summarize topics
                        </span>
                        <span class="chip" onclick="sendSuggestedQuery('What are the key findings?')">
                            Key findings
                        </span>
                        <span class="chip" onclick="sendSuggestedQuery('Compare documents')">
                            Compare
                        </span>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Add to body
    document.body.insertAdjacentHTML('beforeend', aiPanelHTML);
}

// Set AI Panel Width
function setAIPanelWidth(percentage) {
    const panel = document.getElementById('aiChatPanel');
    const mainContent = document.querySelector('.main-content');

    if (panel) {
        panel.style.width = `${percentage}%`;
        panel.classList.add('active');

        // Adjust main content width
        if (mainContent) {
            mainContent.style.marginRight = `${percentage}%`;
        }
    }
}

// Toggle AI Mode (All Documents / Selected Only)
function toggleAIMode() {
    if (aiChatMode === 'all') {
        aiChatMode = 'selected';
        document.getElementById('aiModeIndicator').textContent = 'Selected Documents';
        document.getElementById('aiModeIndicator').className = 'badge bg-warning ms-2';
        showDocumentSelector();
    } else {
        aiChatMode = 'all';
        document.getElementById('aiModeIndicator').textContent = 'All Documents';
        document.getElementById('aiModeIndicator').className = 'badge bg-primary ms-2';
        hideDocumentSelector();
    }
}

// Show Document Selector in Document Cards
function showDocumentSelector() {
    const documentCards = document.querySelectorAll('.document-card');
    documentCards.forEach(card => {
        // Add select button if not exists
        if (!card.querySelector('.ai-select-btn')) {
            const selectBtn = document.createElement('button');
            selectBtn.className = 'ai-select-btn btn btn-sm btn-outline-primary';
            selectBtn.innerHTML = '<i class="bi bi-check-circle"></i> Select for AI';
            selectBtn.onclick = (e) => {
                e.stopPropagation();
                const docId = card.getAttribute('data-doc-id');
                toggleDocumentSelection(docId, card);
            };
            card.appendChild(selectBtn);
        }
        card.querySelector('.ai-select-btn').style.display = 'block';
    });

    document.getElementById('selectedDocsInfo').style.display = 'block';
}

// Hide Document Selector
function hideDocumentSelector() {
    const selectButtons = document.querySelectorAll('.ai-select-btn');
    selectButtons.forEach(btn => btn.style.display = 'none');
    document.getElementById('selectedDocsInfo').style.display = 'none';
}

// Toggle Document Selection
function toggleDocumentSelection(docId, cardElement) {
    if (selectedDocumentsForAI.has(docId)) {
        selectedDocumentsForAI.delete(docId);
        cardElement.classList.remove('ai-selected');
        cardElement.querySelector('.ai-select-btn').innerHTML = '<i class="bi bi-check-circle"></i> Select for AI';
    } else {
        selectedDocumentsForAI.add(docId);
        cardElement.classList.add('ai-selected');
        cardElement.querySelector('.ai-select-btn').innerHTML = '<i class="bi bi-check-circle-fill"></i> Selected';
    }

    updateSelectedDocsList();
}

// Update Selected Documents List
function updateSelectedDocsList() {
    const listElement = document.getElementById('selectedDocsList');
    if (!listElement) return;

    if (selectedDocumentsForAI.size === 0) {
        listElement.innerHTML = '<small class="text-muted">No documents selected</small>';
    } else {
        const docNames = Array.from(selectedDocumentsForAI).map(docId => {
            const doc = documents.find(d => d.id === docId);
            return doc ? `<span class="badge bg-secondary me-1">${doc.name}</span>` : '';
        }).join('');
        listElement.innerHTML = docNames;
    }
}

// Send AI Query
async function sendAIQuery() {
    const input = document.getElementById('aiChatInput');
    const query = input.value.trim();

    if (!query) return;

    // Add user message to chat
    addAIChatMessage('user', query);

    // Clear input
    input.value = '';

    // Show typing indicator
    showAITyping();

    try {
        // Prepare request data
        const requestData = {
            query: query,
            mode: aiChatMode,
            selected_documents: aiChatMode === 'selected' ? Array.from(selectedDocumentsForAI) : null
        };

        // Send to backend
        const response = await fetch(`${API_URL}/api/ai/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });

        if (response.ok) {
            const data = await response.json();

            // Hide typing indicator
            hideAITyping();

            // Add AI response with references
            addAIChatMessage('ai', data.response, data.references);

            // Store references
            currentReferences = data.references || [];

            // Show references panel if we have references
            if (currentReferences.length > 0) {
                showReferences(currentReferences);
            }

            // Save to history
            saveAIChatHistory();

        } else {
            hideAITyping();
            addAIChatMessage('ai', 'Sorry, I encountered an error processing your query. Please try again.');
        }
    } catch (error) {
        console.error('AI Query Error:', error);
        hideAITyping();
        addAIChatMessage('ai', 'Connection error. Please check your internet connection and try again.');
    }
}

// Add AI Chat Message
function addAIChatMessage(sender, message, references = []) {
    const messagesContainer = document.getElementById('aiChatMessages');

    // Remove welcome message if exists
    const welcomeMsg = messagesContainer.querySelector('.ai-welcome-message');
    if (welcomeMsg) welcomeMsg.remove();

    const messageDiv = document.createElement('div');
    messageDiv.className = `ai-message ${sender}-message`;

    const avatar = sender === 'user'
        ? '<i class="bi bi-person-circle"></i>'
        : '<i class="bi bi-robot"></i>';

    const referencesHTML = references.length > 0
        ? `<div class="message-references">
            ${references.map((ref, idx) => `
                <span class="reference-chip" onclick="openDocumentAtPage('${ref.document_id}', ${ref.page})">
                    📄 ${ref.document_name} (p.${ref.page})
                </span>
            `).join('')}
           </div>`
        : '';

    messageDiv.innerHTML = `
        <div class="message-avatar">${avatar}</div>
        <div class="message-content">
            <div class="message-text">${formatAIMessage(message)}</div>
            ${referencesHTML}
            <div class="message-time">${new Date().toLocaleTimeString()}</div>
        </div>
    `;

    messagesContainer.appendChild(messageDiv);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;

    // Add to history
    aiChatHistory.push({ sender, message, references, timestamp: new Date().toISOString() });
}

// Format AI Message (handle markdown, citations, etc.)
function formatAIMessage(message) {
    // Convert markdown bold
    message = message.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

    // Convert markdown italic
    message = message.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // Convert citations [Document, Page X] to clickable links
    message = message.replace(/\[([^,]+),\s*Page\s*(\d+)\]/g,
        '<span class="citation" onclick="highlightReference(\'$1\', $2)">[$1, Page $2]</span>');

    // Convert line breaks
    message = message.replace(/\n/g, '<br>');

    return message;
}

// Show AI Typing Indicator
function showAITyping() {
    const messagesContainer = document.getElementById('aiChatMessages');
    const typingDiv = document.createElement('div');
    typingDiv.className = 'ai-message ai-typing';
    typingDiv.id = 'aiTypingIndicator';
    typingDiv.innerHTML = `
        <div class="message-avatar"><i class="bi bi-robot"></i></div>
        <div class="message-content">
            <div class="typing-dots">
                <span></span><span></span><span></span>
            </div>
        </div>
    `;
    messagesContainer.appendChild(typingDiv);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Hide AI Typing Indicator
function hideAITyping() {
    const typingIndicator = document.getElementById('aiTypingIndicator');
    if (typingIndicator) typingIndicator.remove();
}

// Show References Panel
function showReferences(references) {
    const referencesPanel = document.getElementById('aiReferences');
    const referencesList = document.getElementById('referencesList');

    if (!references || references.length === 0) {
        referencesPanel.style.display = 'none';
        return;
    }

    referencesPanel.style.display = 'block';
    referencesList.innerHTML = references.map((ref, idx) => `
        <div class="reference-item" onclick="openDocumentAtPage('${ref.document_id}', ${ref.page})">
            <div class="reference-number">${idx + 1}</div>
            <div class="reference-content">
                <div class="reference-doc">${ref.document_name}</div>
                <div class="reference-page">Page ${ref.page}</div>
                <div class="reference-excerpt">"${ref.excerpt}"</div>
            </div>
        </div>
    `).join('');
}

// Open Document at Specific Page
function openDocumentAtPage(docId, pageNumber) {
    // Open document viewer with page number
    window.open(`${API_URL}/api/documents/${docId}/view#page=${pageNumber}`, '_blank');
}

// Clear AI Chat
function clearAIChat() {
    // Clear chat messages
    const messagesContainer = document.getElementById('aiChatMessages');
    if (messagesContainer) {
        messagesContainer.innerHTML = `
            <div class="ai-welcome-message">
                <i class="bi bi-chat-dots text-primary" style="font-size: 3rem;"></i>
                <h6 class="mt-3">Innovorex AI Ready</h6>
                <p class="text-muted small">
                    Ask questions about your documents. I can:
                    <ul class="text-start small text-muted">
                        <li>Search across all documents</li>
                        <li>Provide answers with exact page references</li>
                        <li>Focus on specific selected documents</li>
                        <li>Summarize document contents</li>
                    </ul>
                </p>
            </div>
        `;
    }

    // Clear chat history
    aiChatHistory = [];

    // Clear references
    currentReferences = [];

    // Hide references panel
    const referencesPanel = document.getElementById('aiReferences');
    if (referencesPanel) {
        referencesPanel.style.display = 'none';
    }

    // Clear localStorage
    localStorage.removeItem('aiChatHistory');

    // Also clear document selection if in selected mode
    clearAIDocumentSelection();
}

// Clear AI Document Selection (renamed for clarity)
function clearAIDocumentSelection() {
    selectedDocumentsForAI.clear();
    document.querySelectorAll('.ai-selected').forEach(card => {
        card.classList.remove('ai-selected');
        const btn = card.querySelector('.ai-select-btn');
        if (btn) {
            btn.innerHTML = '<i class="bi bi-check-circle"></i> Select for AI';
        }
    });
    updateSelectedDocsList();
}

// Minimize AI Panel
function minimizeAIPanel() {
    const panel = document.getElementById('aiChatPanel');
    const mainContent = document.querySelector('.main-content');
    const minimizeBtn = panel.querySelector('.minimize-btn i');

    if (panel.classList.contains('minimized')) {
        // Restore
        panel.classList.remove('minimized');
        setAIPanelWidth(35);
        if (minimizeBtn) {
            minimizeBtn.className = 'bi bi-dash-lg';
        }
        // Hide expand button
        const expandBtn = document.getElementById('aiExpandButton');
        if (expandBtn) {
            expandBtn.style.display = 'none';
        }
    } else {
        // Minimize
        panel.classList.add('minimized');
        if (mainContent) {
            mainContent.style.marginRight = '60px';
        }
        if (minimizeBtn) {
            minimizeBtn.className = 'bi bi-arrows-expand';
        }
        // Show expand button
        createExpandButton();
    }
}

// Create expand button for minimized panel
function createExpandButton() {
    // Remove existing expand button if any
    const existing = document.getElementById('aiExpandButton');
    if (existing) existing.remove();

    const expandButton = document.createElement('div');
    expandButton.id = 'aiExpandButton';
    expandButton.className = 'ai-expand-button';
    expandButton.innerHTML = '<i class="bi bi-chevron-left"></i>';
    expandButton.onclick = minimizeAIPanel;
    expandButton.title = 'Expand Innovorex AI';

    document.body.appendChild(expandButton);
}

// Handle AI Chat Keypress
function handleAIChatKeypress(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendAIQuery();
    }
}

// Send Suggested Query
function sendSuggestedQuery(query) {
    document.getElementById('aiChatInput').value = query;
    sendAIQuery();
}

// Save AI Chat History
function saveAIChatHistory() {
    localStorage.setItem('aiChatHistory', JSON.stringify(aiChatHistory.slice(-50))); // Keep last 50 messages
}

// Load Chat History
function loadChatHistory() {
    const saved = localStorage.getItem('aiChatHistory');
    if (saved) {
        try {
            aiChatHistory = JSON.parse(saved);
            // Restore last 10 messages
            aiChatHistory.slice(-10).forEach(msg => {
                addAIChatMessage(msg.sender, msg.message, msg.references || []);
            });
        } catch (e) {
            console.error('Error loading chat history:', e);
        }
    }
}

// Setup AI Event Listeners
function setupAIEventListeners() {
    // Listen for document updates
    document.addEventListener('documentsUpdated', () => {
        // Refresh document selectors if in selected mode
        if (aiChatMode === 'selected') {
            showDocumentSelector();
        }
    });

    // Add click listener to minimized panel for easy expansion
    document.addEventListener('click', (event) => {
        const panel = document.getElementById('aiChatPanel');
        if (panel && panel.classList.contains('minimized') && panel.contains(event.target)) {
            // Only expand if clicking on the panel itself, not buttons
            if (!event.target.closest('button')) {
                minimizeAIPanel();
            }
        }
    });
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAIChat);
} else {
    initializeAIChat();
}