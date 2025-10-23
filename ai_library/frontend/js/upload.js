// Upload Handler Module

document.addEventListener('DOMContentLoaded', () => {
    initializeUploadHandlers();
});

function initializeUploadHandlers() {
    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('fileInput');
    const browseBtn = document.getElementById('browseBtn');
    
    // Browse button
    browseBtn?.addEventListener('click', () => {
        fileInput.click();
    });
    
    // File input change
    fileInput?.addEventListener('change', (e) => {
        handleFiles(e.target.files);
    });
    
    // Drag and drop
    if (uploadZone) {
        uploadZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadZone.classList.add('drag-over');
        });
        
        uploadZone.addEventListener('dragleave', () => {
            uploadZone.classList.remove('drag-over');
        });
        
        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('drag-over');
            
            const files = e.dataTransfer.files;
            handleFiles(files);
        });
    }
}

async function handleFiles(files) {
    const pdfFiles = Array.from(files).filter(file => file.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        showNotification('Please select PDF files only', 'warning');
        return;
    }
    
    // Show processing queue
    document.getElementById('processingQueue')?.classList.remove('d-none');
    
    // Upload files in parallel (max 10)
    const batchSize = 10;
    for (let i = 0; i < pdfFiles.length; i += batchSize) {
        const batch = pdfFiles.slice(i, i + batchSize);
        await Promise.all(batch.map(file => uploadFile(file)));
    }
}

async function uploadFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    try {
        const response = await fetch(`${API_BASE_URL}/api/upload`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            const document = await response.json();
            showNotification(`📄 ${file.name} uploaded successfully`, 'success');
            return document;
        } else {
            const error = await response.text();
            showNotification(`Failed to upload ${file.name}: ${error}`, 'error');
        }
    } catch (error) {
        console.error('Upload error:', error);
        showNotification(`Failed to upload ${file.name}`, 'error');
    }
}

// Export functions
window.handleFiles = handleFiles;
window.uploadFile = uploadFile;