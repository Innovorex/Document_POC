#!/usr/bin/env python3
"""
Start backend with updated CORS settings for external access
"""

import os
import sys

# Set environment
os.environ['BACKEND_PORT'] = '7000'

# Add ai_library to path
sys.path.insert(0, '/home/llm/Document_POC/ai_library')

# Import and monkey-patch the main app
from backend import main

# Update CORS middleware to allow all origins
for middleware in main.app.user_middleware:
    if hasattr(middleware, 'cls'):
        if middleware.cls.__name__ == 'CORSMiddleware':
            middleware.options['allow_origins'] = ["*"]
            print("✅ CORS updated to allow all origins")
            break

# Import uvicorn and run
import uvicorn

if __name__ == "__main__":
    print("🚀 Starting AI Document Library Backend on port 7000")
    print("📊 API will be available at: http://104.251.217.92:7000")
    uvicorn.run(
        main.app,
        host="0.0.0.0",
        port=7000,
        reload=False,
        log_level="info"
    )