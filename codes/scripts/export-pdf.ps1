# Exports a Word or PowerPoint document to PDF through the installed Office, read-only, over COM.
# Keep this file ASCII: Windows PowerShell 5.1 reads a script without a byte-order mark as ANSI.
#
#   export-pdf.ps1 -CheckKind docx|pptx                          prints "available" or "missing"
#   export-pdf.ps1 -Kind docx|pptx -InputPath <file> -OutputPath <pdf>
#
# The app runs it hidden with -NoProfile -NonInteractive -ExecutionPolicy Bypass, on a copy of the Document inside
# the conversion cache's temp folder, so the learner's original is never opened. A failure exits with code 1 and
# its message on stderr.
[CmdletBinding()]
param(
  [ValidateSet('docx', 'pptx')][string]$CheckKind,
  [ValidateSet('docx', 'pptx')][string]$Kind,
  [string]$InputPath,
  [string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$progIds = @{ docx = 'Word.Application'; pptx = 'PowerPoint.Application' }

# Lets go of a COM object, so the Office process can end.
function Release-Com($object) {
  if ($null -ne $object) { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($object) }
}

# Word in an instance of its own, invisible, the document opened read-only; Word quits afterwards.
function Export-Word([string]$from, [string]$to) {
  $word = New-Object -ComObject Word.Application
  $document = $null
  try {
    $word.Visible = $false
    $word.DisplayAlerts = 0                                  # wdAlertsNone
    $word.AutomationSecurity = 3                             # msoAutomationSecurityForceDisable: no macros
    # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles
    $document = $word.Documents.Open($from, $false, $true, $false)
    $document.ExportAsFixedFormat($to, 17)                   # wdExportFormatPDF
  } finally {
    if ($null -ne $document) { $document.Close(0) }          # wdDoNotSaveChanges
    Release-Com $document
    $word.Quit()
    Release-Com $word
  }
}

# PowerPoint is single-instance: it may already hold the learner's own decks, so it quits only if none were open.
# Hidden slides are shown in memory, so page N of the PDF is slide N. The macro setting is put back afterwards, so
# a PowerPoint the learner already had open is left as it was.
function Export-PowerPoint([string]$from, [string]$to) {
  $powerPoint = New-Object -ComObject PowerPoint.Application
  $openBefore = $powerPoint.Presentations.Count
  $securityBefore = $powerPoint.AutomationSecurity
  $presentation = $null
  try {
    $powerPoint.AutomationSecurity = 3                       # msoAutomationSecurityForceDisable: no macros
    # FileName, ReadOnly (msoTrue), Untitled (msoFalse), WithWindow (msoFalse)
    $presentation = $powerPoint.Presentations.Open($from, -1, 0, 0)
    foreach ($slide in $presentation.Slides) {
      if ($slide.SlideShowTransition.Hidden -ne 0) { $slide.SlideShowTransition.Hidden = 0 }
    }
    $presentation.SaveAs($to, 32)                            # ppSaveAsPDF
  } finally {
    if ($null -ne $presentation) { $presentation.Close() }
    Release-Com $presentation
    $powerPoint.AutomationSecurity = $securityBefore
    if ($openBefore -eq 0) { $powerPoint.Quit() }
    Release-Com $powerPoint
  }
}

try {
  if ($CheckKind) {
    if ($null -eq [type]::GetTypeFromProgID($progIds[$CheckKind])) { 'missing' } else { 'available' }
    exit 0
  }
  if (-not $Kind -or -not $InputPath -or -not $OutputPath) {
    throw 'Give -CheckKind, or -Kind with -InputPath and -OutputPath.'
  }
  if ($Kind -eq 'docx') { Export-Word $InputPath $OutputPath } else { Export-PowerPoint $InputPath $OutputPath }
  if (-not (Test-Path -LiteralPath $OutputPath)) { throw "Office wrote no PDF at $OutputPath." }
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
