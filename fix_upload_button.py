#!/usr/bin/env python3
"""
Properly move upload button from top bar to beside Document Library heading
"""

# Read the original file
with open('/home/llm/Document_POC/ai_library/frontend/enhanced.html', 'r') as f:
    content = f.read()

# 1. Comment out the upload button in the top bar
content = content.replace(
    '''                    <button class="btn btn-primary" onclick="showUploadModal()">
                        <i class="bi bi-cloud-upload"></i> Upload PDF
                    </button>''',
    '''<!-- Upload button moved to Document Library section -->
                    <!-- <button class="btn btn-primary" onclick="showUploadModal()">
                        <i class="bi bi-cloud-upload"></i> Upload PDF
                    </button> -->'''
)

# 2. Update the Document Library section with the upload button
old_section = '''                    <div class="mb-3 d-flex justify-content-between align-items-center">
                        <h5>
                            <i class="bi bi-collection text-primary"></i> Document Library
                        </h5>
                        <input type="text" class="form-control w-25" placeholder="Search documents..." id="searchInput" onkeyup="searchDocuments()">
                    </div>'''

new_section = '''                    <div class="mb-3 d-flex justify-content-between align-items-center">
                        <div class="d-flex align-items-center gap-3">
                            <h5 class="mb-0">
                                <i class="bi bi-collection text-primary"></i> Document Library
                            </h5>
                            <button class="btn btn-primary" onclick="showUploadModal()">
                                <i class="bi bi-cloud-upload me-1"></i>Upload PDF
                            </button>
                        </div>
                        <input type="text" class="form-control" style="max-width: 250px;" placeholder="Search documents..." id="searchInput" onkeyup="searchDocuments()">
                    </div>'''

content = content.replace(old_section, new_section)

# Write the updated file
with open('/home/llm/Document_POC/frontend_updated/enhanced.html', 'w') as f:
    f.write(content)

print("✅ Upload button successfully moved to Document Library section")
print("📁 Updated file saved to: /home/llm/Document_POC/frontend_updated/enhanced.html")
print("🌐 View changes at: http://104.251.217.92:7001/enhanced.html")
print("\n📝 Changes made:")
print("  1. Removed upload button from top navigation bar")
print("  2. Added upload button next to Document Library heading")
print("  3. Adjusted search box width for better layout")