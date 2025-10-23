"""
AI Document Library - Main FastAPI Server with Category Support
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

from fastapi import FastAPI, File, UploadFile, HTTPException, WebSocket, WebSocketDisconnect, BackgroundTasks, status, Form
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

    # Cleanup
    await visual_processor.cleanup()
    await ai_service.cleanup()
    print("👋 Server shutdown complete")

# Create FastAPI app with lifespan
app = FastAPI(
    title="AI Document Library API",
    description="Visual PDF processing without OCR",
    version="1.0.0",
    lifespan=lifespan
)

# Configure CORS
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

# Include chat router
app.include_router(chat_endpoints.router, prefix="/api/chat", tags=["chat"])

# Document storage (in-memory for now)
document_store = {}
processing_queue = asyncio.Queue()

# Root endpoint
@app.get("/")
async def root():
    return {
        "message": "AI Document Library API",
        "version": "1.0.0",
        "docs": "/docs"
    }

# Health check
@app.get("/health", response_model=SystemStatus)
async def health_check():
    """Health check endpoint"""
    return SystemStatus(
        status="healthy",
        services={
            "visual_processor": visual_processor.is_ready,
            "ai_service": ai_service.is_ready,
            "websocket": len(ws_manager.connections)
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
    file: UploadFile = File(...),
    category: Optional[str] = Form(None)
):
    """Upload and process a PDF document with optional category"""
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

        # Create document record with user-selected category
        document = {
            "id": doc_id,
            "filename": file.filename,
            "upload_path": str(upload_path),
            "upload_time": datetime.now().isoformat(),
            "status": ProcessingStatus.QUEUED,
            "metadata": {
                "user_category": category  # Store user's selected category
            }
        }
        document_store[doc_id] = document

        # Queue for processing
        await processing_queue.put((doc_id, category))

        # Start background processing
        background_tasks.add_task(process_document, doc_id, category)

        return DocumentResponse(
            id=doc_id,
            filename=file.filename,
            upload_time=document["upload_time"],
            status=document["status"],
            metadata=document["metadata"]
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

async def process_document(doc_id: str, user_category: Optional[str] = None):
    """Process document in background with user-selected category"""
    document = document_store.get(doc_id)
    if not document:
        return

    try:
        # Update status: Processing
        document["status"] = ProcessingStatus.PROCESSING
        await ws_manager.broadcast({
            "type": "processing_started",
            "doc_id": doc_id,
            "status": ProcessingStatus.PROCESSING
        })

        # Process PDF with visual processor
        result = await visual_processor.process_pdf(
            document["upload_path"],
            document["filename"]
        )

        # Update status: Analyzing
        document["status"] = ProcessingStatus.ANALYZING
        await ws_manager.broadcast({
            "type": "analyzing",
            "doc_id": doc_id,
            "status": ProcessingStatus.ANALYZING
        })

        # Use user-selected category or get AI categorization
        if user_category:
            category = user_category
        else:
            category = await ai_service.categorize_document(
                result["visual_features"],
                document["filename"]
            )

        # Update document metadata
        document["metadata"] = {
            "page_count": result["page_count"],
            "processing_time": result["processing_time"],
            "category": category,
            "category_pending_confirmation": False if user_category else True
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

    # Delete files
    doc = document_store[doc_id]
    try:
        Path(doc["upload_path"]).unlink(missing_ok=True)
        # Also remove from FAISS index if implemented
        # visual_processor.remove_document(doc_id)
    except Exception as e:
        print(f"Error deleting files: {e}")

    # Remove from store
    del document_store[doc_id]

    # Broadcast deletion
    await ws_manager.broadcast({
        "type": "document_deleted",
        "doc_id": doc_id
    })

    return {"message": "Document deleted successfully"}

@app.post("/api/query", response_model=QueryResponse)
async def query_documents(request: QueryRequest):
    """Query documents using visual similarity"""
    try:
        # Get query embedding
        query_embedding = visual_processor.get_text_embedding(request.query)

        # Search similar documents
        results = visual_processor.search_similar(
            query_embedding,
            k=request.max_results
        )

        # Get AI response
        context_docs = []
        for doc_id, similarity in results:
            if doc_id in document_store:
                context_docs.append({
                    "id": doc_id,
                    "filename": document_store[doc_id]["filename"],
                    "similarity": float(similarity)
                })

        ai_response = await ai_service.generate_response(
            request.query,
            context_docs,
            mode=request.mode
        )

        return QueryResponse(
            response=ai_response,
            relevant_documents=context_docs,
            processing_time=0.0  # Calculate if needed
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/documents/{doc_id}/view")
async def view_document(doc_id: str):
    """View document PDF"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = document_store[doc_id]
    pdf_path = Path(doc["upload_path"])

    if not pdf_path.exists():
        raise HTTPException(status_code=404, detail="PDF file not found")

    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"inline; filename=\"{doc['filename']}\""
        }
    )

@app.post("/api/documents/{doc_id}/summarize")
async def summarize_document(doc_id: str):
    """Generate document summary"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = document_store[doc_id]

    # Get document embedding and generate summary
    summary = await ai_service.summarize_document(
        doc["filename"],
        doc.get("metadata", {})
    )

    return {"summary": summary}

@app.post("/api/documents/{doc_id}/confirm-category")
async def confirm_category(doc_id: str, confirmation: CategoryConfirmation):
    """Confirm or update document category"""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = document_store[doc_id]
    doc["metadata"]["category"] = confirmation.category
    doc["metadata"]["category_pending_confirmation"] = False

    # Broadcast update
    await ws_manager.broadcast({
        "type": "category_updated",
        "doc_id": doc_id,
        "category": confirmation.category
    })

    return {"message": "Category updated successfully"}

# WebSocket endpoint
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket for real-time updates"""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive
            data = await websocket.receive_text()
            # Process any client messages if needed
            await websocket.send_json({
                "type": "pong",
                "timestamp": datetime.now().isoformat()
            })
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)

@app.get("/api/metrics")
async def get_metrics():
    """Get system metrics"""
    return {
        "total_documents": len(document_store),
        "processing_queue_size": processing_queue.qsize(),
        "websocket_connections": len(ws_manager.connections),
        "cache_size_mb": visual_processor.get_cache_size_mb(),
        "index_size": visual_processor.get_index_size(),
        "processing_times": visual_processor.processing_times[-10:],  # Last 10
        "cache_hits": visual_processor.cache_hits,
        "cache_misses": visual_processor.cache_misses
    }

if __name__ == "__main__":
    port = int(os.getenv("BACKEND_PORT", "7000"))
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=True,
        reload_dirs=["backend"]
    )