"""
AI Document Library - Main FastAPI Server with updated CORS
Ultra-fast visual processing without OCR
"""

import os
import sys
from pathlib import Path
sys.path.append(str(Path(__file__).parent.parent))

# Set environment port
os.environ['BACKEND_PORT'] = '7000'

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
from ai_library.backend.services.visual_processor import VisualProcessor
from ai_library.backend.services.ai_service import AIService
from ai_library.backend.services.websocket_manager import WebSocketManager
from ai_library.backend.models.schemas import (
    DocumentResponse,
    QueryRequest,
    QueryResponse,
    CategoryConfirmation,
    ProcessingStatus,
    SystemStatus
)

# Import chat endpoints
from ai_library.backend.api import chat_endpoints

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

# CORS configuration - Allow all origins for external access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static directories
if os.path.exists("uploads"):
    app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")
if os.path.exists("cache"):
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

# ... (Rest of the endpoints remain the same as in the original main.py)

if __name__ == "__main__":
    port = int(os.getenv("BACKEND_PORT", 7000))
    uvicorn.run(
        "main_updated:app",
        host="0.0.0.0",
        port=port,
        reload=False,
        log_level="info"
    )