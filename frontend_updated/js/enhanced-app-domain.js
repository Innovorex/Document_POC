// Enhanced Document Library with Real-time Insights
// Updated to use custom domains
const API_URL = 'https://backendscan.innovorex.co.in';
const WS_URL = 'wss://backendscan.innovorex.co.in/ws';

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
    ws = new WebSocket(WS_URL);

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

// Note: Include all other functions from the original enhanced-app.js file here
// This is just showing the updated API_URL and WS_URL configuration