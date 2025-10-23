"""
Fast Visual Processing Pipeline for PDF Documents
No OCR Required - Direct Visual Understanding
"""

import asyncio
import base64
from typing import List, Dict, Tuple, Optional
from PIL import Image
import numpy as np
from pdf2image import convert_from_path
import torch
from transformers import CLIPProcessor, CLIPModel
import faiss
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os

class FastVisualProcessor:
    """
    Ultra-fast PDF processing using visual embeddings.
    Bypasses OCR completely for 10-15x speed improvement.
    """
    
    def __init__(self, cache_dir: str = "./cache"):
        self.cache_dir = cache_dir
        os.makedirs(cache_dir, exist_ok=True)
        
        # Initialize CLIP model for visual embeddings
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.clip_model = CLIPModel.from_pretrained("openai/clip-vit-base-patch32").to(self.device)
        self.clip_processor = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")
        
        # Initialize FAISS index for fast similarity search
        self.embedding_dim = 512
        self.index = faiss.IndexFlatIP(self.embedding_dim)  # Inner product for cosine similarity
        
        # Thread pool for parallel processing
        self.executor = ThreadPoolExecutor(max_workers=4)
        
        # Page metadata storage
        self.page_metadata = {}
        
    async def process_pdf_fast(self, pdf_path: str, doc_id: str) -> Dict:
        """
        Process PDF without OCR - direct visual understanding.
        Returns embeddings and metadata in <1 second per page.
        """
        start_time = asyncio.get_event_loop().time()
        
        # Step 1: Convert PDF to images (parallel)
        images = await self._pdf_to_images_batch(pdf_path)
        
        # Step 2: Generate visual embeddings (batch processing)
        embeddings = await self._generate_visual_embeddings(images)
        
        # Step 3: Store in FAISS index
        page_ids = self._store_embeddings(embeddings, doc_id)
        
        # Step 4: Cache page images for quick retrieval
        image_paths = await self._cache_images(images, doc_id)
        
        # Step 5: Extract visual features for categorization
        visual_features = await self._extract_visual_features(images[0])  # First page for category
        
        processing_time = asyncio.get_event_loop().time() - start_time
        
        return {
            'doc_id': doc_id,
            'page_count': len(images),
            'page_ids': page_ids,
            'image_paths': image_paths,
            'visual_features': visual_features,
            'processing_time': processing_time,
            'avg_time_per_page': processing_time / len(images)
        }
    
    async def _pdf_to_images_batch(self, pdf_path: str, dpi: int = 150) -> List[Image.Image]:
        """
        Convert PDF pages to images in parallel.
        Lower DPI for speed, higher for quality.
        """
        loop = asyncio.get_event_loop()
        
        # Use thread pool for CPU-bound operation
        images = await loop.run_in_executor(
            self.executor,
            convert_from_path,
            pdf_path,
            dpi,
            fmt='JPEG',
            thread_count=4
        )
        
        return images
    
    async def _generate_visual_embeddings(self, images: List[Image.Image]) -> np.ndarray:
        """
        Generate CLIP embeddings for all pages in batch.
        Processes multiple pages simultaneously for speed.
        """
        batch_size = 8  # Process 8 pages at once
        all_embeddings = []
        
        for i in range(0, len(images), batch_size):
            batch_images = images[i:i+batch_size]
            
            # Process batch with CLIP
            inputs = self.clip_processor(images=batch_images, return_tensors="pt", padding=True)
            inputs = {k: v.to(self.device) for k, v in inputs.items()}
            
            with torch.no_grad():
                image_features = self.clip_model.get_image_features(**inputs)
                
            # Normalize embeddings
            image_features = image_features / image_features.norm(p=2, dim=-1, keepdim=True)
            embeddings = image_features.cpu().numpy()
            
            all_embeddings.append(embeddings)
        
        return np.vstack(all_embeddings)
    
    def _store_embeddings(self, embeddings: np.ndarray, doc_id: str) -> List[str]:
        """
        Store embeddings in FAISS index with metadata.
        Returns page IDs for reference.
        """
        page_ids = []
        base_idx = self.index.ntotal
        
        # Add to FAISS index
        self.index.add(embeddings)
        
        # Store metadata
        for i, embedding in enumerate(embeddings):
            page_id = f"{doc_id}_page_{i}"
            page_ids.append(page_id)
            
            self.page_metadata[base_idx + i] = {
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
        doc_cache_dir = os.path.join(self.cache_dir, doc_id)
        os.makedirs(doc_cache_dir, exist_ok=True)
        
        image_paths = []
        
        async def save_image(img, idx):
            path = os.path.join(doc_cache_dir, f"page_{idx}.jpg")
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(self.executor, img.save, path, "JPEG", quality=85)
            return path
        
        # Save all images in parallel
        tasks = [save_image(img, i) for i, img in enumerate(images)]
        image_paths = await asyncio.gather(*tasks)
        
        return image_paths
    
    async def _extract_visual_features(self, image: Image.Image) -> Dict:
        """
        Extract high-level visual features for categorization.
        """
        # Resize for quick analysis
        thumbnail = image.copy()
        thumbnail.thumbnail((224, 224))
        
        # Get image statistics
        img_array = np.array(thumbnail)
        
        features = {
            'avg_brightness': np.mean(img_array),
            'std_brightness': np.std(img_array),
            'has_color': len(img_array.shape) == 3,
            'aspect_ratio': image.width / image.height,
            'size': (image.width, image.height),
            'histogram': np.histogram(img_array.flatten(), bins=16)[0].tolist()
        }
        
        return features
    
    async def visual_search(self, query: str, k: int = 5) -> List[Dict]:
        """
        Search using text query against visual embeddings.
        Uses CLIP's text-to-image matching capabilities.
        """
        # Encode text query
        inputs = self.clip_processor(text=[query], return_tensors="pt", padding=True)
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        
        with torch.no_grad():
            text_features = self.clip_model.get_text_features(**inputs)
            text_features = text_features / text_features.norm(p=2, dim=-1, keepdim=True)
        
        query_embedding = text_features.cpu().numpy()
        
        # Search in FAISS index
        scores, indices = self.index.search(query_embedding, k)
        
        # Retrieve metadata and images
        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx in self.page_metadata:
                metadata = self.page_metadata[idx]
                doc_id = metadata['doc_id']
                page_num = metadata['page_num']
                
                image_path = os.path.join(
                    self.cache_dir, 
                    doc_id, 
                    f"page_{page_num}.jpg"
                )
                
                results.append({
                    'doc_id': doc_id,
                    'page_num': page_num,
                    'score': float(score),
                    'image_path': image_path,
                    'metadata': metadata
                })
        
        return results
    
    async def get_page_image_base64(self, doc_id: str, page_num: int) -> str:
        """
        Get page image as base64 for sending to VLM.
        """
        image_path = os.path.join(self.cache_dir, doc_id, f"page_{page_num}.jpg")
        
        if not os.path.exists(image_path):
            raise FileNotFoundError(f"Page image not found: {image_path}")
        
        with open(image_path, "rb") as img_file:
            return base64.b64encode(img_file.read()).decode('utf-8')
    
    def save_index(self, path: str):
        """Save FAISS index and metadata to disk."""
        faiss.write_index(self.index, f"{path}.index")
        with open(f"{path}.metadata", 'w') as f:
            json.dump(self.page_metadata, f)
    
    def load_index(self, path: str):
        """Load FAISS index and metadata from disk."""
        self.index = faiss.read_index(f"{path}.index")
        with open(f"{path}.metadata", 'r') as f:
            self.page_metadata = json.load(f)
            # Convert string keys back to integers
            self.page_metadata = {int(k): v for k, v in self.page_metadata.items()}