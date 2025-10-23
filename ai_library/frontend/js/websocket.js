// WebSocket Handler Module

let reconnectAttempts = 0;
const maxReconnectAttempts = 5;
const reconnectDelay = 3000;

function initializeWebSocket() {
    if (window.AppState && !window.AppState.websocket) {
        connectWebSocket();
    }
}

function connectWebSocket() {
    const ws = new WebSocket(window.WS_URL || 'ws://localhost:7702/ws');
    
    ws.onopen = () => {
        console.log('✅ WebSocket connected');
        reconnectAttempts = 0;
        
        // Send ping every 30 seconds to keep connection alive
        setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 30000);
    };
    
    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            handleWebSocketMessage(data);
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    };
    
    ws.onclose = () => {
        console.log('❌ WebSocket disconnected');
        attemptReconnect();
    };
    
    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };
    
    if (window.AppState) {
        window.AppState.websocket = ws;
    }
    
    return ws;
}

function attemptReconnect() {
    if (reconnectAttempts < maxReconnectAttempts) {
        reconnectAttempts++;
        console.log(`Attempting to reconnect... (${reconnectAttempts}/${maxReconnectAttempts})`);
        
        setTimeout(() => {
            connectWebSocket();
        }, reconnectDelay);
    } else {
        console.error('Max reconnection attempts reached');
        showNotification('Connection to server lost. Please refresh the page.', 'error');
    }
}

function sendWebSocketMessage(message) {
    if (window.AppState?.websocket?.readyState === WebSocket.OPEN) {
        window.AppState.websocket.send(JSON.stringify(message));
    } else {
        console.warn('WebSocket not connected');
    }
}

function subscribeToDocument(docId) {
    sendWebSocketMessage({
        type: 'subscribe',
        doc_id: docId
    });
}

function unsubscribeFromDocument(docId) {
    sendWebSocketMessage({
        type: 'unsubscribe',
        doc_id: docId
    });
}

// Export functions
window.sendWebSocketMessage = sendWebSocketMessage;
window.subscribeToDocument = subscribeToDocument;
window.unsubscribeFromDocument = unsubscribeFromDocument;