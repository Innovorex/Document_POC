// AI Chat Interface Module

let chatHistory = [];
let currentContext = [];
let tokenCount = 0;

document.addEventListener('DOMContentLoaded', () => {
    initializeChatHandlers();
});

function initializeChatHandlers() {
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    
    // Send message on Enter
    chatInput?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    
    // Send button click
    sendBtn?.addEventListener('click', sendMessage);
    
    // Quick action buttons
    document.querySelectorAll('.btn-quick').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const action = e.currentTarget.dataset.action;
            handleQuickAction(action);
        });
    });
}

async function sendMessage() {
    const chatInput = document.getElementById('chatInput');
    const message = chatInput.value.trim();
    
    if (!message) return;
    
    // Clear input
    chatInput.value = '';
    
    // Add user message to chat
    addChatMessage(message, 'user');
    
    // Send to server
    try {
        const response = await fetch(`${API_BASE_URL}/api/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: message,
                mode: AppState.mode,
                max_results: 5
            })
        });
        
        if (response.ok) {
            const data = await response.json();
            displayAIResponse(data);
        } else {
            addChatMessage('Sorry, I encountered an error processing your request.', 'ai');
        }
    } catch (error) {
        console.error('Chat error:', error);
        addChatMessage('Failed to connect to the server. Please try again.', 'ai');
    }
}

function addChatMessage(message, sender) {
    const chatArea = document.getElementById('chatArea');
    
    // Remove welcome message if exists
    const welcome = chatArea.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${sender}`;
    
    if (sender === 'user') {
        messageDiv.innerHTML = `
            <div class="message-bubble">
                ${escapeHtml(message)}
            </div>
        `;
    } else {
        messageDiv.innerHTML = `
            <div class="message-bubble">
                <i class="fas fa-robot me-2"></i>
                <span>${message}</span>
            </div>
        `;
    }
    
    chatArea.appendChild(messageDiv);
    chatArea.scrollTop = chatArea.scrollHeight;
    
    // Add to history
    chatHistory.push({ sender, message, timestamp: new Date() });
}

function displayAIResponse(response) {
    const chatArea = document.getElementById('chatArea');
    
    const messageDiv = document.createElement('div');
    messageDiv.className = 'chat-message ai';
    
    let documentsHtml = '';
    if (response.relevant_documents && response.relevant_documents.length > 0) {
        documentsHtml = `
            <div class="mt-2">
                <small class="text-muted">📚 Based on these documents:</small>
                <div class="document-references mt-1">
                    ${response.relevant_documents.map(doc => `
                        <div class="reference-card p-2 mb-1 border rounded">
                            <small>
                                <strong>${doc.title}</strong>
                                <span class="badge bg-success ms-2">${Math.round(doc.score * 100)}% match</span>
                                <br>Pages: ${doc.pages.join(', ')}
                            </small>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }
    
    messageDiv.innerHTML = `
        <div class="message-bubble">
            <div class="d-flex align-items-start">
                <i class="fas fa-robot me-2 mt-1"></i>
                <div class="flex-grow-1">
                    <div>${response.answer}</div>
                    ${response.confidence ? `
                        <span class="confidence-badge">
                            ${Math.round(response.confidence * 100)}% confident
                        </span>
                    ` : ''}
                    ${documentsHtml}
                </div>
            </div>
        </div>
    `;
    
    chatArea.appendChild(messageDiv);
    chatArea.scrollTop = chatArea.scrollHeight;
    
    // Update token count
    if (response.tokens_used) {
        updateTokenCount(response.tokens_used);
    }
}

function handleQuickAction(action) {
    let query = '';
    
    switch(action) {
        case 'analyze':
            query = 'Analyze the latest uploaded document and provide key insights';
            break;
        case 'search':
            query = 'Find all technical documentation in the library';
            break;
        case 'summary':
            query = 'Provide a summary of all uploaded documents';
            break;
    }
    
    if (query) {
        document.getElementById('chatInput').value = query;
        sendMessage();
    }
}

function updateTokenCount(tokens) {
    tokenCount += tokens;
    const maxTokens = 12000;
    const percentage = (tokenCount / maxTokens) * 100;
    
    document.getElementById('tokenCount').textContent = tokenCount;
    document.getElementById('contextUsage').style.width = `${percentage}%`;
    
    if (percentage > 80) {
        document.getElementById('contextBar').classList.add('text-warning');
    }
}

function clearContext() {
    currentContext = [];
    tokenCount = 0;
    updateTokenCount(0);
    showNotification('Context cleared', 'info');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Export functions
window.sendMessage = sendMessage;
window.clearContext = clearContext;