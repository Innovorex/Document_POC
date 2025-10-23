#!/bin/bash

# Setup script for scan.innovorex.co.in and backendscan.innovorex.co.in
# This script needs to be run with sudo privileges

echo "==========================================="
echo "AI Document Library - Domain Setup Script"
echo "==========================================="
echo ""
echo "Domains to configure:"
echo "  - Frontend: scan.innovorex.co.in"
echo "  - Backend: backendscan.innovorex.co.in"
echo ""

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    echo "❌ Please run this script with sudo"
    echo "Usage: sudo bash setup_domains.sh"
    exit 1
fi

# Step 1: Install Nginx if not installed
echo "📦 Step 1: Installing Nginx..."
if ! command -v nginx &> /dev/null; then
    apt-get update
    apt-get install -y nginx
    echo "✅ Nginx installed"
else
    echo "✅ Nginx already installed"
fi

# Step 2: Install Certbot for SSL
echo ""
echo "📦 Step 2: Installing Certbot..."
if ! command -v certbot &> /dev/null; then
    apt-get install -y certbot python3-certbot-nginx
    echo "✅ Certbot installed"
else
    echo "✅ Certbot already installed"
fi

# Step 3: Copy Nginx configurations
echo ""
echo "📝 Step 3: Setting up Nginx configurations..."
cp /home/llm/Document_POC/nginx_configs/scan.innovorex.co.in.conf /etc/nginx/sites-available/
cp /home/llm/Document_POC/nginx_configs/backendscan.innovorex.co.in.conf /etc/nginx/sites-available/

# Create symbolic links to enable sites
ln -sf /etc/nginx/sites-available/scan.innovorex.co.in.conf /etc/nginx/sites-enabled/
ln -sf /etc/nginx/sites-available/backendscan.innovorex.co.in.conf /etc/nginx/sites-enabled/

echo "✅ Nginx configurations copied"

# Step 4: Test Nginx configuration
echo ""
echo "🔍 Step 4: Testing Nginx configuration..."
nginx -t

if [ $? -eq 0 ]; then
    echo "✅ Nginx configuration is valid"
else
    echo "❌ Nginx configuration has errors. Please fix them before continuing."
    exit 1
fi

# Step 5: Obtain SSL certificates
echo ""
echo "🔒 Step 5: Obtaining SSL certificates..."
echo "Note: Make sure your DNS records are pointing to this server's IP (104.251.217.92)"
echo ""

# Get certificates for both domains
certbot certonly --nginx -d scan.innovorex.co.in --non-interactive --agree-tos --email admin@innovorex.co.in
certbot certonly --nginx -d backendscan.innovorex.co.in --non-interactive --agree-tos --email admin@innovorex.co.in

# Step 6: Reload Nginx
echo ""
echo "🔄 Step 6: Reloading Nginx..."
systemctl reload nginx
echo "✅ Nginx reloaded"

# Step 7: Update frontend JavaScript
echo ""
echo "📝 Step 7: Updating frontend JavaScript..."
# Copy the domain-configured JS file
cp /home/llm/Document_POC/frontend_updated/js/enhanced-app-domain.js /home/llm/Document_POC/frontend_updated/js/enhanced-app.js
echo "✅ Frontend JavaScript updated to use backendscan.innovorex.co.in"

# Step 8: Create systemd services for permanent running
echo ""
echo "🔧 Step 8: Creating systemd services..."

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
ExecStart=/usr/bin/python3 backend/main.py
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

# Enable and start services
systemctl daemon-reload
systemctl enable ai-library-backend.service
systemctl enable ai-library-frontend.service
systemctl restart ai-library-backend.service
systemctl restart ai-library-frontend.service

echo "✅ Systemd services created and started"

# Step 9: Setup auto-renewal for SSL certificates
echo ""
echo "🔄 Step 9: Setting up auto-renewal for SSL certificates..."
(crontab -l 2>/dev/null; echo "0 0,12 * * * certbot renew --quiet && systemctl reload nginx") | crontab -
echo "✅ Auto-renewal configured"

echo ""
echo "==========================================="
echo "✅ SETUP COMPLETE!"
echo "==========================================="
echo ""
echo "Your AI Document Library is now available at:"
echo "  🌐 Frontend: https://scan.innovorex.co.in"
echo "  📊 Backend API: https://backendscan.innovorex.co.in"
echo "  📚 API Docs: https://backendscan.innovorex.co.in/docs"
echo ""
echo "Services Status:"
systemctl status ai-library-backend --no-pager | head -n 5
echo ""
systemctl status ai-library-frontend --no-pager | head -n 5
echo ""
echo "To check logs:"
echo "  Backend: journalctl -u ai-library-backend -f"
echo "  Frontend: journalctl -u ai-library-frontend -f"
echo "  Nginx: tail -f /var/log/nginx/*.log"
echo ""