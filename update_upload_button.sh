#!/bin/bash

# Script to move upload button from top bar to beside Document Library heading

# Copy the original file
cp /home/llm/Document_POC/ai_library/frontend/enhanced.html /home/llm/Document_POC/frontend_updated/enhanced.html

# Remove upload button from top bar (comment it out)
sed -i '822,824s/^/<!-- MOVED TO DOCUMENT LIBRARY SECTION: /' /home/llm/Document_POC/frontend_updated/enhanced.html
sed -i '822,824s/$/ -->/' /home/llm/Document_POC/frontend_updated/enhanced.html

# Update the Document Library section to include upload button
# Replace the heading section with new layout that includes upload button
sed -i '961,964s|<div class="mb-3 d-flex justify-content-between align-items-center">.*<h5>.*<i class="bi bi-collection text-primary"></i> Document Library.*</h5>|<div class="mb-3 d-flex justify-content-between align-items-center">\
                        <div class="d-flex align-items-center gap-3">\
                            <h5 class="mb-0">\
                                <i class="bi bi-collection text-primary"></i> Document Library\
                            </h5>\
                            <button class="btn btn-primary btn-sm" onclick="showUploadModal()">\
                                <i class="bi bi-cloud-upload"></i> Upload PDF\
                            </button>\
                        </div>|' /home/llm/Document_POC/frontend_updated/enhanced.html

echo "✅ Upload button moved to Document Library section"
echo "📁 Updated file: /home/llm/Document_POC/frontend_updated/enhanced.html"