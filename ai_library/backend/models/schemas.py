"""
Pydantic models and schemas for AI Document Library
"""

from enum import Enum
from typing import List, Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class ProcessingStatus(str, Enum):
    """Document processing status states"""
    QUEUED = "queued"
    CONVERTING = "converting"
    ANALYZING = "analyzing"
    INDEXING = "indexing"
    READY = "ready"
    ERROR = "error"


class UserMode(str, Enum):
    """User interface modes"""
    SIMPLE = "simple"
    POWER = "power"
    EXPERT = "expert"


class DocumentCategory(str, Enum):
    """Predefined document categories"""
    TECHNICAL = "Technical Documentation"
    SCIENTIFIC = "Scientific Research"
    BUSINESS = "Business & Finance"
    LEGAL = "Legal Documents"
    EDUCATIONAL = "Educational Material"
    MEDICAL = "Medical & Healthcare"
    CREATIVE = "Creative & Literature"
    GENERAL = "General Documents"
    UNCATEGORIZED = "Uncategorized"


class DocumentMetadata(BaseModel):
    """Document metadata information"""
    page_count: int = 0
    processing_time: float = 0.0
    category: Optional[str] = None
    category_pending_confirmation: bool = False
    summary: Optional[str] = None
    keywords: List[str] = Field(default_factory=list)
    confidence_score: float = 0.0


class DocumentResponse(BaseModel):
    """Document response model"""
    id: str
    filename: str
    upload_path: str
    upload_time: str
    status: ProcessingStatus
    metadata: DocumentMetadata = Field(default_factory=DocumentMetadata)
    error: Optional[str] = None


class QueryRequest(BaseModel):
    """Query request model"""
    query: str = Field(..., min_length=1, max_length=500)
    mode: UserMode = UserMode.SIMPLE
    max_results: int = Field(5, ge=1, le=20)
    include_images: bool = True
    filters: Optional[Dict[str, Any]] = None


class QueryResponse(BaseModel):
    """Query response model"""
    answer: str
    confidence: float = Field(0.0, ge=0.0, le=1.0)
    relevant_documents: List[Dict[str, Any]]
    tokens_used: int = 0
    processing_time_ms: float = 0.0
    cached: bool = False


class CategoryConfirmation(BaseModel):
    """Category confirmation model"""
    category: str
    confirmed: bool
    new_category: Optional[str] = None


class VisualSearchResult(BaseModel):
    """Visual search result model"""
    doc_id: str
    page_num: int
    score: float = Field(0.0, ge=0.0, le=1.0)
    image_path: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class SystemStatus(BaseModel):
    """System status model"""
    status: str
    services: Dict[str, Any]
    metrics: Dict[str, Any]
    timestamp: datetime = Field(default_factory=datetime.now)


class WebSocketMessage(BaseModel):
    """WebSocket message model"""
    type: str
    data: Optional[Dict[str, Any]] = None
    timestamp: datetime = Field(default_factory=datetime.now)


class ProcessingMetrics(BaseModel):
    """Processing metrics model"""
    avg_processing_time: float
    cache_hit_rate: float
    query_speed_ms: float
    total_documents: int
    total_queries: int
    active_connections: int
    memory_usage_mb: float
    cache_size_mb: float
    index_size: int


class BatchUploadRequest(BaseModel):
    """Batch upload request model"""
    files: List[str]
    category: Optional[str] = None
    process_immediately: bool = True


class SummaryRequest(BaseModel):
    """Summary request model"""
    doc_id: str
    page_range: Optional[List[int]] = None
    summary_length: str = "medium"  # short, medium, long


class AdvancedQueryRequest(BaseModel):
    """Advanced query request for expert mode"""
    query: str
    similar_to: Optional[List[str]] = None  # Document IDs
    not_like: Optional[List[str]] = None    # Document IDs
    contains: Optional[List[str]] = None    # Keywords
    similarity_threshold: float = Field(0.7, ge=0.0, le=1.0)
    embedding_operation: Optional[str] = None  # Custom embedding math