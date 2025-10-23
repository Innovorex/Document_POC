#!/bin/bash

# Wait for network to be ready
sleep 10

LOG_FILE="/home/llm/Document_POC/startup.log"

# Check if backend screen session exists
if ! screen -list | grep -q "\.backend"; then
    screen -dmS backend bash -c 'cd /home/llm/Document_POC && export BACKEND_PORT=7101 && python3 backend_with_db.py'
    echo "[$(date)] Backend service started in screen" >> $LOG_FILE
else
    echo "[$(date)] Backend screen session already exists" >> $LOG_FILE
fi

# Check if frontend screen session exists
if ! screen -list | grep -q "\.frontend"; then
    screen -dmS frontend bash -c 'cd /home/llm/Document_POC/frontend_updated && python3 -m http.server 7100 --bind 0.0.0.0'
    echo "[$(date)] Frontend service started in screen" >> $LOG_FILE
else
    echo "[$(date)] Frontend screen session already exists" >> $LOG_FILE
fi

echo "[$(date)] Startup complete" >> $LOG_FILE