#!/usr/bin/env python3
"""
Move upload button from top bar to beside Document Library heading
"""

# Read the original file
with open('/home/llm/Document_POC/ai_library/frontend/enhanced.html', 'r') as f:
    lines = f.readlines()

# Comment out the upload button in top bar (lines 821-824, 0-indexed)
for i in range(821, 825):
    if i < len(lines):
        lines[i] = '<!-- MOVED TO DOCUMENT LIBRARY: ' + lines[i].rstrip() + ' -->\n'

# Find and update the Document Library section (around line 961)
for i in range(960, 967):
    if i < len(lines) and 'Document Library' in lines[i]:
        # Replace the heading div with new layout
        lines[961] = '''                    <div class="mb-3 d-flex justify-content-between align-items-center">
                        <div class="d-flex align-items-center gap-3">
                            <h5 class="mb-0">
                                <i class="bi bi-collection text-primary"></i> Document Library
                            </h5>
                            <button class="btn btn-primary" onclick="showUploadModal()">
                                <i class="bi bi-cloud-upload"></i> Upload PDF
                            </button>
                        </div>
'''
        # Remove old h5 closing tag and keep the search input
        lines[962] = ''  # Remove old h5 line
        lines[963] = ''  # Remove old closing h5
        lines[964] = ''  # Remove old closing h5
        break

# Write the updated file
with open('/home/llm/Document_POC/frontend_updated/enhanced.html', 'w') as f:
    f.writelines(lines)

print("✅ Upload button successfully moved to Document Library section")
print("📁 Updated file: /home/llm/Document_POC/frontend_updated/enhanced.html")
print("🌐 Access at: http://104.251.217.92:7001/enhanced.html")