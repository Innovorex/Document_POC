#!/bin/bash
echo "Llm@123" | sudo -S systemctl restart nginx
echo "Nginx restarted at $(date)"