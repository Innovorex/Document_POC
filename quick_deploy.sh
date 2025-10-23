#!/bin/bash

# Quick Domain Deployment Script
# Run with: sudo bash quick_deploy.sh

echo "======================================"
echo "AI Document Library - Quick Deployment"
echo "======================================"
echo ""

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    echo "Please run with sudo: sudo bash quick_deploy.sh"
    exit 1
fi

echo "📦 Installing Nginx..."
apt-get update && apt-get install -y nginx certbot python3-certbot-nginx

echo "📝 Setting up Nginx configs..."
cp /home/llm/Document_POC/nginx_configs/*.conf /etc/nginx/sites-available/
ln -sf /etc/nginx/sites-available/scan.innovorex.co.in.conf /etc/nginx/sites-enabled/
ln -sf /etc/nginx/sites-available/backendscan.innovorex.co.in.conf /etc/nginx/sites-enabled/

echo "🔍 Testing Nginx..."
nginx -t && systemctl reload nginx

echo "🔒 Getting SSL certificates..."
certbot --nginx -d scan.innovorex.co.in --non-interactive --agree-tos --email admin@innovorex.co.in
certbot --nginx -d backendscan.innovorex.co.in --non-interactive --agree-tos --email admin@innovorex.co.in

echo "🚀 Creating systemd services..."

# Backend service
cat > /etc/systemd/system/ai-library-backend.service <<EOF
[Unit]
Description=AI Document Library Backend
After=network.target

[Service]
Type=simple
User=llm
WorkingDirectory=/home/llm/Document_POC/ai_library
Environment="PATH=/home/llm/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
Environment="BACKEND_PORT=7000"
ExecStart=/usr/bin/python3 /home/llm/Document_POC/backend_main_cors.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

# Frontend service
cat > /etc/systemd/system/ai-library-frontend.service <<EOF
[Unit]
Description=AI Document Library Frontend
After=network.target

[Service]
Type=simple
User=llm
WorkingDirectory=/home/llm/Document_POC/frontend_updated
ExecStart=/usr/bin/python3 -m http.server 7001 --bind 0.0.0.0
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable ai-library-backend ai-library-frontend
systemctl restart ai-library-backend ai-library-frontend

echo ""
echo "✅ DEPLOYMENT COMPLETE!"
echo ""
echo "Your AI Document Library is available at:"
echo "  🌐 Frontend: https://scan.innovorex.co.in"
echo "  📊 Backend: https://backendscan.innovorex.co.in"
echo ""
echo "Check status with:"
echo "  systemctl status ai-library-backend"
echo "  systemctl status ai-library-frontend"