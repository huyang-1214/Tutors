# Lesson visuals are drawn by the app from Claude's data

Tables, charts and diagrams in Lessons come from Claude as structured data (cells, numbers, steps) that the app checks and draws itself, never as Mermaid, SVG or HTML that Claude writes. That rules out free-form drawings, maps and branching diagrams, but it keeps the saved Lesson pages script-free under their strict CSP, lets every visual follow the theme and print legibly, lets Translation change the words while a check keeps every number exact, and means a bad reply can be rejected or dropped instead of breaking the page.
