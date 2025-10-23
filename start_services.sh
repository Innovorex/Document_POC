#!/bin/bash

# Kill any existing backend processes
pkill -f "BACKEND_PORT=7000"
pkill -f "backend_with_db.py"
sleep 2

# Start backend service
cd /home/llm/Document_POC
export BACKEND_PORT=7000
nohup python3 backend_with_db.py > backend.log 2>&1 &
echo "Backend started with PID: $!"

# Wait for backend to start
sleep 5

# Check if backend is running
if pgrep -f "backend_with_db.py" > /dev/null; then
    echo "Backend is running successfully"
else
    echo "Backend failed to start"
    exit 1
fi

echo "Services started successfully"