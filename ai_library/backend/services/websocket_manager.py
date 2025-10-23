"""
WebSocket Manager for real-time updates
"""

from typing import List, Dict, Set
from fastapi import WebSocket
import json
import asyncio


class WebSocketManager:
    """
    Manages WebSocket connections for real-time updates
    """
    
    def __init__(self):
        # Active connections
        self.active_connections: List[WebSocket] = []
        
        # Subscriptions: doc_id -> set of websockets
        self.subscriptions: Dict[str, Set[WebSocket]] = {}
        
        # Connection metadata
        self.connection_metadata: Dict[WebSocket, Dict] = {}
    
    async def connect(self, websocket: WebSocket):
        """Accept and track a new WebSocket connection"""
        await websocket.accept()
        self.active_connections.append(websocket)
        self.connection_metadata[websocket] = {
            "connected_at": asyncio.get_event_loop().time(),
            "subscriptions": set()
        }
        print(f"✅ WebSocket connected. Total connections: {len(self.active_connections)}")
    
    async def disconnect(self, websocket: WebSocket):
        """Remove a WebSocket connection"""
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        
        # Remove from all subscriptions
        for doc_id, subscribers in self.subscriptions.items():
            if websocket in subscribers:
                subscribers.remove(websocket)
        
        # Remove metadata
        if websocket in self.connection_metadata:
            del self.connection_metadata[websocket]
        
        print(f"❌ WebSocket disconnected. Total connections: {len(self.active_connections)}")
    
    async def subscribe(self, websocket: WebSocket, doc_id: str):
        """Subscribe a WebSocket to document updates"""
        if doc_id not in self.subscriptions:
            self.subscriptions[doc_id] = set()
        
        self.subscriptions[doc_id].add(websocket)
        
        if websocket in self.connection_metadata:
            self.connection_metadata[websocket]["subscriptions"].add(doc_id)
        
        await websocket.send_json({
            "type": "subscription_confirmed",
            "doc_id": doc_id
        })
    
    async def unsubscribe(self, websocket: WebSocket, doc_id: str):
        """Unsubscribe a WebSocket from document updates"""
        if doc_id in self.subscriptions and websocket in self.subscriptions[doc_id]:
            self.subscriptions[doc_id].remove(websocket)
            
            if not self.subscriptions[doc_id]:
                del self.subscriptions[doc_id]
        
        if websocket in self.connection_metadata:
            self.connection_metadata[websocket]["subscriptions"].discard(doc_id)
    
    async def send_personal_message(self, message: Dict, websocket: WebSocket):
        """Send a message to a specific WebSocket"""
        try:
            await websocket.send_json(message)
        except Exception as e:
            print(f"Error sending message to WebSocket: {e}")
            await self.disconnect(websocket)
    
    async def broadcast(self, message: Dict):
        """Broadcast a message to all connected WebSockets"""
        disconnected = []
        
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception as e:
                print(f"Error broadcasting to WebSocket: {e}")
                disconnected.append(connection)
        
        # Clean up disconnected sockets
        for conn in disconnected:
            await self.disconnect(conn)
    
    async def broadcast_to_subscribers(self, doc_id: str, message: Dict):
        """Broadcast a message to subscribers of a specific document"""
        if doc_id not in self.subscriptions:
            return
        
        disconnected = []
        
        for connection in self.subscriptions[doc_id]:
            try:
                await connection.send_json(message)
            except Exception as e:
                print(f"Error sending to subscriber: {e}")
                disconnected.append(connection)
        
        # Clean up disconnected sockets
        for conn in disconnected:
            await self.disconnect(conn)
    
    def active_connections_count(self) -> int:
        """Get count of active connections"""
        return len(self.active_connections)
    
    def get_connection_info(self) -> List[Dict]:
        """Get information about all active connections"""
        info = []
        for ws, metadata in self.connection_metadata.items():
            info.append({
                "connected_at": metadata["connected_at"],
                "subscriptions": list(metadata["subscriptions"])
            })
        return info