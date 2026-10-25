# Spec: Language Setting (English / 中文)

Status: ready-for-agent

## Problem Statement

Everything in Learn & Grill is in English: what Claude writes (Briefing, Key ideas, glossary, Lessons, Quizzes, Questions, Hints, feedback, Ask Claude answers, the Summary) and the app's own text (buttons, headings, busy messages, the saved Lesson pages). A learner who reads Chinese more comfortably has to study in a second language, even when the point is to understand the Documents, not to practise English. There is also nowhere to make app-wide choices: the left bar's "⚙️ Settings" button is disabled ("coming later").

## Solution

A **Settings** page, opened from the left bar, with one row: **Language: English | 中文**. The choice is one app-wide **Setting**, saved with the other settings, and takes effect at once with no restart.

With 中文 selected:

- **Claude writes in Simplified Chinese** from its next call on, in both Modes and every step (Briefing, Lessons, Review lessons, Quizzes, Rounds, Hints, grading feedback, Ask Claude, Simplify, Summary), including in Claude conversations that started in English.
- **Quotes from the Documents stay exact**, in the Documents' own language; Claude's sentences around them are Chinese.
- **Terms carry the Documents' own term**: a Lesson introduces "**复利** (compound interest)" the first time; glossary entries are the Chinese term, with a definition that starts with the Documents' term in brackets.
- **Answers and Ask Claude questions may be typed in either language**; Claude judges the meaning, and replies in Chinese.
- **The app's own text is Chinese too**: every label, heading, message and tooltip in the web app, the busy messages, the level and verdict names, the Summary file, and the fixed headings of saved Lesson pages and reference sheets.
- **What was already written keeps its language.** Switching is instant and costs nothing; an English Briefing, Key ideas, Lessons and Rounds stay English (the Key ideas are locked once a Mode starts). "↻ Regenerate lesson" rewrites one Lesson in the current Language.

Switching back to English undoes all of this for what is written from then on.

## User Stories

1. As a learner, I want a Settings page in the left bar, so that I have one place for app-wide choices.
2. As a learner, I want a Language row with "English" and "中文", so that I can pick the language I study in.
3. As a learner, I want my Language choice to take effect immediately, so that I don't have to restart the app.
4. As a learner, I want my Language choice remembered between runs, so that I choose it once.
5. As a learner, I want English to be the Language until I change it, so that nothing changes for me unless I ask.
6. As a learner, I want changing the Language never to disturb my Sessions folders list, so that a Setting can't lose my folders.
7. As a learner studying in Chinese, I want the Briefing summary, Key ideas and starting glossary written in Chinese, so that I understand the Documents' gist in my language.
8. As a learner studying in Chinese, I want every Lesson and Review lesson written in Chinese, so that I learn in my language.
9. As a learner studying in Chinese, I want Quiz questions, choices and explanations in Chinese, so that practice matches the Lesson.
10. As a learner studying in Chinese, I want Quiz choices of similar length, so that the length of a choice gives nothing away, in Chinese as in English.
11. As a learner studying in Chinese, I want Grill's Questions, Hints and feedback in Chinese, so that being questioned tests my understanding, not my English.
12. As a learner studying in Chinese, I want Ask Claude answers in Chinese, whichever language I ask in, so that I can ask the way that comes naturally.
13. As a learner, I want to type Answers in Chinese or English and be graded on the meaning, so that the language I answer in doesn't change my Verdict.
14. As a learner studying in Chinese, I want "Say that again, simpler" to give simpler Chinese, so that Simplify still helps.
15. As a learner studying in Chinese, I want the Summary written in Chinese, so that my record is in my language.
16. As a learner studying English Documents in Chinese, I want quotes to stay word-for-word in the Documents' language, so that I can find them on the page.
17. As a learner studying English Documents in Chinese, I want each term introduced as the Chinese term with the Documents' term in brackets, so that I learn the Chinese term and can still find the English one.
18. As a learner studying in Chinese, I want glossary terms underlined with their definition on hover inside Chinese text, so that tooltips work as they do in English.
19. As a learner studying in Chinese, I want "📄" source links to open the cited page with the Chinese quote highlighted, even when the extracted text breaks a line inside it, so that I can check Claude's quote.
20. As a learner who switches Language halfway through a Session, I want what's already written to stay as it is, so that switching is instant and free.
21. As a learner who switches Language halfway through a Session, I want the next Claude call to use the new Language even in the same Claude conversation, so that I don't have to Start over.
22. As a learner who switched Language, I want "↻ Regenerate lesson" to rewrite a Lesson in the new Language, so that I can bring one Lesson over when I need it.
23. As a learner, I want switching Language while Claude is working to be allowed, with the running call finishing as it started, so that the switch never breaks a call.
24. As a learner studying in Chinese, I want every button, heading, label, placeholder, tooltip, empty state and dialog in Chinese, so that the app feels like one language.
25. As a learner studying in Chinese, I want the busy messages ("Writing your lesson…", "Grading…") in Chinese, so that I know what Claude is doing.
26. As a learner studying in Chinese, I want Level names (Warm-up, Explain, Apply, Grill) and Verdict names (Correct, Partly right, Not quite, Gave up) in Chinese, so that progress reads naturally.
27. As a learner studying in Chinese, I want source locations ("page 3", "slide 2") in Chinese, so that citations read naturally.
28. As a learner studying in Chinese, I want the saved Lesson pages' fixed headings (Example, Recap, Quiz, Show answer…) and the reference sheets' titles in Chinese, so that the pages I keep match the app.
29. As a learner studying in Chinese, I want the Summary file's headings in Chinese, so that the file reads in one language.
30. As a learner studying in Chinese, I want Session name rules and their messages in Chinese, and Chinese characters allowed in names, so that I can name Sessions in Chinese.
31. As a learner studying in Chinese, I want Chinese text in the app and on saved pages shown in a proper Chinese font with Simplified glyph forms, so that it is pleasant to read.
32. As a learner studying in Chinese, I want maths in Lessons to keep rendering, so that formulas work in either Language.
33. As a learner, I want the Settings page itself shown in the current Language, so that I can find my way back to English.
34. As a learner, I want the Language names always shown in their own language ("English", "中文"), so that I can switch even when I can't read the other.
35. As a learner, I want the left-bar "⚙️ Settings" button marked active on the Settings page, and the Mode buttons to work from it as from any page, so that navigation stays consistent.

## Implementation Decisions

### Settled in the grilling (round 1)

- What switches: Claude's writing **and** the app's own text, built Claude's writing first.
- Chinese means Simplified Chinese, labelled "中文".
- One app-wide Setting, not per Session.
- Only new content follows a switch; nothing is re-translated. (A "Translate this Session" action is a possible later addition.)
- Quotes from Documents stay exact, in the Documents' language.
- Terms: Chinese term with the Documents' term in brackets on first use.
- Answers and questions in either language are accepted and judged on meaning.
- The toggle lives on a Settings page opened from the left bar; Model and dark mode stay where they are.

### Taken at the recommended default (round 2 was not asked; change any of these)

- **Default Language is English.** A missing or invalid `language` in the settings file means English.
- **Switching is allowed while Claude is working.** A running call finishes in the Language it started with; the next call uses the new one. Nothing is refused or cancelled.
- **English adds nothing to prompts.** With English selected, every request to Claude is byte-identical to today's, so existing prompt tests stay as they are.
- **Prompts stay English.** The step prompts, prompt lines, Level names inside prompts and retry messages sent to Claude stay English; only the Language instruction tells Claude what to write in.
- **App-written files follow the Language at the time they are rendered.** Saved Lesson pages and reference sheets are re-rendered on every Learn write, and `grill/summary.md` on every Grill write, so their fixed headings follow the current Language from the next write on. Their `lang` attribute follows too.
- **Server error messages stay English** (about 120 guard-rail refusals that are rarely seen), except the Session name rules, which the new-Session form shows live, and the web app's own "The server didn't respond."
- **Lesson file names for Chinese titles** keep the existing fallback: the slug is empty, so the file is `NNNN-lesson.html`. It stays unique by number.
- **Fake Claude stays English.** The Language instruction is tested at the request seam; fake mode is for clicking through the screens.
- **The app's own text switches without a reload.** The web app loads the Language once at start (rendering nothing until it has it, which is a local call), and changing it on the Settings page updates every label at once. Another open tab picks it up on reload.

### Settings

- The settings file stays the repository-root `settings.json`, gaining `language: "en" | "zh"`. Unknown keys are still kept.
- A small **Settings store** module becomes the only reader and writer of the settings file: it holds the current settings in memory, and every save merges one change into that copy and writes it atomically. The Sessions-folders code uses it instead of saving its startup copy, so a Language save and a folder save can never overwrite each other.
- API: `GET /api/settings` returns `{ language }`; `PUT /api/settings` with `{ language }` validates it (zod enum), saves it and returns `{ language }`. An invalid value is a 400 with an English message.
- The Settings store exposes the current Language to the Claude layer and to the server's own text as a getter that is read at the moment it is used, never captured at startup.

### Claude writes in the Language

- The Claude layer is given the Language getter. Every step (brief, findSources, simplify, compact, and every Grill and Learn step) builds its system-prompt instructions as today's Mode instructions plus, for Chinese only, one **Language instruction** block appended after a blank line. Because the system prompt is sent on every call, including resumed conversations, this takes effect mid-conversation.
- The Language instruction (copy exactly):

  > Language: write everything you produce for the learner in Simplified Chinese (简体中文): summaries, Key idea titles and descriptions, glossary terms and definitions, lessons, quizzes, questions, hints, feedback, answers, simpler versions and summaries. Keep every quote from the documents exactly as it appears there, in its own language. When a term comes from documents in another language, write the Chinese term followed by the documents' own term in brackets the first time you use it, for example 复利 (compound interest); in the glossary, the term is the Chinese term alone and its definition starts with the documents' term in brackets. When asked to say something more simply, use short, plain Chinese sentences; rules about simplified English do not apply. The learner may write in Chinese or English: judge the meaning, never the language. JSON keys, ids and fixed values stay exactly as specified.

- The step request carries the Language (beside `model`) so that tests at the scripted-runner seam can assert it, and the instructions text so they can assert the exact block.

### Chinese text in the app's own checks

- **Word counts** become a shared counter: each Han character counts as one word, and each run of other non-space characters counts as one. The Quiz's equal-choice-length soft check and the Lesson word-count soft checks use it, so they work for Chinese and are unchanged for English.
- **Glossary matching** (shared markup used in the app and on saved pages): a term that contains Han characters matches anywhere in the text, with no letter-boundary lookarounds (Chinese has no spaces between words); Latin terms keep today's boundaries, except that a Han character next to them counts as a boundary, so an English term written against Chinese ("细胞里的DNA很长") is still marked (decided in ticket 03). Longer terms still win over shorter ones they contain.
- **Quote finding** in the source viewer: besides whitespace in the quote matching any whitespace, optional whitespace is allowed between two adjacent Han characters, so a line break inside a Chinese quote in the extracted text still matches.
- **Fonts**: the app's sans-serif stack gains Chinese fallbacks (Microsoft YaHei, PingFang SC, Noto Sans SC) and the saved pages' serif stack gains Chinese serif fallbacks (Noto Serif SC, Source Han Serif SC, SimSun). The web document's `lang` and the saved pages' `lang` are `zh-CN` in Chinese and `en` in English.

### The app's own text

- A shared **strings** module holds every user-facing string the app writes, as one English and one Chinese dictionary per area (shell and shared components; home and Session management; Briefing; Grill; Learn; server-written text). The Chinese dictionaries are typed against the English ones, so a missing Chinese string fails the typecheck. Strings with values are functions (e.g. `hintsLeft(n)`).
- The web app reads strings through a Language context (`useStrings()` or similar) fed by the settings API. Components never inline user-facing English again.
- Level names and Verdict names gain Chinese display names; the English names used in prompts stay as they are.
- Server-written text that reaches the learner uses the server-side strings with the current Language: busy messages, the Summary file's headings and fixed phrases, the saved Lesson pages' fixed headings and footer, the reference sheet titles, location labels, and the Session name rules' messages.
- Chinese wording: plain, natural Simplified Chinese written by the implementer; Mode names are 学习 (Learn) and 考问 (Grill); the Settings page is 设置, Language is 语言. Emoji prefixes stay as they are.

### Settings page (web)

- The left-bar "⚙️ Settings" button is enabled and opens `/settings`; it is marked active there. The Settings route belongs to no Mode; the Mode buttons go to their remembered Session or home as from any other page.
- The page: heading "Settings" / "设置", one row "Language" / "语言" with a two-option toggle "English" | "中文" (always in their own language), the current one pressed. Choosing one saves it and the page (and everything else) re-renders in that Language. A failed save shows its problem and keeps the old choice.

## Testing Decisions

- Tests check behaviour at the highest seam available, never internals. The seams already exist; no new ones are added.
- **API seam** (the in-process test app with the scripted runner): the settings API (default English, save, invalid value, folders kept when Language changes and vice versa, Language kept when folders change); that Chinese adds exactly the Language instruction block to the instructions of every step kind, including compact and resumed conversations, and that English leaves requests unchanged; that switching between two calls changes the next call only; that busy messages, the Summary file and saved Lesson pages/reference sheets come out in Chinese after switching. Prior art: the existing `*.test.ts` files beside the API routes, such as the notes, Learn files, Summary and Sessions-folders tests.
- **Unit tests** for the pure pieces: the word counter, glossary matching with Chinese terms (in the app's HTML and MathML outputs), quote matching across a line break inside Chinese text, and Session name rules with Chinese names and Chinese messages. Prior art: `lessonMarkup.test.ts`, `lessonProgress.test.ts`, the Learn rules tests.
- **Component tests** (jsdom): the Settings page (shows the current Language, saves a change, shows a failed save), the left-bar Settings button, and, per area, that a screen rendered with Chinese shows Chinese labels (a handful of representative labels per screen, not every string). Existing component tests keep running in English. Prior art: the busy-rule, SessionTopBar, HomeLists, Quiz and NotesForClaude tests.
- **Completeness** of the Chinese dictionaries is enforced by the typecheck, not by tests.
- **Live**: one opt-in live test asks for a Briefing with Chinese selected and checks that the summary contains Han characters and that the reply still matches the reply schema. Prior art: the existing live tests.

## Out of Scope

- Languages other than English and Simplified Chinese; Traditional Chinese.
- Re-translating content that is already written ("Translate this Session").
- A per-Session Language.
- Translating server error messages other than the Session name rules.
- Translating the prompts and instruction files sent to Claude, or the skills.
- Chinese canned replies in fake Claude.
- Moving Model or dark mode onto the Settings page.
- Chinese-aware slugs for Lesson file names.

## Further Notes

- The `wait-what` skill (run by Simplify) tells Claude to use Simplified Technical English; the Language instruction overrides that explicitly for Chinese.
- Learn already sends Notes for Claude to its Lesson and answer prompts, so a learner could have asked for Chinese with a Note; Grill and the shared steps send no Notes. The Language instruction makes it uniform and app-wide.
- The domain words **Setting** and **Language** are in `GLOSSARY.md`.
