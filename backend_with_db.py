"""
Innovorex AI - Main FastAPI Server with Database Support
Ultra-fast visual processing without OCR with SQLite persistence
"""

import os
import sys
from pathlib import Path
sys.path.append('/home/llm/Document_POC')
sys.path.append('/home/llm/Document_POC/ai_library')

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

# Import database manager
from database_manager import DatabaseManager

# Load environment variables
load_dotenv()

# Import services
from backend.services.visual_processor import VisualProcessor
from ai_service_enhanced import AIService  # Use enhanced AI service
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

# Import AI query service
from ai_query_service import AIQueryService

# Initialize services
visual_processor = VisualProcessor()
ai_service = AIService()
ws_manager = WebSocketManager()
db = DatabaseManager('/home/llm/Document_POC/documents.db')
ai_query_service = AIQueryService(db, visual_processor, ai_service)

# Processing queue
processing_queue = asyncio.Queue()

# Lifespan context manager
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("🚀 Starting Innovorex AI Server with Database Support...")
    await visual_processor.initialize()
    await ai_service.initialize()

    # Load existing documents from database
    documents = db.get_documents()
    print(f"📚 Loaded {len(documents)} documents from database")

    print("✅ Server initialized successfully!")

    yield

    # Cleanup
    await visual_processor.cleanup()
    await ai_service.cleanup()
    print("👋 Server shutdown complete")

# Create FastAPI app with lifespan
app = FastAPI(
    title="Innovorex AI API with DB",
    description="Visual PDF processing without OCR with SQLite persistence",
    version="2.0.0",
    lifespan=lifespan
)

# CORS is handled by nginx - no need for FastAPI CORS middleware
# app.add_middleware(
#     CORSMiddleware,
#     allow_origins=["http://localhost:7001", "http://127.0.0.1:7001", "http://104.251.217.92:7001", "https://scan.innovorex.co.in"],
#     allow_credentials=True,
#     allow_methods=["*"],
#     allow_headers=["*"],
# )

# Mount static directories
uploads_dir = Path("/home/llm/Document_POC/ai_library/uploads")
cache_dir = Path("/home/llm/Document_POC/ai_library/cache")
uploads_dir.mkdir(exist_ok=True)
cache_dir.mkdir(exist_ok=True)

app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")
app.mount("/cache", StaticFiles(directory=str(cache_dir)), name="cache")

# Include chat router
app.include_router(chat_endpoints.router, prefix="/api/chat", tags=["chat"])

# Root endpoint
@app.get("/")
async def root():
    return {
        "message": "Innovorex AI API with Database",
        "version": "2.0.0",
        "docs": "/docs",
        "database": "SQLite"
    }

# Health check
@app.get("/health", response_model=SystemStatus)
async def health_check():
    """Health check endpoint"""
    stats = db.get_statistics()
    return SystemStatus(
        status="healthy",
        services={
            "visual_processor": visual_processor.is_ready,
            "ai_service": ai_service.is_ready,
            "websocket": len(ws_manager.connections),
            "database": True
        },
        metrics={
            "documents_processed": stats['total_documents'],
            "cache_size_mb": visual_processor.get_cache_size_mb(),
            "index_size": visual_processor.get_index_size(),
            "total_pages": stats['total_pages']
        }
    )

@app.post("/api/upload", response_model=DocumentResponse)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    category: Optional[str] = Form("General")
):
    """Upload and process a PDF document with category"""
    try:
        # Validate file
        if not file.filename.lower().endswith('.pdf'):
            raise HTTPException(
                status_code=400,
                detail="Only PDF files are supported"
            )

        # Check for duplicates
        existing_doc = db.check_duplicate_document(file.filename)
        if existing_doc:
            raise HTTPException(
                status_code=409,
                detail=f"Document '{file.filename}' already exists. Uploaded on {existing_doc['upload_time']}"
            )

        # Generate document ID
        doc_id = str(uuid.uuid4())
        upload_path = uploads_dir / f"{doc_id}.pdf"

        # Save uploaded file
        content = await file.read()
        upload_path.write_bytes(content)

        # Add to database
        success = db.add_document(
            doc_id=doc_id,
            filename=file.filename,
            upload_path=str(upload_path),
            category_name=category,
            metadata={
                'user_selected_category': category,
                'original_filename': file.filename,
                'file_size': len(content)
            }
        )

        if not success:
            raise HTTPException(status_code=500, detail="Failed to save document to database")

        # Queue for processing
        await processing_queue.put((doc_id, category))

        # Start background processing
        background_tasks.add_task(process_document, doc_id, category)

        # Return response
        doc = db.get_document(doc_id)
        return DocumentResponse(
            id=doc_id,
            filename=file.filename,
            upload_path=doc['upload_path'],
            upload_time=doc['upload_time'],
            status=doc['status'],
            metadata=doc.get('metadata', {}),
            error=doc.get('error')
        )

    except Exception as e:
        print(f"❌ Upload error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

async def process_document(doc_id: str, user_category: str):
    """Process document in background"""
    try:
        print(f"🔄 Starting background processing for document: {doc_id}")

        # Update status: Processing
        db.update_document(doc_id, status=ProcessingStatus.PROCESSING)
        await ws_manager.broadcast({
            "type": "processing_started",
            "doc_id": doc_id,
            "status": ProcessingStatus.PROCESSING
        })

        # Get document from database
        doc = db.get_document(doc_id)
        if not doc:
            return

        # Process PDF with visual processor
        try:
            print(f"📄 Processing PDF: {doc['filename']} at {doc['upload_path']}")
            result = await visual_processor.process_pdf(
                doc['upload_path'],
                doc['filename']
            )
            print(f"✅ PDF processing result: {result}")
        except Exception as e:
            print(f"❌ PDF processing failed: {str(e)}")
            # Fallback: extract page count using PyPDF2
            try:
                import PyPDF2
                with open(doc['upload_path'], 'rb') as file:
                    pdf_reader = PyPDF2.PdfReader(file)
                    page_count = len(pdf_reader.pages)
                    result = {"page_count": page_count, "processing_time": 0.0}
                    print(f"📊 Fallback page count: {page_count}")
            except Exception as fallback_error:
                print(f"❌ Fallback page count failed: {str(fallback_error)}")
                result = {"page_count": 0, "processing_time": 0.0}

        # Update status: Analyzing
        db.update_document(doc_id, status=ProcessingStatus.ANALYZING)
        await ws_manager.broadcast({
            "type": "analyzing",
            "doc_id": doc_id,
            "status": ProcessingStatus.ANALYZING
        })

        # Update document with processing results
        db.update_document(
            doc_id,
            status=ProcessingStatus.READY,
            page_count=result.get("page_count", 0),
            processing_time=result.get("processing_time", 0.0),
            metadata={
                **doc.get('metadata', {}),
                'page_count': result.get("page_count", 0),
                'processing_time': result.get("processing_time", 0.0),
                'category': user_category
            }
        )

        # Broadcast completion
        updated_doc = db.get_document(doc_id)
        await ws_manager.broadcast({
            "type": "processing_complete",
            "doc_id": doc_id,
            "document": updated_doc
        })

    except Exception as e:
        db.update_document(doc_id, status=ProcessingStatus.ERROR, error=str(e))
        await ws_manager.broadcast({
            "type": "processing_error",
            "doc_id": doc_id,
            "error": str(e)
        })

@app.get("/api/documents")
async def list_documents(category: Optional[str] = None):
    """List all documents from database"""
    documents = db.get_documents(category_name=category)
    return documents

@app.get("/api/categories")
async def list_categories():
    """List all categories with document count"""
    categories = db.get_categories()
    return categories

@app.post("/api/categories")
async def add_category(name: str = Form(...), description: str = Form(""),
                       color: str = Form("#6c757d"), icon: str = Form("bi-folder")):
    """Add a new category"""
    category_id = db.add_category(name, description, color, icon)
    if category_id:
        return {"id": category_id, "name": name, "message": "Category created successfully"}
    raise HTTPException(status_code=400, detail="Category already exists")

@app.get("/api/documents/{doc_id}")
async def get_document(doc_id: str):
    """Get document details from database"""
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc

@app.delete("/api/documents/{doc_id}")
async def delete_document(doc_id: str):
    """Delete a document"""
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    # Delete file
    try:
        Path(doc["upload_path"]).unlink(missing_ok=True)
    except Exception as e:
        print(f"Error deleting file: {e}")

    # Delete from database
    success = db.delete_document(doc_id)
    if success:
        # Broadcast deletion
        await ws_manager.broadcast({
            "type": "document_deleted",
            "doc_id": doc_id
        })
        return {"message": "Document deleted successfully"}
    else:
        raise HTTPException(status_code=500, detail="Failed to delete document")

@app.get("/api/documents/{doc_id}/view")
async def view_document(doc_id: str):
    """View document PDF"""
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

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

@app.post("/api/documents/{doc_id}/update-category")
async def update_document_category(doc_id: str, category: str = Form(...)):
    """Update document category"""
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    success = db.update_document(doc_id, category=category)
    if success:
        # Update metadata
        metadata = doc.get('metadata', {})
        metadata['category'] = category
        db.update_document(doc_id, metadata=metadata)

        # Broadcast update
        await ws_manager.broadcast({
            "type": "category_updated",
            "doc_id": doc_id,
            "category": category
        })
        return {"message": "Category updated successfully"}
    else:
        raise HTTPException(status_code=500, detail="Failed to update category")

@app.get("/api/search")
async def search_documents(q: str):
    """Search documents"""
    if not q:
        return []
    documents = db.search_documents(q)
    return documents

@app.get("/api/statistics")
async def get_statistics():
    """Get system statistics"""
    stats = db.get_statistics()
    return {
        **stats,
        "websocket_connections": len(ws_manager.connections),
        "cache_size_mb": visual_processor.get_cache_size_mb(),
        "index_size": visual_processor.get_index_size(),
        "processing_queue_size": processing_queue.qsize()
    }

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
        await ws_manager.disconnect(websocket)

@app.post("/api/query", response_model=QueryResponse)
async def query_documents(request: QueryRequest):
    """Query documents using visual similarity"""
    try:
        # Get all documents from database for context
        all_docs = db.get_documents()

        # Get query embedding
        query_embedding = visual_processor.get_text_embedding(request.query)

        # Search similar documents
        results = visual_processor.search_similar(
            query_embedding,
            k=request.max_results
        )

        # Get AI response with document context
        context_docs = []
        for doc_id, similarity in results:
            doc = db.get_document(doc_id)
            if doc:
                context_docs.append({
                    "id": doc_id,
                    "filename": doc["filename"],
                    "category": doc.get("metadata", {}).get("category", "Unknown"),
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
            processing_time=0.0
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# AI Chat Query Models
class AIQueryRequest(BaseModel):
    query: str
    mode: str = "all"  # "all", "selected", "specific"
    selected_documents: Optional[List[str]] = None

@app.post("/api/ai/query")
async def ai_query_with_references(request: AIQueryRequest):
    """Enhanced AI query with document references and citations"""
    try:
        # Add timeout and debugging
        print(f"🤖 AI Query received: '{request.query}' mode: {request.mode}")

        result = await asyncio.wait_for(
            ai_query_service.query_with_references(
                query=request.query,
                mode=request.mode,
                selected_doc_ids=request.selected_documents
            ),
            timeout=30.0  # 30 second total timeout
        )

        print(f"✅ AI Query completed for: '{request.query}'")
        return result
    except asyncio.TimeoutError:
        print(f"⏰ AI Query timeout for: '{request.query}'")
        raise HTTPException(status_code=408, detail="Query processing timed out")
    except Exception as e:
        print(f"❌ AI Query error for: '{request.query}' - {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/ai/documents/{doc_id}/summary")
async def get_document_summary(doc_id: str):
    """Get AI-generated summary of a document"""
    try:
        result = await ai_query_service.get_document_summary(doc_id)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    port = int(os.getenv("BACKEND_PORT", "7000"))
    uvicorn.run(
        "backend_with_db:app",
        host="0.0.0.0",
        port=port,
        reload=True,
        reload_dirs=["backend", "/home/llm/Document_POC"]
    )