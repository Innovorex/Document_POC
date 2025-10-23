#!/usr/bin/env python3
"""
Migrate existing uploaded documents to the database
"""

import os
import sys
from pathlib import Path
sys.path.append('/home/llm/Document_POC')

from database_manager import DatabaseManager

# Initialize database
db = DatabaseManager('/home/llm/Document_POC/documents.db')

# Get all uploaded PDFs
uploads_dir = Path('/home/llm/Document_POC/ai_library/uploads')

if uploads_dir.exists():
    for pdf_file in uploads_dir.glob('*.pdf'):
        doc_id = pdf_file.stem  # Get filename without extension

        # Try to determine original filename (for now use doc_id)
        # In production, you might want to read this from a metadata file
        filename = f"document_{doc_id[:8]}.pdf"

        print(f"Migrating: {pdf_file.name}")

        # Add to database
        success = db.add_document(
            doc_id=doc_id,
            filename=filename,
            upload_path=str(pdf_file),
            category_name="General",  # Default category for existing files
            metadata={
                'migrated': True,
                'original_path': str(pdf_file)
            }
        )

        if success:
            print(f"  ✓ Added to database: {filename}")
        else:
            print(f"  ✗ Failed to add: {filename}")

# Show statistics
stats = db.get_statistics()
print("\nDatabase Statistics:")
print(f"  Total documents: {stats['total_documents']}")
print(f"  By category: {stats['by_category']}")

# Show all documents
documents = db.get_documents()
print(f"\nDocuments in database: {len(documents)}")
for doc in documents:
    print(f"  - {doc['filename']} ({doc['metadata'].get('category', 'Unknown')})")