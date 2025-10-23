"""
Fixed Document Library Backend with Working AI Chat
"""
from fastapi import FastAPI, File, UploadFile, Form, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
from typing import List, Optional, Dict
import os
import shutil
import json
import hashlib
from datetime import datetime
import PyPDF2
import requests
from pathlib import Path

# Initialize FastAPI
app = FastAPI(title="Document Library API")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration
UPLOAD_DIR = "uploads"
DB_FILE = "documents.json"
OPENROUTER_API_KEY = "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"
OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"

# Create directories
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Database (simple JSON file)
class DocumentDB:
    def __init__(self):
        self.db_file = DB_FILE
        self.documents = self.load()
    
    def load(self):
        if os.path.exists(self.db_file):
            with open(self.db_file, 'r') as f:
                try:
                    return json.load(f)
                except:
                    return {}
        return {}
    
    def save(self):
        with open(self.db_file, 'w') as f:
            json.dump(self.documents, f, indent=2)
    
    def add_document(self, doc_id, name, category, pages, content):
        self.documents[doc_id] = {
            "id": doc_id,
            "name": name,
            "category": category,
            "pages": pages,
            "content": content[:50000],  # Limit content size for performance
            "uploaded_at": datetime.now().isoformat()
        }
        self.save()
    
    def get_document(self, doc_id):
        return self.documents.get(doc_id)
    
    def get_all(self):
        return list(self.documents.values())
    
    def delete(self, doc_id):
        if doc_id in self.documents:
            del self.documents[doc_id]
            self.save()
            return True
        return False
    
    def search(self, query, doc_name=None):
        """Improved text search in documents"""
        results = []
        query_lower = query.lower()
        query_words = query_lower.split()
        
        for doc_id, doc in self.documents.items():
            if doc_name and doc['name'] != doc_name:
                continue
            
            content = doc.get('content', '')
            if not content:
                continue
                
            # Score based on word matches
            score = 0
            matched_sentences = []
            
            # Split content into sentences
            sentences = content.replace('\n', '. ').split('.')
            
            for sentence in sentences:
                sentence_lower = sentence.lower()
                sentence_score = sum(1 for word in query_words if word in sentence_lower)
                
                if sentence_score > 0:
                    score += sentence_score
                    matched_sentences.append(sentence.strip())
                    
                    if len(matched_sentences) >= 3:
                        break
            
            if score > 0:
                # Create context from matched sentences
                context = '. '.join(matched_sentences[:3])
                if not context:
                    context = content[:500]
                    
                results.append({
                    "document": doc['name'],
                    "page": 1,  # Simplified - could be enhanced
                    "content": context,
                    "score": min(score / len(query_words), 1.0)
                })
        
        # Sort by score and return top results
        results.sort(key=lambda x: x['score'], reverse=True)
        return results[:5]

# Initialize database
db = DocumentDB()

# WebSocket manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    
    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
    
    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except:
                pass

manager = ConnectionManager()

# Request models
class ChatRequest(BaseModel):
    query: str
    document_name: Optional[str] = None
    num_sources: int = 3

# Utility functions
def extract_pdf_text(file_path):
    """Extract text from PDF with better error handling"""
    try:
        with open(file_path, 'rb') as file:
            pdf_reader = PyPDF2.PdfReader(file)
            text = ""
            pages = len(pdf_reader.pages)
            
            for page_num in range(min(pages, 50)):  # Limit to first 50 pages
                try:
                    page = pdf_reader.pages[page_num]
                    page_text = page.extract_text()
                    if page_text:
                        text += page_text + "\n\n"
                except Exception as e:
                    print(f"Error extracting page {page_num}: {e}")
                    continue
            
            # Clean up text
            text = ' '.join(text.split())  # Remove excessive whitespace
            
            return text, pages
    except Exception as e:
        print(f"Error extracting PDF: {e}")
        return "", 0

def generate_doc_id(filename):
    """Generate unique document ID"""
    return hashlib.md5(f"{filename}{datetime.now()}".encode()).hexdigest()[:12]

def call_openrouter_api(system_prompt, user_query):
    """Call OpenRouter API with proper format"""
    try:
        headers = {
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "HTTP-Referer": "http://localhost:7702",
            "X-Title": "Document Library",
            "Content-Type": "application/json"
        }
        
        data = {
            "model": "openai/gpt-3.5-turbo",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_query}
            ],
            "temperature": 0.7,
            "max_tokens": 500
        }
        
        response = requests.post(OPENROUTER_API_URL, json=data, headers=headers)
        
        if response.status_code == 200:
            result = response.json()
            return result['choices'][0]['message']['content']
        else:
            print(f"OpenRouter API error: {response.status_code} - {response.text}")
            return None
            
    except Exception as e:
        print(f"API call error: {e}")
        return None

# API Endpoints

@app.get("/")
async def root():
    return {"message": "Document Library API is running"}

@app.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form("Other")
):
    """Upload a PDF document with category"""
    if not file.filename.endswith('.pdf'):
        raise HTTPException(400, "Only PDF files are supported")
    
    # Generate unique ID
    doc_id = generate_doc_id(file.filename)
    file_path = os.path.join(UPLOAD_DIR, f"{doc_id}.pdf")
    
    # Save file
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    
    # Extract text
    text_content, pages = extract_pdf_text(file_path)
    
    if not text_content:
        text_content = f"Document: {file.filename} (Content extraction failed - may be scanned/image PDF)"
    
    # Save to database
    db.add_document(
        doc_id=doc_id,
        name=file.filename,
        category=category,
        pages=pages,
        content=text_content
    )
    
    # Broadcast update
    await manager.broadcast({
        "type": "document_processed",
        "document": {
            "id": doc_id,
            "name": file.filename,
            "category": category,
            "pages": pages
        }
    })
    
    return {
        "message": "Document uploaded successfully",
        "document_id": doc_id,
        "pages": pages,
        "category": category,
        "content_extracted": len(text_content) > 100
    }

@app.get("/documents")
async def get_documents():
    """Get all documents"""
    docs = db.get_all()
    # Return simplified version for frontend
    return [
        {
            "id": doc["id"],
            "name": doc["name"],
            "category": doc["category"],
            "pages": doc["pages"],
            "uploaded_at": doc.get("uploaded_at", ""),
            "has_content": len(doc.get("content", "")) > 100
        }
        for doc in docs
    ]

@app.get("/documents/{doc_name}/view")
async def view_document(doc_name: str):
    """Get PDF file for viewing"""
    # Find document by name
    for doc in db.get_all():
        if doc["name"] == doc_name:
            file_path = os.path.join(UPLOAD_DIR, f"{doc['id']}.pdf")
            if os.path.exists(file_path):
                return FileResponse(file_path, media_type="application/pdf")
    
    raise HTTPException(404, "Document not found")

@app.delete("/documents/{doc_name}")
async def delete_document(doc_name: str):
    """Delete a document"""
    # Find document by name
    for doc in db.get_all():
        if doc["name"] == doc_name:
            # Delete file
            file_path = os.path.join(UPLOAD_DIR, f"{doc['id']}.pdf")
            if os.path.exists(file_path):
                os.remove(file_path)
            
            # Delete from database
            db.delete(doc["id"])
            
            return {"message": "Document deleted successfully"}
    
    raise HTTPException(404, "Document not found")

@app.post("/chat/document")
async def chat_with_document(request: ChatRequest):
    """Chat with specific document"""
    if not request.document_name:
        raise HTTPException(400, "Document name is required")
    
    # Search in document
    results = db.search(request.query, request.document_name)
    
    if not results:
        # Try to find the document and provide general info
        doc_found = False
        for doc in db.get_all():
            if doc["name"] == request.document_name:
                doc_found = True
                content_preview = doc.get("content", "")[:1000]
                break
        
        if not doc_found:
            return {
                "response": f"Document '{request.document_name}' not found in the library.",
                "sources": []
            }
    
    # Prepare context from search results
    context = "\n\n".join([f"Extract {i+1}: {r['content']}" for i, r in enumerate(results)])
    
    if not context:
        # Use document content directly if no search results
        for doc in db.get_all():
            if doc["name"] == request.document_name:
                context = doc.get("content", "")[:2000]
                break
    
    # Call OpenRouter API
    system_prompt = f"""You are a helpful AI assistant analyzing a document called '{request.document_name}'.
    Based on the following content from the document, answer the user's question.
    If the content doesn't contain relevant information, say so clearly.
    
    Document content:
    {context[:3000]}"""
    
    ai_response = call_openrouter_api(system_prompt, request.query)
    
    if not ai_response:
        # Fallback response if API fails
        if context:
            ai_response = f"Based on the document '{request.document_name}', here's what I found:\n\n{context[:500]}..."
        else:
            ai_response = f"I couldn't extract enough information from '{request.document_name}' to answer your question. The document may be image-based or encrypted."
    
    return {
        "response": ai_response,
        "sources": results[:3] if results else []
    }

@app.post("/chat/reference")
async def chat_with_all_documents(request: ChatRequest):
    """Chat with all documents"""
    # Search across all documents
    results = db.search(request.query)
    
    if not results:
        # Provide list of available documents
        docs = db.get_all()
        if docs:
            doc_list = ", ".join([doc["name"] for doc in docs[:5]])
            return {
                "response": f"I couldn't find specific information about '{request.query}' in the library. Available documents include: {doc_list}. Try asking a more specific question or selecting a particular document.",
                "sources": []
            }
        else:
            return {
                "response": "No documents have been uploaded to the library yet. Please upload PDF documents first.",
                "sources": []
            }
    
    # Prepare context from all results
    context = "\n\n".join([f"From {r['document']}: {r['content']}" for r in results])
    
    # Call OpenRouter API
    system_prompt = """You are a helpful AI assistant with access to a document library.
    Based on the following excerpts from various documents, provide a comprehensive answer to the user's question.
    Mention which documents the information comes from when relevant.
    
    Document excerpts:"""
    
    ai_response = call_openrouter_api(system_prompt + "\n" + context[:3000], request.query)
    
    if not ai_response:
        # Fallback response if API fails
        ai_response = f"Based on the documents in the library, here's what I found about '{request.query}':\n\n"
        for r in results[:2]:
            ai_response += f"From {r['document']}: {r['content'][:200]}...\n\n"
    
    return {
        "response": ai_response,
        "sources": results[:3]
    }

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket for real-time updates"""
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)

if __name__ == "__main__":
    import uvicorn
    print("🚀 Starting Fixed Document Library Server...")
    uvicorn.run(app, host="0.0.0.0", port=7702)