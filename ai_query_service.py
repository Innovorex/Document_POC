"""
Enhanced AI Query Service with Document Context and References
Senior AI Expert Implementation
"""

import json
from typing import List, Dict, Optional, Tuple
from datetime import datetime
import asyncio
from pathlib import Path
import PyPDF2
import re

class AIQueryService:
    """
    Advanced AI Query Service that:
    1. Searches across all documents or specific selected documents
    2. Returns responses with exact page references
    3. Provides context-aware answers
    """

    def __init__(self, db_manager, visual_processor, ai_service):
        self.db = db_manager
        self.visual_processor = visual_processor
        self.ai_service = ai_service
        self.selected_documents = []

    def set_selected_documents(self, doc_ids: List[str]):
        """Set which documents the AI should use for context"""
        self.selected_documents = doc_ids

    def clear_selection(self):
        """Clear document selection - use all documents"""
        self.selected_documents = []

    def is_casual_greeting(self, query: str) -> bool:
        """Detect if query is a casual greeting vs document-related question"""
        query_lower = query.lower().strip()

        # Simple greetings
        casual_patterns = [
            'hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening',
            'how are you', 'how do you do', 'whats up', "what's up", 'sup',
            'greetings', 'hola', 'bonjour', 'guten tag', 'namaste'
        ]

        # Check if query is just a greeting
        if query_lower in casual_patterns:
            return True

        # Check if query is very short and doesn't contain document-related keywords
        document_keywords = [
            'document', 'pdf', 'file', 'page', 'content', 'text', 'information',
            'what', 'how', 'when', 'where', 'why', 'who', 'explain', 'tell',
            'find', 'search', 'show', 'list', 'summary', 'about', 'regarding',
            'chemical', 'weather', 'education', 'economics', 'government', 'money'
        ]

        if len(query_lower) <= 5 and not any(keyword in query_lower for keyword in document_keywords):
            return True

        return False

    def generate_casual_response(self, query: str) -> str:
        """Generate appropriate response for casual greetings"""
        responses = [
            "Hello! I'm your AI document assistant. I can help you search through your documents, answer questions based on their content, or provide summaries. What would you like to know?",
            "Hi there! I'm here to help you with your documents. You can ask me questions about the content, request summaries, or search for specific information. How can I assist you today?",
            "Greetings! I'm your AI assistant for document analysis. I can search through your uploaded documents and provide answers with exact page references. What can I help you find?",
            "Hello! Ready to help you explore your document library. I can answer questions, provide summaries, or help you find specific information across all your documents. What would you like to know?"
        ]
        import random
        return random.choice(responses)

    async def extract_document_content(self, doc_path: str, max_pages: int = 10) -> List[Dict]:
        """Extract text content from PDF with page numbers"""
        pages_content = []
        try:
            with open(doc_path, 'rb') as file:
                pdf_reader = PyPDF2.PdfReader(file)
                num_pages = min(len(pdf_reader.pages), max_pages)

                for page_num in range(num_pages):
                    page = pdf_reader.pages[page_num]
                    text = page.extract_text()
                    if text.strip():
                        pages_content.append({
                            'page': page_num + 1,
                            'content': text[:2000]  # Limit content per page
                        })
        except Exception as e:
            print(f"Error extracting PDF content: {e}")

        return pages_content

    def find_relevant_passages(self, query: str, pages_content: List[Dict]) -> List[Dict]:
        """Find passages that are relevant to the query"""
        query_words = set(query.lower().split())
        relevant_passages = []

        for page_data in pages_content:
            content_lower = page_data['content'].lower()
            # Calculate relevance score
            score = sum(1 for word in query_words if word in content_lower)

            if score > 0:
                # Extract the most relevant sentence/paragraph
                sentences = page_data['content'].split('.')
                best_sentence = ""
                best_score = 0

                for sentence in sentences:
                    sent_score = sum(1 for word in query_words if word in sentence.lower())
                    if sent_score > best_score:
                        best_score = sent_score
                        best_sentence = sentence.strip()

                if best_sentence:
                    relevant_passages.append({
                        'page': page_data['page'],
                        'excerpt': best_sentence[:200] + "..." if len(best_sentence) > 200 else best_sentence,
                        'score': score
                    })

        # Sort by relevance and return top passages
        relevant_passages.sort(key=lambda x: x['score'], reverse=True)
        return relevant_passages[:5]  # Return top 5 passages

    async def query_with_references(self,
                                   query: str,
                                   mode: str = "hybrid",
                                   selected_doc_ids: Optional[List[str]] = None) -> Dict:
        """
        Process query with document references

        Args:
            query: User's question
            mode: Query mode (hybrid/specific/all)
            selected_doc_ids: Specific documents to search in

        Returns:
            Dict with response and references
        """
        # Check if this is a casual greeting first
        if self.is_casual_greeting(query):
            return {
                'response': self.generate_casual_response(query),
                'references': [],
                'mode': mode,
                'documents_searched': 0,
                'selected_documents': None,
                'query_type': 'greeting'
            }

        # Determine which documents to search
        if selected_doc_ids:
            # Use only selected documents
            documents = [self.db.get_document(doc_id) for doc_id in selected_doc_ids]
            documents = [doc for doc in documents if doc]  # Filter None values
        else:
            # Use all documents
            documents = self.db.get_documents()

        if not documents:
            return {
                'response': "No documents available to search. Please upload documents first.",
                'references': [],
                'mode': mode,
                'documents_searched': 0
            }

        # Collect references from documents (limit to first 5 documents for performance)
        all_references = []
        context_snippets = []

        # Limit documents for performance - process only first 5 documents
        limited_documents = documents[:5]

        for doc in limited_documents:
            try:
                # Extract content from PDF with timeout
                pages_content = await asyncio.wait_for(
                    self.extract_document_content(doc['upload_path'], max_pages=3),
                    timeout=2.0  # 2 second timeout per document
                )

                # Find relevant passages
                relevant_passages = self.find_relevant_passages(query, pages_content)

                # Add to references
                for passage in relevant_passages:
                    all_references.append({
                        'document_id': doc['id'],
                        'document_name': doc['filename'],
                        'category': doc.get('metadata', {}).get('category', 'Unknown'),
                        'page': passage['page'],
                        'excerpt': passage['excerpt'],
                        'relevance': passage['score']
                    })

                    # Build context for AI
                    context_snippets.append(
                        f"[{doc['filename']}, Page {passage['page']}]: {passage['excerpt']}"
                    )
            except asyncio.TimeoutError:
                print(f"Timeout extracting content from {doc['filename']}")
                continue
            except Exception as e:
                print(f"Error processing document {doc['filename']}: {e}")
                continue

        # Sort references by relevance
        all_references.sort(key=lambda x: x['relevance'], reverse=True)
        top_references = all_references[:5]  # Keep top 5 references

        # Build context for AI
        context = "\n\n".join(context_snippets[:5])

        # Create enhanced prompt with instructions for citations
        enhanced_prompt = f"""You are an AI assistant with access to a document library.
        Answer the following question based on the provided document context.
        When you use information from a document, cite it using the format [Document Name, Page X].

        Question: {query}

        Document Context:
        {context}

        Instructions:
        1. Provide a comprehensive answer based on the documents
        2. Include specific citations in format [Document Name, Page X]
        3. If information is not found in the documents, say so clearly
        4. Be precise and reference specific pages when possible
        """

        # Get AI response with context
        try:
            # Use visual processor for similarity if available
            if hasattr(self.visual_processor, 'search_similar'):
                query_embedding = self.visual_processor.get_text_embedding(query)
                similar_results = self.visual_processor.search_similar(query_embedding, k=3)
            else:
                similar_results = []

            # Check for specific query types first
            query_lower = query.lower()

            # Category count queries
            if any(phrase in query_lower for phrase in ['how many documents', 'count documents', 'number of documents']):
                # Check if asking about specific category
                categories = ['education', 'research', 'business', 'technical', 'medical', 'legal', 'financial', 'general']
                for category in categories:
                    if category in query_lower:
                        category_docs = [doc for doc in documents if doc.get('metadata', {}).get('category', '').lower() == category]
                        ai_response = f"There are {len(category_docs)} documents in the {category.title()} category:"
                        if category_docs:
                            doc_names = [doc['filename'] for doc in category_docs[:10]]
                            ai_response += f"\n- " + "\n- ".join(doc_names)
                            if len(category_docs) > 10:
                                ai_response += f"\n- and {len(category_docs) - 10} more documents"
                        else:
                            ai_response += " (No documents found in this category)"
                        break
                else:
                    # General document count
                    ai_response = f"You have {len(documents)} documents in total across all categories."

            # Simple document listing queries
            elif any(keyword in query_lower for keyword in ['list', 'what documents', 'show documents', 'available documents', 'documents do we have', 'files', 'show files', 'what files']):
                doc_list = ", ".join([doc['filename'] for doc in documents[:10]])
                if len(documents) > 10:
                    doc_list += f" and {len(documents) - 10} more"
                ai_response = f"You have {len(documents)} documents available: {doc_list}. You can ask me specific questions about their content or request summaries of particular documents."
            else:
                # For all other queries, use real AI with document context
                try:
                    ai_response = await self.generate_ai_response_with_context(
                        query, top_references, context_snippets, documents
                    )
                except Exception as e:
                    print(f"Error generating AI response: {e}")
                    # Fallback to simple response
                    if top_references:
                        ai_response = f"Based on {len(top_references)} relevant sections from your documents, I found information about '{query}'. See the detailed references below for specific content from {len(set([r['document_name'] for r in top_references]))} documents."
                    else:
                        ai_response = f"I searched through {len(documents)} documents but couldn't find specific information about '{query}'. Try using different keywords or ask about specific topics."

            # Post-process to ensure citations are properly formatted
            ai_response = self.format_citations(ai_response, top_references)

        except Exception as e:
            print(f"Error processing query: {e}")
            # Provide a fallback response
            doc_list = ", ".join([doc['filename'] for doc in documents[:5]])
            if len(documents) > 5:
                doc_list += f" and {len(documents) - 5} more"
            ai_response = f"I encountered an issue processing your query, but I can see you have {len(documents)} documents available: {doc_list}. Please try rephrasing your question or be more specific about what you'd like to know."

        return {
            'response': ai_response,
            'references': top_references,
            'mode': mode,
            'documents_searched': len(documents),
            'selected_documents': [doc['filename'] for doc in documents] if selected_doc_ids else None
        }

    async def generate_ai_response_with_context(self, query: str, references: List[Dict], context_snippets: List[str], documents: List[Dict]) -> str:
        """Generate high-quality AI response using OpenRouter API with document context"""

        # Build comprehensive context
        if references:
            context_text = "\n\n".join(context_snippets[:10])  # Top 10 most relevant excerpts
            doc_count = len(set([r['document_name'] for r in references]))

            # Create intelligent prompt based on query type
            prompt = f"""You are an expert AI assistant. Answer the user's question comprehensively using both the provided document excerpts and your knowledge.

USER QUESTION: {query}

DOCUMENT CONTEXT:
{context_text}

INSTRUCTIONS:
1. Provide a comprehensive, detailed answer that fully addresses the user's question
2. Use information from the documents where available and cite with [document name, page X]
3. Supplement with additional relevant information to give a complete answer
4. If the documents provide examples or specific details, integrate them naturally
5. Structure your response clearly with proper explanations
6. Be thorough and educational - give the user exactly what they're asking for
7. Always cite document sources when using their content
8. Don't limit yourself to only what's in the documents - provide a complete answer

Available documents context: {doc_count} documents with relevant information found.

Provide a comprehensive, expert-level response:"""

        else:
            # No relevant context found
            doc_list = ", ".join([doc['filename'] for doc in documents[:10]])
            if len(documents) > 10:
                doc_list += f" and {len(documents) - 10} more"

            prompt = f"""You are an expert AI assistant helping with a document library search.

USER QUESTION: {query}

AVAILABLE DOCUMENTS: {doc_list}

The user asked about "{query}" but no directly relevant content was found in the documents.

Please provide a helpful response that:
1. Acknowledges that no direct matches were found
2. Suggests alternative search approaches
3. Offers to help with related topics that might be in the documents
4. Maintains a helpful, professional tone

Response:"""

        # Call OpenRouter API
        try:
            response_data = await self.ai_service.answer_query_with_vision(
                prompt,
                context=[{"text": context_text if references else "No relevant context found"}],
                mode="power"  # Use better model for higher quality
            )

            if isinstance(response_data, dict):
                return response_data.get('answer', response_data.get('response', str(response_data)))
            else:
                return str(response_data)

        except Exception as e:
            print(f"OpenRouter API error: {e}")
            # Enhanced fallback response
            if references:
                return f"Based on {len(references)} relevant sections from your documents about '{query}', I found information across {len(set([r['document_name'] for r in references]))} documents. Please see the detailed references below for specific page numbers and excerpts."
            else:
                return f"I searched through your document library but couldn't find specific information about '{query}'. Try using different keywords, ask about specific document topics, or request to see what documents are available."

    def format_citations(self, response: str, references: List[Dict]) -> str:
        """Ensure citations in response match our reference format"""
        # Add citation numbers to references
        for i, ref in enumerate(references, 1):
            # Look for mentions of the document in the response
            doc_name_simplified = ref['document_name'].replace('.pdf', '')
            if doc_name_simplified.lower() in response.lower():
                # Add superscript reference number
                response = response.replace(
                    ref['document_name'],
                    f"{ref['document_name']}[{i}]"
                )

        # Add references section if we have citations
        if references:
            response += "\n\n**References:**\n"
            for i, ref in enumerate(references, 1):
                response += f"[{i}] {ref['document_name']}, Page {ref['page']}: \"{ref['excerpt'][:100]}...\"\n"

        return response

    async def get_document_summary(self, doc_id: str) -> Dict:
        """Get AI-generated summary of a specific document"""
        doc = self.db.get_document(doc_id)
        if not doc:
            return {'error': 'Document not found'}

        # Extract first few pages for summary
        pages_content = await self.extract_document_content(doc['upload_path'], max_pages=5)

        # Combine content
        full_content = "\n".join([f"Page {p['page']}: {p['content'][:500]}" for p in pages_content])

        # Generate summary
        summary_prompt = f"""Please provide a comprehensive summary of this document:

        Document: {doc['filename']}
        Category: {doc.get('metadata', {}).get('category', 'Unknown')}

        Content:
        {full_content}

        Provide:
        1. Main topic/purpose
        2. Key points (3-5 bullet points)
        3. Important findings or conclusions
        4. Relevance and applications
        """

        try:
            summary_data = await self.ai_service.answer_query_with_vision(
                summary_prompt,
                context=[{"text": f"Document: {doc['filename']}"}],
                mode="simple"
            )
            summary = summary_data.get('answer', summary_data.get('response', str(summary_data)))
        except:
            summary = f"Summary of {doc['filename']}: This document contains {doc.get('metadata', {}).get('page_count', 'unknown')} pages of content in the {doc.get('metadata', {}).get('category', 'general')} category."

        return {
            'document_id': doc_id,
            'document_name': doc['filename'],
            'summary': summary,
            'page_count': doc.get('page_count', 0),
            'category': doc.get('metadata', {}).get('category', 'Unknown')
        }

    def search_across_documents(self, query: str, doc_ids: Optional[List[str]] = None) -> List[Dict]:
        """Search for query across multiple documents"""
        if doc_ids:
            documents = [self.db.get_document(doc_id) for doc_id in doc_ids]
            documents = [doc for doc in documents if doc]
        else:
            documents = self.db.get_documents()

        results = []
        for doc in documents:
            # Simple text search in metadata and filename
            if query.lower() in doc['filename'].lower():
                results.append({
                    'document_id': doc['id'],
                    'document_name': doc['filename'],
                    'match_type': 'filename',
                    'category': doc.get('metadata', {}).get('category', 'Unknown')
                })

        return results