# 21: Sessions folders

**What to build:** A bar on the Grill home shows the open Sessions folder with a picker to switch, "＋ Add folder…" (type a full path or 📂 Browse… the Windows folder picker) and "Remove from list" (forgets it; nothing deleted; never the last). The list is saved in the settings file and survives restarts. A switch is refused while Claude is working. If the environment fixes the folder, the bar just shows it with the reason. Spec: `.scratch/grill-mode/spec.md` (slice 28); rules and messages per guidance/02-ARCHITECTURE.md §2.3 (Sessions folder switching) and §2.4 (settings.json), UI per 04-UI.md (SessionsFolderBar).

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [ ] Settings file parsed with a loose schema (unknown keys kept), saved atomically, defaulting to the repo's default Sessions folder
- [ ] Add: absolute paths only, refuses a single Session's own folder, creates the folder, checks it's writable, adds and opens it; Select: must be listed and exist; Remove: never the last, removing the open one opens the first remaining; all with the guide's messages
- [ ] Each Sessions folder gets its own store, service and routes behind one outer app; switching rebuilds them and is refused while any command is queued, with the guide's message
- [ ] Browse runs the Windows folder picker on top of the browser with the guide's description and timeout, returning a path or nothing
- [ ] Environment-fixed folder: bar shows "📁 Sessions folder: <path> (<reason>)" and all changes are refused
- [ ] API-seam tests: add, select, remove, refuse-while-busy, persistence across restart, locked folder
