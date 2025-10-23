"""
Database Manager for AI Document Library
Handles SQLite database operations for persistent document storage
"""

import sqlite3
import json
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Optional, Any
import logging

logger = logging.getLogger(__name__)

class DatabaseManager:
    def __init__(self, db_path: str = "documents.db"):
        self.db_path = db_path
        self.init_database()

    def init_database(self):
        """Initialize database with required tables"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        # Create categories table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                description TEXT,
                color TEXT,
                icon TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        # Create documents table with category relationship
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                upload_path TEXT NOT NULL,
                category_id INTEGER,
                status TEXT DEFAULT 'queued',
                page_count INTEGER DEFAULT 0,
                processing_time REAL DEFAULT 0.0,
                upload_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                metadata TEXT,
                error TEXT,
                FOREIGN KEY (category_id) REFERENCES categories (id)
            )
        ''')

        # Create document embeddings table for vector search
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS embeddings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id TEXT NOT NULL,
                page_number INTEGER,
                embedding BLOB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
            )
        ''')

        # Create indexes for better performance
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category_id)')
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status)')
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_embeddings_document ON embeddings(document_id)')

        # Insert default categories if they don't exist
        default_categories = [
            ('General', 'General documents', '#6c757d', 'bi-folder'),
            ('Technical', 'Technical documentation and guides', '#0d6efd', 'bi-gear'),
            ('Business', 'Business documents and reports', '#198754', 'bi-briefcase'),
            ('Education', 'Educational materials and courses', '#ffc107', 'bi-book'),
            ('Research', 'Research papers and studies', '#dc3545', 'bi-journal-text'),
            ('Legal', 'Legal documents and contracts', '#6f42c1', 'bi-file-text'),
            ('Financial', 'Financial reports and statements', '#20c997', 'bi-currency-dollar'),
            ('Medical', 'Medical records and reports', '#d63384', 'bi-heart-pulse')
        ]

        for name, desc, color, icon in default_categories:
            cursor.execute('''
                INSERT OR IGNORE INTO categories (name, description, color, icon)
                VALUES (?, ?, ?, ?)
            ''', (name, desc, color, icon))

        conn.commit()
        conn.close()
        logger.info(f"Database initialized at {self.db_path}")

    def add_category(self, name: str, description: str = "", color: str = "#6c757d", icon: str = "bi-folder") -> int:
        """Add a new category"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        try:
            cursor.execute('''
                INSERT INTO categories (name, description, color, icon)
                VALUES (?, ?, ?, ?)
            ''', (name, description, color, icon))
            conn.commit()
            category_id = cursor.lastrowid
            logger.info(f"Added category: {name} with ID {category_id}")
            return category_id
        except sqlite3.IntegrityError:
            # Category already exists, get its ID
            cursor.execute('SELECT id FROM categories WHERE name = ?', (name,))
            result = cursor.fetchone()
            return result[0] if result else None
        finally:
            conn.close()

    def get_categories(self) -> List[Dict[str, Any]]:
        """Get all categories with document count"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        cursor.execute('''
            SELECT
                c.id, c.name, c.description, c.color, c.icon,
                COUNT(d.id) as document_count
            FROM categories c
            LEFT JOIN documents d ON c.id = d.category_id
            GROUP BY c.id, c.name, c.description, c.color, c.icon
            ORDER BY c.name
        ''')

        categories = []
        for row in cursor.fetchall():
            categories.append({
                'id': row[0],
                'name': row[1],
                'description': row[2],
                'color': row[3],
                'icon': row[4],
                'document_count': row[5]
            })

        conn.close()
        return categories

    def get_category_id(self, category_name: str) -> Optional[int]:
        """Get category ID by name"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        cursor.execute('SELECT id FROM categories WHERE name = ?', (category_name,))
        result = cursor.fetchone()
        conn.close()

        return result[0] if result else None

    def add_document(self, doc_id: str, filename: str, upload_path: str,
                     category_name: str = "General", metadata: Dict = None) -> bool:
        """Add a new document to the database"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        try:
            # Get or create category
            category_id = self.get_category_id(category_name)
            if not category_id:
                category_id = self.add_category(category_name)

            # Insert document
            cursor.execute('''
                INSERT INTO documents
                (id, filename, upload_path, category_id, metadata, upload_time)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (
                doc_id,
                filename,
                upload_path,
                category_id,
                json.dumps(metadata) if metadata else '{}',
                datetime.now().isoformat()
            ))

            conn.commit()
            logger.info(f"Added document: {filename} in category {category_name}")
            return True
        except Exception as e:
            logger.error(f"Error adding document: {e}")
            return False
        finally:
            conn.close()

    def update_document(self, doc_id: str, **kwargs) -> bool:
        """Update document fields"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        try:
            # Build update query dynamically
            update_fields = []
            values = []

            for field, value in kwargs.items():
                if field == 'category':
                    # Handle category name to ID conversion
                    category_id = self.get_category_id(value)
                    if category_id:
                        update_fields.append('category_id = ?')
                        values.append(category_id)
                elif field == 'metadata':
                    update_fields.append('metadata = ?')
                    values.append(json.dumps(value))
                elif field in ['status', 'page_count', 'processing_time', 'error']:
                    update_fields.append(f'{field} = ?')
                    values.append(value)

            if update_fields:
                values.append(doc_id)
                query = f"UPDATE documents SET {', '.join(update_fields)} WHERE id = ?"
                cursor.execute(query, values)
                conn.commit()
                return True
            return False
        except Exception as e:
            logger.error(f"Error updating document: {e}")
            return False
        finally:
            conn.close()

    def get_documents(self, category_name: Optional[str] = None) -> List[Dict[str, Any]]:
        """Get all documents, optionally filtered by category"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        if category_name:
            cursor.execute('''
                SELECT d.*, c.name as category_name, c.color, c.icon
                FROM documents d
                JOIN categories c ON d.category_id = c.id
                WHERE c.name = ?
                ORDER BY d.upload_time DESC
            ''', (category_name,))
        else:
            cursor.execute('''
                SELECT d.*, c.name as category_name, c.color, c.icon
                FROM documents d
                JOIN categories c ON d.category_id = c.id
                ORDER BY d.upload_time DESC
            ''')

        documents = []
        for row in cursor.fetchall():
            doc = dict(row)
            # Parse metadata if it's stored as JSON string
            if doc.get('metadata'):
                try:
                    doc['metadata'] = json.loads(doc['metadata'])
                except:
                    doc['metadata'] = {}
            else:
                doc['metadata'] = {}

            # Add category info to metadata
            doc['metadata']['category'] = doc['category_name']
            doc['metadata']['category_color'] = doc['color']
            doc['metadata']['category_icon'] = doc['icon']

            # Use original filename if available in metadata
            if 'original_filename' in doc['metadata'] and doc['metadata']['original_filename']:
                doc['filename'] = doc['metadata']['original_filename']

            documents.append(doc)

        conn.close()
        return documents

    def get_document(self, doc_id: str) -> Optional[Dict[str, Any]]:
        """Get a specific document by ID"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        cursor.execute('''
            SELECT d.*, c.name as category_name, c.color, c.icon
            FROM documents d
            JOIN categories c ON d.category_id = c.id
            WHERE d.id = ?
        ''', (doc_id,))

        row = cursor.fetchone()
        conn.close()

        if row:
            doc = dict(row)
            if doc.get('metadata'):
                try:
                    doc['metadata'] = json.loads(doc['metadata'])
                except:
                    doc['metadata'] = {}
            else:
                doc['metadata'] = {}

            doc['metadata']['category'] = doc['category_name']

            # Use original filename if available in metadata
            if 'original_filename' in doc['metadata'] and doc['metadata']['original_filename']:
                doc['filename'] = doc['metadata']['original_filename']

            return doc
        return None

    def delete_document(self, doc_id: str) -> bool:
        """Delete a document from the database"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        try:
            cursor.execute('DELETE FROM documents WHERE id = ?', (doc_id,))
            conn.commit()
            return cursor.rowcount > 0
        except Exception as e:
            logger.error(f"Error deleting document: {e}")
            return False
        finally:
            conn.close()

    def check_duplicate_document(self, filename: str, file_size: int = None) -> Optional[Dict[str, Any]]:
        """Check if a document with the same filename already exists"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        # First check by filename in database
        cursor.execute('SELECT * FROM documents WHERE filename = ?', (filename,))
        db_result = cursor.fetchone()

        if db_result:
            conn.close()
            doc = dict(db_result)
            if doc.get('metadata'):
                try:
                    doc['metadata'] = json.loads(doc['metadata'])
                except:
                    doc['metadata'] = {}
            return doc

        # Also check by original_filename in metadata
        cursor.execute('SELECT * FROM documents WHERE metadata LIKE ?', (f'%"original_filename": "{filename}"%',))
        metadata_result = cursor.fetchone()

        conn.close()

        if metadata_result:
            doc = dict(metadata_result)
            if doc.get('metadata'):
                try:
                    doc['metadata'] = json.loads(doc['metadata'])
                except:
                    doc['metadata'] = {}
            return doc

        return None

    def get_statistics(self) -> Dict[str, Any]:
        """Get database statistics"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        # Total documents
        cursor.execute('SELECT COUNT(*) FROM documents')
        total_docs = cursor.fetchone()[0]

        # Documents by status
        cursor.execute('''
            SELECT status, COUNT(*) as count
            FROM documents
            GROUP BY status
        ''')
        status_counts = dict(cursor.fetchall())

        # Documents by category
        cursor.execute('''
            SELECT c.name, COUNT(d.id) as count
            FROM categories c
            LEFT JOIN documents d ON c.id = d.category_id
            GROUP BY c.name
            ORDER BY count DESC
        ''')
        category_counts = dict(cursor.fetchall())

        # Total pages
        cursor.execute('SELECT SUM(page_count) FROM documents')
        total_pages = cursor.fetchone()[0] or 0

        conn.close()

        return {
            'total_documents': total_docs,
            'total_pages': total_pages,
            'by_status': status_counts,
            'by_category': category_counts
        }

    def save_embedding(self, document_id: str, page_number: int, embedding: bytes):
        """Save document embedding for vector search"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        try:
            cursor.execute('''
                INSERT INTO embeddings (document_id, page_number, embedding)
                VALUES (?, ?, ?)
            ''', (document_id, page_number, embedding))
            conn.commit()
        except Exception as e:
            logger.error(f"Error saving embedding: {e}")
        finally:
            conn.close()

    def search_documents(self, query: str) -> List[Dict[str, Any]]:
        """Search documents by filename or metadata"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        cursor.execute('''
            SELECT d.*, c.name as category_name
            FROM documents d
            JOIN categories c ON d.category_id = c.id
            WHERE d.filename LIKE ? OR d.metadata LIKE ?
            ORDER BY d.upload_time DESC
        ''', (f'%{query}%', f'%{query}%'))

        documents = []
        for row in cursor.fetchall():
            doc = dict(row)
            if doc.get('metadata'):
                try:
                    doc['metadata'] = json.loads(doc['metadata'])
                except:
                    doc['metadata'] = {}
            doc['metadata']['category'] = doc['category_name']
            documents.append(doc)

        conn.close()
        return documents

# Example usage
if __name__ == "__main__":
    db = DatabaseManager()

    # Add a custom category
    db.add_category("Custom Reports", "Custom business reports", "#ff6b6b", "bi-file-earmark-bar-graph")

    # Get all categories
    categories = db.get_categories()
    print("Categories:", categories)

    # Add a document
    db.add_document(
        doc_id="test-123",
        filename="test.pdf",
        upload_path="/uploads/test.pdf",
        category_name="Business",
        metadata={"pages": 10, "author": "John Doe"}
    )

    # Get statistics
    stats = db.get_statistics()
    print("Statistics:", stats)