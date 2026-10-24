# Microsoft Office required to export DOCX and PPTX to PDF

Word and PowerPoint Documents are exported to PDF through the installed Office (driven read-only over COM from PowerShell), next to their extracted text. Text-only extraction lost equations, charts and images, and Claude needs the PDF to open the pages that carry visuals. This ties the app to Windows with Office installed; when Office is missing, the new-Session form reports it before Start instead of failing mid-ingest.
