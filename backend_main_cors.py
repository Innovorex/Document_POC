"""
AI Document Library - Main FastAPI Server
Ultra-fast visual processing without OCR
"""

import os
import sys
from pathlib import Path
sys.path.append(str(Path(__file__).parent.parent))

import asyncio
import json
import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, UploadFile, HTTPException, WebSocket, WebSocketDisconnect, BackgroundTasks, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import uvicorn
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Import services
from backend.services.visual_processor import VisualProcessor
from backend.services.ai_service import AIService
from backend.services.websocket_manager import WebSocketManager
from backend.models.schemas import (
    DocumentResponse,
    QueryRequest,
    QueryResponse,
    CategoryConfirmation,
    ProcessingStatus,
    SystemStatus
)

# Import chat endpoints
from backend.api import chat_endpoints

# Initialize services
visual_processor = VisualProcessor()
ai_service = AIService()
ws_manager = WebSocketManager()

# Lifespan context manager
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("🚀 Starting AI Document Library Server...")
    await visual_processor.initialize()
    await ai_service.initialize()
    print("✅ Server initialized successfully!")
    yield
    # Shutdown
    print("🔒 Shutting down server...")
    await visual_processor.cleanup()
    await ai_service.cleanup()

# Create FastAPI app
app = FastAPI(
    title="AI Document Library",
    description="Ultra-fast document processing with visual AI",
    version="2.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:7001", "http://127.0.0.1:7001", "http://104.251.217.92:7001", "https://scan.innovorex.co.in"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static directories
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")
app.mount("/cache", StaticFiles(directory="cache"), name="cache")

# Include routers
app.include_router(chat_endpoints.router)

# Global state
processing_queue = asyncio.Queue()
document_store = {}

# -----------------------------
# REST API Endpoints
# -----------------------------

@app.get("/")
async def root():
    """Health check and API info"""
    return {
        "status": "online",
        "message": "AI Document Library API v2.0",
        "endpoints": {
            "docs": "/docs",
            "health": "/health",
            "ws": "/ws"
        }
    }

@app.get("/health")
async def health_check():
    """Detailed health check"""
    return SystemStatus(
        status="healthy",
        services={
            "visual_processor": visual_processor.is_ready,
            "ai_service": ai_service.is_ready,
            "websocket": ws_manager.active_connections_count()
        },
        metrics={
            "documents_processed": len(document_store),
            "cache_size_mb": visual_processor.get_cache_size_mb(),
            "index_size": visual_processor.get_index_size()
        }
    )

@app.post("/api/upload", response_model=DocumentResponse)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...)
):
    """Upload and process a PDF document"""
    try:
        # Validate file
        if not file.filename.lower().endswith('.pdf'):
            raise HTTPException(
                status_code=400,
                detail="Only PDF files are supported"
            )
        
        # Generate document ID
        doc_id = str(uuid.uuid4())
        upload_path = Path(f"uploads/{doc_id}.pdf")
        
        # Save uploaded file
        upload_path.parent.mkdir(exist_ok=True)
        content = await file.read()
        upload_path.write_bytes(content)
        
        # Create document record
        document = {
            "id": doc_id,
            "filename": file.filename,
            "upload_path": str(upload_path),
            "upload_time": datetime.now().isoformat(),
            "status": ProcessingStatus.QUEUED,
            "metadata": {}
        }
        document_store[doc_id] = document
        
        # Queue for processing
        await processing_queue.put(doc_id)
        
        # Start background processing
        background_tasks.add_task(process_document, doc_id)
        
        # Notify WebSocket clients
        await ws_manager.broadcast({
            "type": "document_uploaded",
            "document": document
        })
        
        return DocumentResponse(**document)
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

async def process_document(doc_id: str):
    """Background task to process document"""
    try:
        document = document_store[doc_id]
        
        # Update status: Converting
        document["status"] = ProcessingStatus.CONVERTING
        await ws_manager.broadcast({
            "type": "status_update",
            "doc_id": doc_id,
            "status": ProcessingStatus.CONVERTING
        })
        
        # Process with visual pipeline
        result = await visual_processor.process_pdf_fast(
            document["upload_path"],
            doc_id
        )
        
        # Update status: Analyzing
        document["status"] = ProcessingStatus.ANALYZING
        await ws_manager.broadcast({
            "type": "status_update",
            "doc_id": doc_id,
            "status": ProcessingStatus.ANALYZING
        })
        
        # Get AI categorization
        category = await ai_service.categorize_document(
            result["visual_features"],
            document["filename"]
        )
        
        # Update document metadata
        document["metadata"] = {
            "page_count": result["page_count"],
            "processing_time": result["processing_time"],
            "category": category,
            "category_pending_confirmation": True
        }
        
        # Update status: Ready
        document["status"] = ProcessingStatus.READY
        await ws_manager.broadcast({
            "type": "processing_complete",
            "doc_id": doc_id,
            "document": document
        })
        
    except Exception as e:
        document["status"] = ProcessingStatus.ERROR
        document["error"] = str(e)
        await ws_manager.broadcast({
            "type": "processing_error",
            "doc_id": doc_id,
            "error": str(e)
        })

@app.get("/api/documents")
async def list_documents():
    """List all documents"""
    return list(document_store.values())

@app.get("/api/documents/{doc_id}")
async def get_document(doc_id: str):
    """Get document details"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    return document_store[doc_id]

@app.delete("/api/documents/{doc_id}")
async def delete_document(doc_id: str):
    """Delete a document"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    # Remove from visual processor
    await visual_processor.remove_document(doc_id)
    
    # Delete files
    document = document_store[doc_id]
    upload_path = Path(document["upload_path"])
    if upload_path.exists():
        upload_path.unlink()
    
    # Remove from store
    del document_store[doc_id]
    
    # Notify clients
    await ws_manager.broadcast({
        "type": "document_deleted",
        "doc_id": doc_id
    })
    
    return {"message": "Document deleted successfully"}

@app.post("/api/query", response_model=QueryResponse)
async def query_documents(request: QueryRequest):
    """Query documents using AI"""
    try:
        # Visual search for relevant documents
        search_results = await visual_processor.visual_search(
            request.query,
            k=request.max_results or 5
        )
        
        # Get document context
        context = []
        relevant_docs = []
        
        for result in search_results:
            doc_id = result["doc_id"]
            if doc_id in document_store:
                doc = document_store[doc_id]
                relevant_docs.append({
                    "id": doc_id,
                    "title": doc["filename"],
                    "score": result["score"],
                    "pages": [result["page_num"]]
                })
                
                # Get page image for context
                page_base64 = await visual_processor.get_page_image_base64(
                    doc_id, result["page_num"]
                )
                context.append({
                    "doc_id": doc_id,
                    "page": result["page_num"],
                    "image": page_base64
                })
        
        # Get AI response with visual context
        response = await ai_service.answer_query_with_vision(
            request.query,
            context,
            request.mode or "simple"
        )
        
        return QueryResponse(
            answer=response["answer"],
            confidence=response["confidence"],
            relevant_documents=relevant_docs,
            tokens_used=response["tokens_used"]
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/documents/{doc_id}/summarize")
async def summarize_document(doc_id: str):
    """Generate document summary using AI"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    try:
        # Get all page images
        document = document_store[doc_id]
        page_count = document["metadata"].get("page_count", 0)
        
        # Get sample pages for summary (first, middle, last)
        sample_pages = [0, page_count // 2, page_count - 1] if page_count > 2 else range(page_count)
        
        images = []
        for page_num in sample_pages:
            page_base64 = await visual_processor.get_page_image_base64(doc_id, page_num)
            images.append(page_base64)
        
        # Generate summary with vision
        summary = await ai_service.summarize_with_vision(
            document["filename"],
            images
        )
        
        # Store summary
        document["metadata"]["summary"] = summary
        
        return {"summary": summary}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/documents/{doc_id}/confirm-category")
async def confirm_category(doc_id: str, confirmation: CategoryConfirmation):
    """Confirm or update document category"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    document = document_store[doc_id]
    
    if confirmation.confirmed:
        document["metadata"]["category"] = confirmation.category
    else:
        document["metadata"]["category"] = confirmation.new_category
    
    document["metadata"]["category_pending_confirmation"] = False
    
    # Notify clients
    await ws_manager.broadcast({
        "type": "category_updated",
        "doc_id": doc_id,
        "category": document["metadata"]["category"]
    })
    
    return {"message": "Category updated", "category": document["metadata"]["category"]}

@app.get("/api/documents/{doc_id}/view")
async def view_document(doc_id: str):
    """Stream PDF file for viewing"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    document = document_store[doc_id]
    file_path = Path(document["upload_path"])
    
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    
    return FileResponse(
        file_path,
        media_type="application/pdf",
        filename=document["filename"]
    )

# -----------------------------
# WebSocket Endpoints
# -----------------------------

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket for real-time updates"""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Receive message from client
            data = await websocket.receive_json()
            
            # Handle different message types
            if data["type"] == "ping":
                await websocket.send_json({"type": "pong"})
            
            elif data["type"] == "subscribe":
                # Subscribe to specific document updates
                doc_id = data.get("doc_id")
                await ws_manager.subscribe(websocket, doc_id)
            
            elif data["type"] == "query":
                # Handle real-time queries
                query = data.get("query", "")
                response = await query_documents(
                    QueryRequest(query=query)
                )
                await websocket.send_json({
                    "type": "query_response",
                    "data": response.dict()
                })
            
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception as e:
        print(f"WebSocket error: {e}")
        await ws_manager.disconnect(websocket)

# -----------------------------
# System Monitoring Endpoints
# -----------------------------

@app.get("/api/metrics")
async def get_metrics():
    """Get system metrics"""
    return {
        "performance": {
            "avg_processing_time": visual_processor.get_avg_processing_time(),
            "cache_hit_rate": visual_processor.get_cache_hit_rate(),
            "query_speed_ms": ai_service.get_avg_query_time()
        },
        "usage": {
            "total_documents": len(document_store),
            "total_queries": ai_service.query_count,
            "active_connections": ws_manager.active_connections_count()
        },
        "resources": {
            "memory_usage_mb": visual_processor.get_memory_usage_mb(),
            "cache_size_mb": visual_processor.get_cache_size_mb(),
            "index_size": visual_processor.get_index_size()
        }
    }

# -----------------------------
# Main Entry Point
# -----------------------------

if __name__ == "__main__":
    port = int(os.getenv("BACKEND_PORT", 7702))
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=True,
        log_level="info"
    )