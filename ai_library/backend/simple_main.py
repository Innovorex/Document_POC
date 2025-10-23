"""
Simple Document Library Backend with AI Chat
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
import openai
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

# Create directories
os.makedirs(UPLOAD_DIR, exist_ok=True)

# OpenRouter client setup
openai.api_base = "https://openrouter.ai/api/v1"
openai.api_key = OPENROUTER_API_KEY

# Database (simple JSON file)
class DocumentDB:
    def __init__(self):
        self.db_file = DB_FILE
        self.documents = self.load()
    
    def load(self):
        if os.path.exists(self.db_file):
            with open(self.db_file, 'r') as f:
                return json.load(f)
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
            "content": content,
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
        """Simple text search in documents"""
        results = []
        query_lower = query.lower()
        
        for doc_id, doc in self.documents.items():
            if doc_name and doc['name'] != doc_name:
                continue
            
            if query_lower in doc['content'].lower():
                # Find relevant sentences
                sentences = doc['content'].split('.')
                relevant = [s for s in sentences if query_lower in s.lower()]
                results.append({
                    "document": doc['name'],
                    "page": 1,  # Simple implementation
                    "content": '. '.join(relevant[:3]) if relevant else doc['content'][:200],
                    "score": 0.8
                })
        
        return results[:5]  # Return top 5 results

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
    """Extract text from PDF"""
    try:
        with open(file_path, 'rb') as file:
            pdf_reader = PyPDF2.PdfReader(file)
            text = ""
            pages = len(pdf_reader.pages)
            
            for page_num in range(pages):
                page = pdf_reader.pages[page_num]
                text += page.extract_text() + "\n"
            
            return text, pages
    except Exception as e:
        print(f"Error extracting PDF: {e}")
        return "", 0

def generate_doc_id(filename):
    """Generate unique document ID"""
    return hashlib.md5(f"{filename}{datetime.now()}".encode()).hexdigest()[:12]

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
        "category": category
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
            "uploaded_at": doc["uploaded_at"]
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
    
    # Prepare context
    context = "\n".join([r["content"] for r in results])
    
    # Call OpenRouter API
    try:
        response = openai.ChatCompletion.create(
            model="openai/gpt-3.5-turbo",
            messages=[
                {
                    "role": "system",
                    "content": f"You are a helpful assistant. Answer based ONLY on this document content: {context[:2000]}"
                },
                {
                    "role": "user",
                    "content": request.query
                }
            ],
            headers={
                "HTTP-Referer": "http://localhost:7702",
                "X-Title": "Document Library"
            }
        )
        
        answer = response.choices[0].message.content
    except Exception as e:
        print(f"OpenRouter API error: {e}")
        answer = f"Based on the document, here's what I found: {context[:500]}" if context else "I couldn't find relevant information in this document."
    
    return {
        "response": answer,
        "sources": results[:3]
    }

@app.post("/chat/reference")
async def chat_with_all_documents(request: ChatRequest):
    """Chat with all documents"""
    # Search across all documents
    results = db.search(request.query)
    
    # Prepare context
    context = "\n".join([f"From {r['document']}: {r['content']}" for r in results])
    
    # Call OpenRouter API
    try:
        response = openai.ChatCompletion.create(
            model="openai/gpt-3.5-turbo",
            messages=[
                {
                    "role": "system",
                    "content": f"You are a helpful assistant. Answer based on this library content: {context[:2000]}"
                },
                {
                    "role": "user",
                    "content": request.query
                }
            ],
            headers={
                "HTTP-Referer": "http://localhost:7702",
                "X-Title": "Document Library"
            }
        )
        
        answer = response.choices[0].message.content
    except Exception as e:
        print(f"OpenRouter API error: {e}")
        answer = f"Based on the documents, here's what I found: {context[:500]}" if context else "I couldn't find relevant information in the library."
    
    return {
        "response": answer,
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
    print("🚀 Starting Simple Document Library Server...")
    uvicorn.run(app, host="0.0.0.0", port=7702)