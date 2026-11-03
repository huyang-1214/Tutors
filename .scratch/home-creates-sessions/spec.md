# Spec: Sessions are created on Home; Learn and Grill pick what to study

## Problem Statement

A new Session can be made from two places: the Learn home and the Grill home each carry the new-Session form, and the Welcome page ("Home" in the left bar) only has a card per Mode leading to them. The learner wants one place to make Sessions, and the Learn and Grill pages to be where they choose which Session to study. Separately, the learner thought a Session (P1) was gone after a new Sessions folder was opened; the folder bar was not on the page they looked at.

## Solution

Home holds the Sessions folder bar, the new-Session form, ending with two Start buttons (one per Mode), and a short Continue list. The Learn and Grill pages have no form: each has the Sessions folder bar and every Session in the open Sessions folder, grouped by where it stands in that Mode, with Continue / Start, Copy, Delete and Restore.

## User Stories

1. As a learner, I want to make a Session on Home, so that there is one place to start something new.
2. As a learner, I want to choose at Start whether to begin with Learn or Grill, so that I don't have to decide before filling the form.
3. As a learner, I want the Learn page to list every Session in the open Sessions folder, so that I can pick the one to study, including one I have only Grilled.
4. As a learner, I want the Grill page to do the same for Grill.
5. As a learner, I want "⧉ copy" to open Home's form filled from that Session, so that I can start a variation in either Mode.
6. As a learner, I want the Sessions folder bar on Home, Learn and Grill, so that I can always see and change which folder's Sessions I'm looking at.

## Implementation Decisions

### Settled in the grilling (2026-11-01)

- **Home (Q1):** top to bottom: the Sessions folder bar; "What do you want to understand today?"; the new-Session form (documents, "💾 Save pages from a link…", "📂 Add a Page set…", Directions, name, model); then a short "Continue" list (at most 5 rows, one per Mode in progress, newest Session first) or, before there are any Sessions, "How it works". The two Mode cards go. *(Q1)*
- **Two Start buttons (Q2):** the form ends with "📘 Start with Learn" and "🔥 Start with Grill"; both create the Session (same checks as today's "Start →"), each sending its Mode as `startWith` and opening the Session in it. *(Q2)*
- **Learn and Grill pages (Q3):** no form. The Sessions folder bar, then every Session in the open Sessions folder in three groups: **In progress** in this Mode ("▶ Continue" + its progress), **Not started** in this Mode (a "Start learning" / "Start grilling" button, which opens it in this Mode and so starts it; replaces the "Or learn a session you began in Grill" picker), **Finished** in this Mode. Each row keeps "⧉ copy" and "🗑 delete"; "↺ Restore" stays beside the heading; damaged folders are listed as now. No Sessions: "No sessions yet." and "＋ New session" → Home. *(Q3)*
- **Copy (Q4):** "⧉ copy" opens Home's form filled from that Session ("Copy as new session"), with both Start buttons. *(Q4)*
- **One open Sessions folder (Q5):** unchanged; listing every Sessions folder's Sessions at once is out of scope. The folder bar is on all three pages (hidden while copying, as now). *(Q5)*

### Taken at a sensible default (change any of these)

- Routes: `/` is Home; `/?copyFrom=<id>` is Home copying that Session. `/learn` and `/grill` are the Mode pages (the lists). The old `/learn?copyFrom=<id>` and `/grill?copyFrom=<id>` still open Home copying it. Session pages keep their paths.
- The left bar: "Home", "Learn", "Grill" as now; a Mode button still goes to the last Session visited in that Mode unless already in that Mode, else to the Mode page. A removed Session still sends its page to its Mode page.
- Home's subtitle: "Drop your documents, say what matters, then learn each key idea in short lessons, or let Grill question you until it sticks." (and Chinese). The Mode pages' heading is the Mode's name ("📘 Learn" / "🔥 Grill") with the Mode card's line under it.
- "💾 Save pages from a link…" on Home is the form's button (its dialog adds the Page set saved to the form); the Welcome page's separate link goes, since nothing is created until Start.
- A Session still being read (no Mode status yet) is In progress in the Mode it was started with.
- The form's footer keeps "Name, documents and directions lock once you start." and the model select; both Start buttons disabled under the same rules as "Start →".
- Continue list rows and "All Learn sessions" / "All Grill sessions" links as on today's Welcome page.

### Modules

- `web/src/screens/WelcomePage.tsx` becomes Home (folder bar, form, Continue list / How it works); `HomePage.tsx` becomes the Mode page (folder bar, groups). Rename files if that reads better (`HomePage` → Home, a `ModePage`), keeping guide names in step.
- `NewSessionForm.tsx`: no `mode` prop; two Start buttons.
- `HomeLists.tsx`: the three groups; the other-Mode picker goes.
- `router.ts`: Home's `copyFrom`; old copy paths redirected.
- Strings in English and Chinese (`shared/strings/home.ts`, `shell.ts`).

## Testing Decisions

- Component tests (both Languages): Home shows the folder bar, the form with two Start buttons, the Continue list / How it works; each Start sends its Mode and opens the Session in it; Copy fills Home's form.
- Mode page tests: the three groups from a mix of Sessions (started in this Mode, only in the other, finished, still reading), the Start button opening the Session in this Mode, copy → Home, empty state, damaged folders, Restore.
- Router tests: `/?copyFrom=`, the old copy paths, the Mode buttons.
- The busy rule and existing form tests updated, not weakened.

## Out of Scope

- Listing Sessions from every Sessions folder at once.
- Any server change (the form already sends `startWith`).

## Further Notes

- Docs to update: `guidance/01-PRODUCT.md` (the Welcome/home items), `guidance/04-UI.md` (§4.1 routes, WelcomePage, HomePage, NewSessionForm footer).
