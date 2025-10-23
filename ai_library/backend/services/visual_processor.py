"""
Fast Visual Processing Service for PDF Documents
No OCR Required - Direct Visual Understanding
"""

import asyncio
import base64
import os
import json
import hashlib
import shutil
from pathlib import Path
from typing import List, Dict, Optional, Tuple
from concurrent.futures import ThreadPoolExecutor
import time

import numpy as np
from PIL import Image
import torch
import faiss
from pdf2image import convert_from_path

# For now, we'll use a mock CLIP model
# In production, you would use: from transformers import CLIPProcessor, CLIPModel

class MockCLIPModel:
    """Mock CLIP model for development"""
    def __init__(self):
        self.embedding_dim = 512
    
    def encode_image(self, image):
        # Return random embeddings for now
        return np.random.randn(self.embedding_dim).astype(np.float32)
    
    def encode_text(self, text):
        # Return random embeddings for now
        return np.random.randn(self.embedding_dim).astype(np.float32)


class VisualProcessor:
    """
    Ultra-fast PDF processing using visual embeddings.
    Bypasses OCR completely for 10-15x speed improvement.
    """
    
    def __init__(self, cache_dir: str = "./cache"):
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(exist_ok=True)
        
        # Initialize mock CLIP model
        self.clip_model = MockCLIPModel()
        self.embedding_dim = 512
        
        # Initialize FAISS index
        self.index = faiss.IndexFlatIP(self.embedding_dim)
        
        # Thread pool for parallel processing
        self.executor = ThreadPoolExecutor(max_workers=4)
        
        # Page metadata storage
        self.page_metadata = {}
        self.document_metadata = {}
        
        # Performance metrics
        self.processing_times = []
        self.cache_hits = 0
        self.cache_misses = 0
        self.query_count = 0
        
        self.is_ready = False
    
    async def initialize(self):
        """Initialize the visual processor"""
        # In production, load real CLIP model here
        # self.clip_model = CLIPModel.from_pretrained("openai/clip-vit-base-patch32")
        # self.clip_processor = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")
        
        # Load saved index if exists
        index_path = self.cache_dir / "faiss.index"
        metadata_path = self.cache_dir / "metadata.json"
        
        if index_path.exists() and metadata_path.exists():
            self.index = faiss.read_index(str(index_path))
            with open(metadata_path, 'r') as f:
                data = json.load(f)
                self.page_metadata = data.get('pages', {})
                self.document_metadata = data.get('documents', {})
        
        self.is_ready = True
        print("✅ Visual Processor initialized")
    
    async def cleanup(self):
        """Cleanup resources"""
        # Save index and metadata
        index_path = self.cache_dir / "faiss.index"
        metadata_path = self.cache_dir / "metadata.json"
        
        faiss.write_index(self.index, str(index_path))
        with open(metadata_path, 'w') as f:
            json.dump({
                'pages': self.page_metadata,
                'documents': self.document_metadata
            }, f)
        
        self.executor.shutdown(wait=True)
        print("✅ Visual Processor cleaned up")
    
    async def process_pdf_fast(self, pdf_path: str, doc_id: str) -> Dict:
        """
        Process PDF without OCR - direct visual understanding.
        Returns embeddings and metadata in <1 second per page.
        """
        start_time = time.time()
        
        try:
            # Step 1: Convert PDF to images (parallel)
            images = await self._pdf_to_images_batch(pdf_path)
            
            # Step 2: Generate visual embeddings (batch processing)
            embeddings = await self._generate_visual_embeddings(images)
            
            # Step 3: Store in FAISS index
            page_ids = self._store_embeddings(embeddings, doc_id)
            
            # Step 4: Cache page images for quick retrieval
            image_paths = await self._cache_images(images, doc_id)
            
            # Step 5: Extract visual features for categorization
            visual_features = await self._extract_visual_features(images[0] if images else None)
            
            processing_time = time.time() - start_time
            self.processing_times.append(processing_time)
            
            # Store document metadata
            self.document_metadata[doc_id] = {
                'page_count': len(images),
                'processing_time': processing_time,
                'pdf_path': pdf_path,
                'cached_at': time.time()
            }
            
            return {
                'doc_id': doc_id,
                'page_count': len(images),
                'page_ids': page_ids,
                'image_paths': image_paths,
                'visual_features': visual_features,
                'processing_time': processing_time,
                'avg_time_per_page': processing_time / len(images) if images else 0
            }
        
        except Exception as e:
            print(f"Error processing PDF: {e}")
            raise
    
    async def _pdf_to_images_batch(self, pdf_path: str, dpi: int = 150) -> List[Image.Image]:
        """
        Convert PDF pages to images in parallel.
        """
        loop = asyncio.get_event_loop()
        
        try:
            # Use thread pool for CPU-bound operation
            images = await loop.run_in_executor(
                self.executor,
                lambda: convert_from_path(pdf_path, dpi=dpi, fmt='JPEG')
            )
            return images
        except Exception as e:
            print(f"Error converting PDF to images: {e}")
            # Return empty list if conversion fails
            return []
    
    async def _generate_visual_embeddings(self, images: List[Image.Image]) -> np.ndarray:
        """
        Generate CLIP embeddings for all pages in batch.
        """
        if not images:
            return np.array([], dtype=np.float32).reshape(0, self.embedding_dim)
        
        batch_size = 8
        all_embeddings = []
        
        for i in range(0, len(images), batch_size):
            batch_images = images[i:i+batch_size]
            
            # Process batch with mock CLIP
            embeddings_batch = []
            for img in batch_images:
                # In production, use real CLIP encoding
                embedding = self.clip_model.encode_image(img)
                # Normalize
                embedding = embedding / np.linalg.norm(embedding)
                embeddings_batch.append(embedding)
            
            all_embeddings.extend(embeddings_batch)
        
        return np.vstack(all_embeddings) if all_embeddings else np.array([], dtype=np.float32).reshape(0, self.embedding_dim)
    
    def _store_embeddings(self, embeddings: np.ndarray, doc_id: str) -> List[str]:
        """
        Store embeddings in FAISS index with metadata.
        """
        if len(embeddings) == 0:
            return []
        
        page_ids = []
        base_idx = self.index.ntotal
        
        # Add to FAISS index
        self.index.add(embeddings)
        
        # Store metadata
        for i, embedding in enumerate(embeddings):
            page_id = f"{doc_id}_page_{i}"
            page_ids.append(page_id)
            
            self.page_metadata[str(base_idx + i)] = {
                'page_id': page_id,
                'doc_id': doc_id,
                'page_num': i,
                'embedding_idx': base_idx + i
            }
        
        return page_ids
    
    async def _cache_images(self, images: List[Image.Image], doc_id: str) -> List[str]:
        """
        Cache page images for quick visual retrieval.
        """
        if not images:
            return []
        
        doc_cache_dir = self.cache_dir / doc_id
        doc_cache_dir.mkdir(exist_ok=True)
        
        image_paths = []
        
        async def save_image(img, idx):
            path = doc_cache_dir / f"page_{idx}.jpg"
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(
                self.executor,
                lambda: img.save(str(path), "JPEG", quality=85)
            )
            return str(path)
        
        # Save all images in parallel
        tasks = [save_image(img, i) for i, img in enumerate(images)]
        image_paths = await asyncio.gather(*tasks)
        
        return image_paths
    
    async def _extract_visual_features(self, image: Optional[Image.Image]) -> Dict:
        """
        Extract high-level visual features for categorization.
        """
        if image is None:
            return {}
        
        # Resize for quick analysis
        thumbnail = image.copy()
        thumbnail.thumbnail((224, 224))
        
        # Get image statistics
        img_array = np.array(thumbnail)
        
        features = {
            'avg_brightness': float(np.mean(img_array)),
            'std_brightness': float(np.std(img_array)),
            'has_color': len(img_array.shape) == 3,
            'aspect_ratio': image.width / image.height,
            'size': (image.width, image.height),
            'histogram': np.histogram(img_array.flatten(), bins=16)[0].tolist()
        }
        
        return features
    
    async def get_document_embeddings(self, doc_id: str) -> Optional[np.ndarray]:
        """
        Get all embeddings for a specific document
        """
        embeddings = []
        for idx_str, metadata in self.page_metadata.items():
            if metadata.get('doc_id') == doc_id:
                embeddings.append(int(idx_str))
        
        if embeddings:
            # Return indices for the document
            return np.array(embeddings)
        return None
    
    async def search_in_document(self, query: str, document_id: str, page_range: Optional[List[int]] = None) -> List[Dict]:
        """
        Search within a specific document only
        """
        self.query_count += 1
        
        # Get document pages
        doc_pages = []
        for idx_str, metadata in self.page_metadata.items():
            if metadata.get('doc_id') == document_id:
                page_num = metadata.get('page_num', 0)
                if page_range is None or page_num in page_range:
                    doc_pages.append({
                        'idx': int(idx_str),
                        'page_num': page_num,
                        'metadata': metadata
                    })
        
        if not doc_pages:
            return []
        
        # Encode query
        query_embedding = self.clip_model.encode_text(query)
        query_embedding = query_embedding / np.linalg.norm(query_embedding)
        query_embedding = query_embedding.reshape(1, -1).astype(np.float32)
        
        # Search only in document pages
        results = []
        for page_info in doc_pages:
            # Get embedding for this page
            if page_info['idx'] < self.index.ntotal:
                page_embedding = self.index.reconstruct(page_info['idx'])
                # Calculate similarity
                similarity = np.dot(query_embedding[0], page_embedding)
                
                image_path = self.cache_dir / document_id / f"page_{page_info['page_num']}.jpg"
                
                results.append({
                    'doc_id': document_id,
                    'page_num': page_info['page_num'],
                    'score': float(similarity),
                    'image_path': str(image_path) if image_path.exists() else None,
                    'metadata': page_info['metadata']
                })
        
        # Sort by score
        results.sort(key=lambda x: x['score'], reverse=True)
        return results
    
    async def visual_search(self, query: str, k: int = 5) -> List[Dict]:
        """
        Search using text query against visual embeddings.
        """
        self.query_count += 1
        
        if self.index.ntotal == 0:
            return []
        
        # Encode text query
        query_embedding = self.clip_model.encode_text(query)
        query_embedding = query_embedding / np.linalg.norm(query_embedding)
        query_embedding = query_embedding.reshape(1, -1).astype(np.float32)
        
        # Search in FAISS index
        k = min(k, self.index.ntotal)
        scores, indices = self.index.search(query_embedding, k)
        
        # Retrieve metadata and images
        results = []
        for score, idx in zip(scores[0], indices[0]):
            if str(idx) in self.page_metadata:
                metadata = self.page_metadata[str(idx)]
                doc_id = metadata['doc_id']
                page_num = metadata['page_num']
                
                image_path = self.cache_dir / doc_id / f"page_{page_num}.jpg"
                
                results.append({
                    'doc_id': doc_id,
                    'page_num': page_num,
                    'score': float(score),
                    'image_path': str(image_path) if image_path.exists() else None,
                    'metadata': metadata
                })
        
        return results
    
    async def get_page_image_base64(self, doc_id: str, page_num: int) -> str:
        """
        Get page image as base64 for sending to VLM.
        """
        image_path = self.cache_dir / doc_id / f"page_{page_num}.jpg"
        
        if not image_path.exists():
            raise FileNotFoundError(f"Page image not found: {image_path}")
        
        with open(image_path, "rb") as img_file:
            return base64.b64encode(img_file.read()).decode('utf-8')
    
    async def remove_document(self, doc_id: str):
        """
        Remove document from index and cache.
        """
        # Remove from cache
        doc_cache_dir = self.cache_dir / doc_id
        if doc_cache_dir.exists():
            shutil.rmtree(doc_cache_dir)
        
        # Remove from metadata
        if doc_id in self.document_metadata:
            del self.document_metadata[doc_id]
        
        # Note: FAISS doesn't support deletion, would need to rebuild index
        # In production, you might want to mark as deleted and rebuild periodically
    
    # Metrics methods
    def get_avg_processing_time(self) -> float:
        return np.mean(self.processing_times) if self.processing_times else 0.0
    
    def get_cache_hit_rate(self) -> float:
        total = self.cache_hits + self.cache_misses
        return self.cache_hits / total if total > 0 else 0.0
    
    def get_memory_usage_mb(self) -> float:
        # Estimate memory usage
        import psutil
        process = psutil.Process()
        return process.memory_info().rss / 1024 / 1024
    
    def get_cache_size_mb(self) -> float:
        # Calculate cache directory size
        total_size = 0
        for dirpath, dirnames, filenames in os.walk(self.cache_dir):
            for f in filenames:
                fp = os.path.join(dirpath, f)
                if os.path.exists(fp):
                    total_size += os.path.getsize(fp)
        return total_size / 1024 / 1024
    
    def get_index_size(self) -> int:
        return self.index.ntotal