"""
Enhanced Chat API Endpoints for Document and Reference Modes
"""

from fastapi import APIRouter, HTTPException, Depends
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
import asyncio
import time
from datetime import datetime

# Import services
from backend.services.visual_processor import VisualProcessor
from backend.services.ai_service import AIService

router = APIRouter(prefix="/api/chat", tags=["chat"])

# Initialize services
visual_processor = VisualProcessor()
ai_service = AIService()

# Global state for selected documents
selected_documents = {}

class ChatRequest(BaseModel):
    """Base chat request model"""
    query: str = Field(..., min_length=1, max_length=500)
    session_id: str = Field(default="default")
    
class DocumentChatRequest(ChatRequest):
    """Document-specific chat request"""
    document_id: str
    page_range: Optional[List[int]] = None
    
class ReferenceChatRequest(ChatRequest):
    """Reference mode chat request"""
    max_results: int = Field(default=5, ge=1, le=20)
    categories: Optional[List[str]] = None

class ChatResponse(BaseModel):
    """Unified chat response"""
    mode: str  # "document" or "reference"
    answer: str
    confidence: float
    sources: List[Dict[str, Any]]
    metadata: Dict[str, Any]
    timestamp: str

class DocumentSelectionRequest(BaseModel):
    """Document selection request"""
    document_id: str
    session_id: str = "default"

@router.post("/document", response_model=ChatResponse)
async def document_chat(request: DocumentChatRequest):
    """
    Chat within a specific document only
    Returns responses based solely on the selected document
    """
    try:
        start_time = time.time()
        
        # Get document from store
        from backend.main import document_store
        if request.document_id not in document_store:
            raise HTTPException(status_code=404, detail="Document not found")
        
        document = document_store[request.document_id]
        
        # Check if document is ready
        if document["status"] != "ready":
            raise HTTPException(status_code=400, detail="Document is still processing")
        
        # Search within document only
        doc_embeddings = await visual_processor.get_document_embeddings(request.document_id)
        
        if not doc_embeddings:
            raise HTTPException(status_code=400, detail="Document not indexed yet")
        
        # Perform document-scoped search
        search_results = await visual_processor.search_in_document(
            query=request.query,
            document_id=request.document_id,
            page_range=request.page_range
        )
        
        # Prepare context from document only
        context_pages = []
        sources = []
        
        for result in search_results[:3]:  # Top 3 pages
            page_base64 = await visual_processor.get_page_image_base64(
                request.document_id, 
                result["page_num"]
            )
            
            context_pages.append({
                "page": result["page_num"],
                "image": page_base64,
                "score": result["score"]
            })
            
            sources.append({
                "type": "page",
                "document_id": request.document_id,
                "document_name": document["filename"],
                "page": result["page_num"],
                "confidence": result["score"],
                "preview": f"Page {result['page_num']} of {document['filename']}"
            })
        
        # Generate AI response using document context only
        ai_response = await ai_service.answer_with_document_context(
            query=request.query,
            document_name=document["filename"],
            context_pages=context_pages
        )
        
        processing_time = time.time() - start_time
        
        return ChatResponse(
            mode="document",
            answer=ai_response["answer"],
            confidence=ai_response["confidence"],
            sources=sources,
            metadata={
                "document_id": request.document_id,
                "document_name": document["filename"],
                "pages_searched": len(search_results),
                "processing_time_ms": round(processing_time * 1000, 2),
                "tokens_used": ai_response.get("tokens_used", 0)
            },
            timestamp=datetime.now().isoformat()
        )
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/reference", response_model=ChatResponse)
async def reference_chat(request: ReferenceChatRequest):
    """
    Chat across all documents in the library
    Returns responses with references from multiple documents
    """
    try:
        start_time = time.time()
        
        # Search across all documents
        search_results = await visual_processor.visual_search(
            query=request.query,
            k=request.max_results * 2  # Get more results for better coverage
        )
        
        if not search_results:
            return ChatResponse(
                mode="reference",
                answer="No relevant documents found in the library. Please upload documents first.",
                confidence=0.0,
                sources=[],
                metadata={
                    "documents_searched": 0,
                    "processing_time_ms": round((time.time() - start_time) * 1000, 2)
                },
                timestamp=datetime.now().isoformat()
            )
        
        # Group results by document
        from backend.main import document_store
        doc_results = {}
        
        for result in search_results:
            doc_id = result["doc_id"]
            if doc_id not in doc_results:
                doc_results[doc_id] = []
            doc_results[doc_id].append(result)
        
        # Prepare context from multiple documents
        context = []
        sources = []
        
        for doc_id, doc_pages in list(doc_results.items())[:request.max_results]:
            if doc_id not in document_store:
                continue
                
            document = document_store[doc_id]
            
            # Get best page from this document
            best_page = max(doc_pages, key=lambda x: x["score"])
            
            page_base64 = await visual_processor.get_page_image_base64(
                doc_id, 
                best_page["page_num"]
            )
            
            context.append({
                "document": document["filename"],
                "page": best_page["page_num"],
                "image": page_base64,
                "score": best_page["score"]
            })
            
            sources.append({
                "type": "document",
                "document_id": doc_id,
                "document_name": document["filename"],
                "pages": [p["page_num"] for p in doc_pages[:3]],
                "best_match_page": best_page["page_num"],
                "confidence": best_page["score"],
                "category": document.get("metadata", {}).get("category", "Uncategorized"),
                "preview": f"Found in {document['filename']} - {len(doc_pages)} relevant pages"
            })
        
        # Sort sources by confidence
        sources.sort(key=lambda x: x["confidence"], reverse=True)
        
        # Generate AI response using multiple document context
        ai_response = await ai_service.answer_with_reference_context(
            query=request.query,
            context=context,
            num_sources=len(sources)
        )
        
        processing_time = time.time() - start_time
        
        return ChatResponse(
            mode="reference",
            answer=ai_response["answer"],
            confidence=ai_response["confidence"],
            sources=sources,
            metadata={
                "documents_searched": len(doc_results),
                "total_pages_found": len(search_results),
                "processing_time_ms": round(processing_time * 1000, 2),
                "tokens_used": ai_response.get("tokens_used", 0)
            },
            timestamp=datetime.now().isoformat()
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/select-document")
async def select_document(request: DocumentSelectionRequest):
    """
    Select a document for document-based chat
    """
    from backend.main import document_store
    
    if request.document_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    document = document_store[request.document_id]
    
    # Store selection in session
    selected_documents[request.session_id] = {
        "document_id": request.document_id,
        "document_name": document["filename"],
        "selected_at": datetime.now().isoformat()
    }
    
    return {
        "message": "Document selected successfully",
        "document": {
            "id": request.document_id,
            "name": document["filename"],
            "pages": document.get("metadata", {}).get("page_count", 0)
        }
    }

@router.post("/deselect-document")
async def deselect_document(session_id: str = "default"):
    """
    Deselect current document to switch to reference mode
    """
    if session_id in selected_documents:
        del selected_documents[session_id]
    
    return {"message": "Document deselected, switched to reference mode"}

@router.get("/current-context")
async def get_current_context(session_id: str = "default"):
    """
    Get current chat context (selected document or reference mode)
    """
    if session_id in selected_documents:
        return {
            "mode": "document",
            "context": selected_documents[session_id]
        }
    else:
        return {
            "mode": "reference",
            "context": None
        }

@router.get("/chat-history/{session_id}")
async def get_chat_history(session_id: str, mode: Optional[str] = None):
    """
    Get chat history for a session
    """
    # TODO: Implement chat history storage
    return {
        "session_id": session_id,
        "mode": mode,
        "history": []
    }