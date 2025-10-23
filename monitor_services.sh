#!/bin/bash

# Monitor and restart services if they're down
LOG_FILE="/home/llm/Document_POC/monitor.log"

echo "[$(date)] Checking services..." >> $LOG_FILE

# Check backend
if ! pgrep -f "backend_with_db.py" > /dev/null; then
    echo "[$(date)] Backend is down, restarting..." >> $LOG_FILE
    cd /home/llm/Document_POC
    export BACKEND_PORT=7101
    nohup python3 backend_with_db.py > /home/llm/Document_POC/backend.log 2>&1 &
    echo "[$(date)] Backend restarted" >> $LOG_FILE
fi

# Check frontend
if ! pgrep -f "http.server 7100" > /dev/null; then
    echo "[$(date)] Frontend is down, restarting..." >> $LOG_FILE
    cd /home/llm/Document_POC/frontend_updated
    nohup python3 -m http.server 7100 --bind 0.0.0.0 > /home/llm/Document_POC/frontend.log 2>&1 &
    echo "[$(date)] Frontend restarted" >> $LOG_FILE
fi

# Check if services are accessible
if ! curl -s -o /dev/null -w "%{http_code}" http://localhost:7101/docs | grep -q "200"; then
    echo "[$(date)] Backend not responding, check logs" >> $LOG_FILE
fi

if ! curl -s -o /dev/null -w "%{http_code}" http://localhost:7100 | grep -q "200"; then
    echo "[$(date)] Frontend not responding, check logs" >> $LOG_FILE
fi