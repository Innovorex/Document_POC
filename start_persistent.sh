#!/bin/bash

# Kill any existing screen sessions
screen -S backend -X quit 2>/dev/null
screen -S frontend -X quit 2>/dev/null

# Kill any running processes
pkill -f "backend_with_db.py" 2>/dev/null
pkill -f "http.server 7100" 2>/dev/null

sleep 2

# Start backend in screen session
screen -dmS backend bash -c 'cd /home/llm/Document_POC && export BACKEND_PORT=7101 && python3 backend_with_db.py'
echo "Backend started in screen session 'backend'"

# Start frontend in screen session
screen -dmS frontend bash -c 'cd /home/llm/Document_POC/frontend_updated && python3 -m http.server 7100 --bind 0.0.0.0'
echo "Frontend started in screen session 'frontend'"

# Wait and verify
sleep 3

# Check if services are running
if screen -list | grep -q "backend"; then
    echo "✓ Backend is running in screen"
else
    echo "✗ Backend failed to start"
fi

if screen -list | grep -q "frontend"; then
    echo "✓ Frontend is running in screen"
else
    echo "✗ Frontend failed to start"
fi

echo ""
echo "To view backend logs: screen -r backend"
echo "To view frontend logs: screen -r frontend"
echo "To detach from screen: Ctrl+A then D"