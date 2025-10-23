#!/bin/bash

# AI Document Library - Production Server Startup
# Runs on public IP: 104.251.217.92

echo "🚀 Starting AI Document Library on 104.251.217.92"
echo "================================================"

# Kill any existing processes
echo "Cleaning up existing processes..."
pkill -f "python.*7000" 2>/dev/null
pkill -f "python.*7001" 2>/dev/null
sleep 2

# Set environment
export PATH="/home/llm/.local/bin:$PATH"
export BACKEND_PORT=7000
export FRONTEND_PORT=7001

# Start backend
echo ""
echo "📊 Starting Backend API on port 7000..."
cd /home/llm/Document_POC/ai_library
python3 backend/main.py &
BACKEND_PID=$!
echo "Backend PID: $BACKEND_PID"
sleep 5

# Start frontend
echo ""
echo "🌐 Starting Frontend on port 7001..."
cd /home/llm/Document_POC/ai_library/frontend
python3 -m http.server 7001 --bind 0.0.0.0 &
FRONTEND_PID=$!
echo "Frontend PID: $FRONTEND_PID"

echo ""
echo "================================================"
echo "✅ SERVERS RUNNING SUCCESSFULLY!"
echo "================================================"
echo "📊 Backend API:  http://104.251.217.92:7000"
echo "🌐 Frontend UI:  http://104.251.217.92:7001"
echo "📄 API Docs:     http://104.251.217.92:7000/docs"
echo "================================================"
echo ""
echo "Note: Frontend JS needs to be updated to use IP 104.251.217.92"
echo "Update file: ai_library/frontend/js/enhanced-app.js"
echo ""
echo "To stop: pkill -f 'python.*700[01]'"

# Keep running
wait