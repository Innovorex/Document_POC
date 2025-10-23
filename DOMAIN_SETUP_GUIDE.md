# Domain Setup Guide for AI Document Library

## Overview
This guide will help you set up your AI Document Library on custom domains:
- **Frontend**: scan.innovorex.co.in
- **Backend**: backendscan.innovorex.co.in

## Prerequisites

### 1. DNS Configuration
Before starting, ensure your DNS records are configured correctly:

```
Type    Name                    Value               TTL
A       scan                    104.251.217.92      300
A       backendscan             104.251.217.92      300
```

You can verify DNS propagation using:
```bash
nslookup scan.innovorex.co.in
nslookup backendscan.innovorex.co.in
```

### 2. Server Requirements
- Ubuntu/Debian based server
- Sudo/root access
- Ports 80 and 443 open in firewall

## Installation Steps

### Step 1: Install Required Software

```bash
# Update system
sudo apt-get update

# Install Nginx
sudo apt-get install -y nginx

# Install Certbot for SSL
sudo apt-get install -y certbot python3-certbot-nginx
```

### Step 2: Setup Nginx Configurations

The configurations are already created in `/home/llm/Document_POC/nginx_configs/`

```bash
# Copy configurations
sudo cp /home/llm/Document_POC/nginx_configs/scan.innovorex.co.in.conf /etc/nginx/sites-available/
sudo cp /home/llm/Document_POC/nginx_configs/backendscan.innovorex.co.in.conf /etc/nginx/sites-available/

# Enable sites
sudo ln -sf /etc/nginx/sites-available/scan.innovorex.co.in.conf /etc/nginx/sites-enabled/
sudo ln -sf /etc/nginx/sites-available/backendscan.innovorex.co.in.conf /etc/nginx/sites-enabled/

# Test configuration
sudo nginx -t

# If test passes, reload Nginx
sudo systemctl reload nginx
```

### Step 3: Obtain SSL Certificates

```bash
# For frontend domain
sudo certbot --nginx -d scan.innovorex.co.in

# For backend domain
sudo certbot --nginx -d backendscan.innovorex.co.in
```

Follow the prompts to complete certificate installation.

### Step 4: Update Frontend JavaScript

The frontend JavaScript needs to point to the backend domain:

```bash
# Update the API URL in enhanced-app.js
sed -i "s|const API_URL = .*|const API_URL = 'https://backendscan.innovorex.co.in';|g" /home/llm/Document_POC/frontend_updated/js/enhanced-app.js
sed -i "s|ws = new WebSocket.*|ws = new WebSocket('wss://backendscan.innovorex.co.in/ws');|g" /home/llm/Document_POC/frontend_updated/js/enhanced-app.js
```

### Step 5: Create Systemd Services (Optional but Recommended)

Create services for automatic startup and management:

#### Backend Service
```bash
sudo nano /etc/systemd/system/ai-library-backend.service
```

Add:
```ini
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

[Install]
WantedBy=multi-user.target
```

#### Frontend Service
```bash
sudo nano /etc/systemd/system/ai-library-frontend.service
```

Add:
```ini
[Unit]
Description=AI Document Library Frontend
After=network.target

[Service]
Type=simple
User=llm
WorkingDirectory=/home/llm/Document_POC/frontend_updated
ExecStart=/usr/bin/python3 -m http.server 7001 --bind 0.0.0.0
Restart=always

[Install]
WantedBy=multi-user.target
```

Enable and start services:
```bash
sudo systemctl daemon-reload
sudo systemctl enable ai-library-backend ai-library-frontend
sudo systemctl start ai-library-backend ai-library-frontend
```

### Step 6: Configure Firewall

```bash
# Allow HTTP and HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw reload
```

## Verification

### Check Services Status
```bash
# Check Nginx
sudo systemctl status nginx

# Check backend
sudo systemctl status ai-library-backend

# Check frontend
sudo systemctl status ai-library-frontend
```

### Test Endpoints
```bash
# Test frontend
curl -I https://scan.innovorex.co.in

# Test backend API
curl https://backendscan.innovorex.co.in/health

# Test WebSocket
wscat -c wss://backendscan.innovorex.co.in/ws
```

## Troubleshooting

### Check Logs
```bash
# Nginx logs
sudo tail -f /var/log/nginx/error.log
sudo tail -f /var/log/nginx/scan.innovorex.co.in.error.log
sudo tail -f /var/log/nginx/backendscan.innovorex.co.in.error.log

# Service logs
sudo journalctl -u ai-library-backend -f
sudo journalctl -u ai-library-frontend -f
```

### Common Issues

1. **502 Bad Gateway**: Backend service not running
   - Solution: `sudo systemctl restart ai-library-backend`

2. **CORS Errors**: Cross-origin issues
   - Check Nginx CORS headers in backend configuration
   - Ensure frontend JS uses HTTPS URLs

3. **WebSocket Connection Failed**: WS upgrade not working
   - Check Nginx WebSocket configuration
   - Verify `/ws` location block is present

4. **SSL Certificate Issues**:
   - Ensure DNS is properly configured
   - Wait for DNS propagation (can take up to 48 hours)
   - Check certificate status: `sudo certbot certificates`

## Automatic SSL Renewal

Certbot automatically sets up renewal. Test with:
```bash
sudo certbot renew --dry-run
```

## Monitoring

### Set up monitoring (optional)
```bash
# Install monitoring tools
sudo apt-get install -y htop iftop

# Monitor resources
htop  # CPU and memory
iftop  # Network traffic
```

## Backup

Regular backups recommended:
```bash
# Backup script
cat > ~/backup_ai_library.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/home/llm/backups/$(date +%Y%m%d)"
mkdir -p $BACKUP_DIR
cp -r /home/llm/Document_POC/ai_library/uploads $BACKUP_DIR/
cp -r /home/llm/Document_POC/ai_library/cache $BACKUP_DIR/
tar -czf $BACKUP_DIR/ai_library_backup.tar.gz $BACKUP_DIR/
echo "Backup completed: $BACKUP_DIR"
EOF

chmod +x ~/backup_ai_library.sh

# Add to crontab for daily backups
(crontab -l 2>/dev/null; echo "0 2 * * * ~/backup_ai_library.sh") | crontab -
```

## Support

For issues or questions:
- Check service status first
- Review log files
- Ensure all dependencies are installed
- Verify DNS configuration

---

**Your AI Document Library should now be accessible at:**
- 🌐 Frontend: https://scan.innovorex.co.in
- 📊 Backend: https://backendscan.innovorex.co.in
- 📚 API Docs: https://backendscan.innovorex.co.in/docs