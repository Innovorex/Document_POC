// PDF Viewer Module

let pdfDoc = null;
let pageNum = 1;
let pageRendering = false;
let pageNumPending = null;
let scale = 1.0;

document.addEventListener('DOMContentLoaded', () => {
    initializeViewerHandlers();
});

function initializeViewerHandlers() {
    // Navigation buttons
    document.getElementById('prevPage')?.addEventListener('click', onPrevPage);
    document.getElementById('nextPage')?.addEventListener('click', onNextPage);
    
    // Zoom buttons
    document.getElementById('zoomIn')?.addEventListener('click', () => changeZoom(0.2));
    document.getElementById('zoomOut')?.addEventListener('click', () => changeZoom(-0.2));
}

async function loadPDFViewer(url) {
    try {
        // Set worker src for PDF.js
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        
        // Load PDF
        const loadingTask = pdfjsLib.getDocument(url);
        pdfDoc = await loadingTask.promise;
        
        // Update page count
        document.getElementById('totalPages').textContent = pdfDoc.numPages;
        
        // Initial page render
        pageNum = 1;
        await renderPage(pageNum);
        
    } catch (error) {
        console.error('Error loading PDF:', error);
        showNotification('Failed to load PDF', 'error');
    }
}

async function renderPage(num) {
    if (pageRendering) {
        pageNumPending = num;
        return;
    }
    
    pageRendering = true;
    
    try {
        // Get page
        const page = await pdfDoc.getPage(num);
        
        const canvas = document.getElementById('pdfCanvas');
        const ctx = canvas.getContext('2d');
        
        // Calculate scale
        const viewport = page.getViewport({ scale: scale });
        
        // Set canvas dimensions
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        // Render PDF page
        const renderContext = {
            canvasContext: ctx,
            viewport: viewport
        };
        
        await page.render(renderContext).promise;
        
        // Update page number
        document.getElementById('currentPage').textContent = num;
        
        pageRendering = false;
        
        // If there's a pending page, render it
        if (pageNumPending !== null) {
            await renderPage(pageNumPending);
            pageNumPending = null;
        }
        
    } catch (error) {
        console.error('Error rendering page:', error);
        pageRendering = false;
    }
}

function onPrevPage() {
    if (pageNum <= 1) return;
    pageNum--;
    renderPage(pageNum);
}

function onNextPage() {
    if (!pdfDoc || pageNum >= pdfDoc.numPages) return;
    pageNum++;
    renderPage(pageNum);
}

function changeZoom(delta) {
    const newScale = Math.max(0.5, Math.min(3.0, scale + delta));
    
    if (newScale !== scale) {
        scale = newScale;
        document.getElementById('zoomLevel').textContent = `${Math.round(scale * 100)}%`;
        
        if (pdfDoc) {
            renderPage(pageNum);
        }
    }
}

// Keyboard navigation
document.addEventListener('keydown', (e) => {
    if (document.querySelector('#viewerTab.active')) {
        switch(e.key) {
            case 'ArrowLeft':
                onPrevPage();
                break;
            case 'ArrowRight':
                onNextPage();
                break;
            case '+':
            case '=':
                changeZoom(0.1);
                break;
            case '-':
            case '_':
                changeZoom(-0.1);
                break;
        }
    }
});

// Export functions
window.loadPDFViewer = loadPDFViewer;