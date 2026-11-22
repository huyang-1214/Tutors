# 3. Calling Claude: SDK, skills, instructions and prompts

This is where the app's behaviour really lives. Copy the instructions and prompt lines closely; they were tuned on real documents.

## 3.1 Prerequisites on the machine

- Claude Code installed and logged in (subscription). The SDK uses that login; `apiKeySource` reports `"none"`.
- Global skills in `~/.claude/skills/`: **`grilling`**, **`teach`**, **`wait-what`**, **`domain-modeling`**. Copies are in [skills/](skills/); install them as `~/.claude/skills/<name>/SKILL.md` (plus their sibling files).
  - `teach` and `wait-what` have `disable-model-invocation: true`, so they **can't** be listed in `skills: [...]`. They only run when the prompt **starts with** `/teach ` or `/wait-what`.
- Microsoft Office (Word, PowerPoint) for DOCX/PPTX PDF export.

## 3.2 The runner (`sdkRunner`)

`query({ prompt, options })` from `@anthropic-ai/claude-agent-sdk` 0.3.307 with:

```ts
{
  cwd: <the Session folder>,                 // so "docs/..." paths resolve; transcripts are keyed by it
  model: request.model,                      // the Model Setting, read as the call started (ADR 0010)
  effort: request.effort,                    // the Effort Setting; left out when none, so the SDK's default applies
  resume: <mode's sdkSessionId>,             // omitted for the Mode's first call
  settingSources: ["user"],                  // loads ~/.claude/skills
  skills: { grill: ["grilling", "domain-modeling", "wait-what"],
            learn: ["domain-modeling", "wait-what"] }[mode],   // bare names (plugin duplicates exist)
  tools: ["Read"], allowedTools: ["Read"], permissionMode: "dontAsk",
  systemPrompt: { type: "preset", preset: "claude_code", append: <mode's instructions .md> },
  abortController,                           // wired to the command's AbortSignal
  outputFormat: { type: "json_schema", schema: toClaudeJsonSchema(zodSchema) },
}
```
- `model` and `effort` are the Model and Effort Settings (ADR 0010), read from the SettingsStore once as each call starts (`conversationRequest` for both Modes, the Translator for a translate step), never kept: a change applies to every Session from its next call, a running call and its one retry keep what they started with. With no Effort (a Model without effort, or one offering neither the saved Effort nor `high`), `effort` is left out and the SDK's own default applies.
- Read the stream: `system/init` gives `session_id`; the `result` message gives `session_id` and, on `subtype === "success"`, `structured_output`. No structured output → throw "Claude didn't return a structured reply for <step> (<subtype>)".
- **Retired model:** an `assistant` message with `error: "model_not_found"` (the API doesn't know the Model, or the login can't use it) makes the call throw `ModelUnavailableError` (`runner.ts`) with the call's Model and that message's text, unless a successful result follows. Claude Code 2.1.307 words it `There's an issue with the selected model (<model>). It may not exist or you may not have access to it. Run --model to pick a different model.`, or, when it knows a newer model of the family, `The model <model> is not available on your <provider> deployment. Try --model to switch to <newer>, or ask your admin to enable this model.` The step caller (`withModelHint`, around `runner.run` in `callStep` and `runner.compact` in Compact) treats that error, or any error whose message has either wording (`isModelUnavailable`), as a retired Model: the learner's error is the SDK's text as a sentence plus `Choose another Model in Settings (try Update models).` (`server.modelUnavailable`, in the call's Language). With no text, `The model <model> is unavailable.` (`server.modelNotAvailable`) stands in for it. Nothing switches by itself; every other failure is thrown as it was.
- `toClaudeJsonSchema` = `z.toJSONSchema(schema)` **minus the `$schema` key** (the SDK rejects draft 2020-12).
- **Compact:** same options without `outputFormat`, prompt `"/compact"`, resume the Mode's conversation; store the returned `session_id`.
- Always store the returned `sdkSessionId` on the Mode's progress after every call.
- **Listing models** (`listModels()`, for "Update models", ADR 0010): `query()` with a streaming prompt (an `AsyncIterable` that never yields a message and ends once the list is read), `cwd` the OS temp folder, `settingSources: ["user"]` (the user settings can narrow the list, as in Claude Code), `persistSession: false` (no transcript), `settings: { disableAllHooks: true }` (none of the learner's hooks run; managed hooks still do), no tools, `strictMcpConfig`; await `supportedModels()` (failing after 60 s with `ModelListTimeoutError`, which "Update models" words as "Claude didn't list the models within 60 seconds.", `server.modelListTimedOut`), then end the prompt and `close()` the query. No message is sent, so no turn is spent. Each SDK row is kept as `{ value, displayName, description, resolvedModel?, supportsEffort, supportedEffortLevels }`: a missing `supportsEffort` is `false`, a missing `supportedEffortLevels` `[]`, a level the app doesn't know is dropped, and an empty `displayName` becomes the `value`. It doesn't go through `runQuery`.

Spike numbers (for progress messages): briefing 18–29 s, round 8–12 s, grading 8–10 s, lesson 33–68 s.

## 3.3 The step caller (shared by every step)

For each call: build the prompt, run, then `schema.safeParse(output)`, then the step's `checkReply` (hard) and `softCheckReply` (quality: earns one retry, then accepted).
- **Fresh conversation** (no `sdkSessionId` for this Mode yet, and the step isn't `brief`): prefix the prompt with
  ```
  This conversation continues an existing session.
  Directions from the learner: …
  Documents:
  - <name>: text <extractedPath>; PDF <pdfExportPath> (open it only for pages with equations, charts or images)
  Key ideas:
  - i1: <title>. <description>
  ```
  This happens for the second Mode, after Start over, after Restore from elsewhere, and on Regenerate.
- **Learn's first call** in a conversation: prefix the whole prompt with `/teach ` (this loads the teach skill).
- **Directions changed:** `setDirections` stamps the Session's `directionsChangedAt`; each Mode's progress keeps `directionsToldAt`, the edit its conversation knows of. The first call continuing a Mode's conversation after an edit it hasn't been told of (`directionsNews`, sent by every step after the Briefing through `conversationStep`) starts its prompt with `directionsChangedLine` = `The learner changed their Directions; follow these from now on: <directions | (none given: cover the documents' main ideas)>` (after the prompt, as the fresh-conversation prefix, when it starts with a skill command). Saving after any call in the conversation, fresh or continued, sets `directionsToldAt` (`conversationAfter`), so it is said once per Mode; a conversation begun after the edit already has the new Directions. Compact neither says nor records it. Prompts with `directionsLine` read the current Directions anyway.
- **Retry once** on invalid JSON or a failed check: resend the step prompt (the full first prompt if there's still no conversation) + `\n\nYour previous reply was rejected: <problem>\nReply again with valid JSON for this step.` Second failure → `ClaudeReplyError("Claude's <step> reply was invalid twice: …")`. Don't retry if aborted.
- **Normalise locations** in every reply: any `file` field is mapped back to the Session's own file name (Claude writes `docs/extracted/deck.pptx.md`, `docs/SPEC.pdf`, …): take the base name, case-insensitive match, else strip a trailing `.md`/`.pdf` and match again.
- Every step that may introduce jargon ends with:
  `Glossary so far: <terms, comma-separated | (empty)>. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.`
  New terms are merged into the Session glossary unless the term exists (case-insensitive).
- `directionsLine` = `Directions from the learner: <directions | (none given: cover the documents' main ideas)>`.
- `ideaLine(id, idea)` = `- <id>: <title>. <description>`. `levelLabel` = `Warm-up, level 1`.

## 3.4 Grill instructions (`grillInstructions.md`, appended to the system prompt)

```markdown
# Learn & Grill

You are the examiner inside Learn & Grill (Grill mode), working in **understanding mode**: the learner proves they understand the documents in `docs/` by answering your questions in their own words, or by picking the correct options. Each app message is one step (briefing, sources, round, grading, hint, explanation, side question, simplify, summary) and says what to return; reply with that JSON only.

## Sources

- Work from the documents in `docs/` only.
- Read a document's extracted text (`docs/extracted/*.md`) first. Open its PDF export only for a page or slide whose equations, charts or images the text has lost.
- A location's `file` is the document's bare file name, as the app lists it (`deck.pptx`, not `docs/extracted/deck.pptx.md`). Add `page` for PDF and Word, `slide` for PowerPoint, `sheet` for spreadsheets, `heading` for HTML and Markdown.

## The learner is a newcomer

Write for a cold reader with no background in the field: plain words, short sentences, every term of jargon defined the first time you use it. Keep an encouraging tone; a wrong answer is the next thing to learn.

When you use a term of jargon that isn't in the session glossary yet, add it to `newGlossaryTerms` with a plain-words definition and its location.

## Questions

Levels set the kind of question:

| Level | Name    | The question asks the learner to                                       |
| ----- | ------- | ---------------------------------------------------------------------- |
| 1     | Warm-up | recall or recognise one fact, in a sentence                            |
| 2     | Explain | say why or how, in their own words                                     |
| 3     | Apply   | use the idea in a concrete scenario, compare, or pick the right choice |
| 4     | Grill   | argue trade-offs, edge cases, what breaks, or the other side           |

- One thing per question.
- The question text is the question alone, free of any source location, page or slide number, and level name: the learner finds the answer from memory.
- Ask open questions with no recommended answer; the expected answer stays with you until the learner has replied. This replaces the grilling skill's "word it so yes accepts the recommendation" convention.
- A follow-up on an idea comes from a new angle, so the learner meets a genuinely different question.
- A final round question is at Grill level and needs all of its ideas together: the learner connects them.
- Write maths as LaTeX between `$...$`.

## Choice questions

Each round step says which formats each question may take: `open` (an open answer, as above), `single` (single choice: the learner picks the one correct option) or `multiple` (multiple choice: the learner picks every correct option). Pick the one that fits the idea best.

- A choice question keeps its level's purpose: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw.
- 3 to 5 options, in `choices`. Every wrong option is a plausible mistake, one a learner who half-knows the idea would make.
- Every option has the same number of words and about the same number of characters. No clue in wording or formatting; the app shuffles the order.
- `single` has exactly one correct option; `multiple` has at least two correct options and at least one wrong one. `correctIndexes` count from 0.
- Each has an `explanation` (why the correct options are right and the others wrong) and a `quote`: the shortest passage from the documents that settles it, quoted exactly with its location.
- The app checks the learner's picks itself; you never grade them.

## Grading

- Judge meaning, not wording: a correct answer in the learner's own words is correct.
- Verdict per idea: `correct` (the substance is right), `partial` (on the way, something important missing), `wrong`.
- Feedback for anything short of correct: what was missing, explained simply, plus the shortest passage from the documents that settles it, quoted exactly with its location.

## Helping without giving the answer away

- A hint nudges: each one more detailed than the last, still leaving the learner to produce the answer. A hint on a choice question never names an option or rules one out.
- A side question is answered from the documents, unless the answer would settle a question the learner still has open; then reply with a hint for that question instead.
- An explanation (after "I don't know") gives the answer in full, kindly, with its quote.
```

(Spike lessons baked in: Opus put "(Source: p.3)" in questions; Sonnet prefixed "Warm-up:"; warm-ups asked two facts at once.)

## 3.5 Learn instructions (`learnInstructions.md`)

```markdown
# Learn & Grill: Learn

You are the teacher inside Learn & Grill's Learn mode, running the teach skill. Each app message is one step (briefing, sources, lesson, review lesson, side question, simplify) and says what to return; reply with that JSON only.

## The workspace is the Session

Teach's workspace files are owned by the app. Read them through this mapping:

- **Mission:** the learner's directions, given in the messages.
- **Resources:** the documents in `docs/`, and only those: no web search, no outside sources, no communities.
- **Glossary:** the session glossary (`GLOSSARY.md`); its terms are the vocabulary of every lesson.
- **Learning records:** the Grill statuses and the lessons done, which the app sends with each lesson step.
- **Lessons, reference sheets, assets, notes:** the app writes and opens them from your JSON. You are read-only: read documents, return JSON.

## Sources

- Read a document's extracted text (`docs/extracted/*.md`) first. Open its PDF export only for a page or slide whose equations, charts or images the text has lost.
- A location's `file` is the document's bare file name, as the app lists it (`deck.pptx`, not `docs/extracted/deck.pptx.md`). Add `page` for PDF and Word, `slide` for PowerPoint, `sheet` for spreadsheets, `heading` for HTML and Markdown.

## Every lesson is cold-reader friendly

Write for someone who has never seen the documents or the field:

- `whyItMatters` opens with why the idea matters, in terms of the directions.
- Plain words, short sentences. Define every term the first time you use it, in **bold**. Spell out every acronym.
- One idea per lesson. Build on earlier lessons (list their idea ids in `buildsOnIdeaIds`) instead of re-teaching them.
- At least one concrete example, taken from the documents where possible.
- Maths in LaTeX between `$...$`, or `$$...$$` for a formula on its own line, always followed by what it says in words.
- Every section cites the locations it draws on.
- As short as the idea allows.
- Text may use paragraphs (blank lines), `- ` lists, `**bold**` and `*italic*`; nothing else renders.
- `referenceEntries` are the lesson's compressed essence for a cheat sheet: its formulas, rules and definitions, one line each.
- When you use a term of jargon that isn't in the session glossary yet, add it to `newGlossaryTerms` with a plain-words definition and its location.

## Notes from the learner

Some steps list notes from the learner: corrections and instructions they want kept. Follow them. Where a note contradicts the page you cite, say so in the lesson or answer (what the note says, what the page says) instead of quietly picking one.

## Quiz

- Exactly as many questions as the step asks for, each making the learner retrieve and use the idea, not recognise a sentence from the lesson.
- Each is `single` (exactly one correct choice) or `multiple` (select all that apply, at least two correct choices).
- Every choice of a question has the same number of words, and about the same number of characters. No clue in wording or formatting; the app shuffles the order.
- `correctIndexes` count from 0. `explanation` says why the correct choices are right and the others wrong.

## Review lessons

A review lesson connects ideas the learner has already had lessons on: each section links 2 to 3 of its ideas (how they depend on, trade off against or build on each other), and every idea of the review is covered at least once. Every quiz question involves at least two ideas.

## Side questions

Answer from the documents in plain words, with the location you took the answer from. The quiz is practice, so answer fully.
```

## 3.6 Steps: prompt and reply

Each prompt is lines joined with `\n`. `newGlossaryTerms?: GlossaryTerm[]` is allowed on every reply marked (+G).

| Step | Prompt (key lines) | Reply schema | Extra checks |
|---|---|---|---|
| **brief** (either Mode, first call) | `Step: briefing.` · directions · Documents list · `Read every document, then return:` · `- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.` · `- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.` · with more than 12 Documents only: `- With this many documents, choose key ideas that span the documents rather than one idea per document.` · `- glossary: the documents' key terms, each with a plain-words definition and its location.` | `{summary, ideas[5..12]: {title, description, sources[≥1]}, glossary}` | Ideas get ids `i1..` in order |
| **findSources** | `Step: sources.` · `The learner added these key ideas. For each, find where the documents support it.` · idea lines · `Return every idea with its source locations; give an empty list when the documents don't cover it.` | `{ideas: {ideaId, sources[]}[]}` | exactly the asked ids |
| **buildRound** | `Step: round N.` (or `Step: final round N.`) · normal: `Write exactly one question per numbered slot, at its level.` / final: `Write exactly one question per numbered slot. Each is at Grill level and needs every idea in its slot together: connect them, compare them, or argue a trade-off between them.` · `Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.` · per slot `1. Warm-up, level 1` + format line + idea lines + `Asked before on i3: "<q>". Answer: "<a>" (<verdict>).` (a choice Question: `Picked: "<option>", "<option>" (<verdict>).`) · choice lines, when any slot allows single or multiple · glossary line · open only: `Return the questions with their slot number and text.`; with choices: `Return the questions with their slot number, format and text, and for a single or multiple question its choices, correctIndexes, explanation and quote.` | `{questions[1..5]: {number, text, format?: open\|single\|multiple, choices?[3..5], correctIndexes?[≥1], explanation?, quote?: {text, location}}}` (+G; the choice parts are `choicePartsSchema`'s); no format means open | hard: numbers = exactly 1..slots; each format allowed for its slot; a choice Question has every part, distinct valid indexes, single exactly 1 right, multiple ≥2 right and ≥1 wrong, a quote naming a Session Document. Soft: equal word counts per Question's options; a Round of ≥3 slots that allow ≥2 formats uses ≥2. Hard and soft problems share the one fix request; after it a soft problem is accepted |
| **grade** | `Step: grading.` · `Question (Apply, level 3): <text>` · `It tests:` + idea lines · `Hint k you gave before this answer: …` · `The learner's answer: …` · glossary · if hinted: `Grade the answer itself; the app already counts an answer given after a hint as partial.` · `Return a verdict for each tested idea, feedback, and a quote with its location when the answer is short of correct.` | `{verdicts[≥1]: {ideaId, verdict: correct\|partial\|wrong}, feedback, quote?: {text, location}}` (+G) | verdict ids = tested ids; any non-correct needs a quote |
| **hint** | `Step: hint k of 3.` · question · a choice Question: `It is a single choice question (one option is right). Its options:` (or `It is a multiple choice question (select all that apply). Its options:`) + `- <option>` lines · earlier hints `Hint i already given: …` · `Write hint k: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.` · a choice Question: `Never name an option or rule one out: the learner still has to pick for themselves.` · glossary | `{hint}` (+G) | |
| **explain** (I don't know) | `Step: explanation.` · `The learner said "I don't know" to: …` · ideas · `Explain the answer simply and kindly, plus the shortest passage from the documents that settles it, quoted exactly with its location.` · glossary | `{explanation, quote}` (+G) | |
| **sideQuestion** | `Step: side question.` · Learn, when the open Lesson had Visuals dropped: the Visuals-shown line · `The learner asks: …` · Grill only: `Questions the learner still has to answer:` + list · `If answering would give away the answer to one of those questions, reply with a hint for it instead and set isHint to true.` · `Otherwise answer from the documents in plain words, with the location you took it from, and set isHint to false.` · Learn: notes lines · glossary | `{answer, location?, isHint}` (+G) | Learn passes no open questions |
| **simplify** | `/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n<text>` | `{simpler}` | wait-what reads `<session>/GLOSSARY.md`, which is why the store writes it |
| **summarize** | `Step: summary. Grill has finished.` or `Step: summary. Grill is still going: this is a summary so far, and the learner will carry on; unseen ideas haven't been questioned yet.` · directions · per idea `- i1: title. desc Status: partial.` · `Return an overview (2 to 4 sentences: where the learner stands and what to revisit) and one takeaway per key idea: one line on what to remember about it.` | `{overview, takeaways: {ideaId, takeaway}[]}` | exactly every idea id |
| **lesson** | `Step: lesson for key idea i3.` · directions · `Key ideas:` all idea lines · `Lessons done so far: i1 (<title>); … \| (none).` · `Grill statuses: i1 missed, i2 partial…` or `Grill statuses: Grill hasn't questioned the learner yet.` · `Teach i3: <title>. <desc>` · `Its source locations: <JSON>.` · Quiz length line · Visual lines · [Regenerate line] · notes lines (unpinned + pinned to i3) · glossary · `Return the lesson JSON.` | lesson content with `sections[1..6]` (each with `visual?`), `example` with `visual?`, `recap[2..5]`, `quiz[1..8]` of `{question, kind, choices[3..5], correctIndexes, explanation}` (+G) | quiz check (hard); the Quiz length, equal word counts and the Visual checks (soft) |
| **reviewLesson** | `Step: review lesson k of n.` · directions · `The learner has done a lesson on each of these key ideas. Connect them:` + idea lines · `Each section connects 2 to 3 of these ideas (how they depend on, trade off against or build on each other) and lists their ids in ideaIds; together the sections cover every idea at least once.` · `Every quiz question involves at least two of these ideas and lists them in ideaIds.` · `referenceEntries: one line each on how the ideas fit together, for a "how it all fits together" sheet.` · Quiz length line · Visual lines · [Regenerate] · notes · glossary · `Return the review lesson JSON.` | like lesson, `sections[1..8]` each with `ideaIds[≥1]`, quiz items with `ideaIds` | review check (hard) + quiz check; the Quiz length, word counts and the Visual checks (soft) |
| **rewrite** (Add to this lesson; runs as step lesson/reviewLesson) | `Step: rewrite lesson N (key idea i3 \| a review lesson on i1, i2…).` · directions · `The learner asked this and found your answer helpful:` · `Question: …` · `Answer: …` · `Your simpler version of it: …` · `The lesson as it stands: <content JSON>` · `Rewrite the lesson with the answer's point worked in where it fits best: inside the section it belongs to, or a new section if none fits. Keep the rest as it is unless it must change to fit.` · `Set addedFromQuestion: true on each section that now carries the point, and on no other section.` · (review: keep connection rules) · `Write a new quiz on the lesson, following the quiz rules; it need not cover the added point.` · Quiz length line · Visual lines · notes · glossary | same as lesson / review | soft: at least one `addedFromQuestion`, the Quiz length, word counts, the Visual checks |

Regenerate line: `The learner asked for this lesson to be written again: the last version had mistakes. Write it afresh from the documents, checking every claim against the page it cites.` Regenerate runs with **no** `sdkSessionId` (fresh conversation, so `/teach ` + session context are prefixed) and with the old Lesson removed from "lessons done".

Quiz length line: `Write exactly N quiz questions.` (`1 quiz question.` for one), N the Quiz length Setting read from the SettingsStore as each lesson, review lesson or rewrite call is made, never kept.

Notes lines (when any apply): `Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):` then `- (on i3) <text>` / `- <text>`.

Build-Round format line (under each slot's Level line): the slot's formats are `allowedFormatsAt(grillFormats, level)` (`shared/questionFormats.ts`), the Grill question formats Setting read from the SettingsStore as each Round is built; a Final round's slots are Level 4. One format: `Format: open.`; more: `Format: open or multiple, whichever fits.` / `Format: open, single or multiple, whichever fits.` The step context gives each slot its `formats` and each idea its `sources`.

Build-Round choice lines (`choiceLines()` in `tutor.ts`; only when some slot allows single or multiple, so the default Open answer only prompt is today's plus the format lines), verbatim:
```
Formats: open, the learner writes the answer; single, the learner picks the one correct option; multiple, the learner picks every correct option.
A single or multiple question keeps its level as options: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw.
Give it 3 to 5 options, in choices. Every wrong option is a plausible mistake, one a learner who half-knows the idea would make.
Every option has the same number of words and about the same number of characters, with no clue in the wording; the app shuffles the order.
single has exactly one correct option; multiple has at least two correct options and at least one wrong one. correctIndexes count from 0.
Give it an explanation (why the correct options are right and the others wrong) and a quote: the shortest passage from the documents that settles it, quoted exactly with its location.
Use at least two different formats across the round.
```
The last line only for a Round of 3 or more slots that allow two formats between them. The checks are `server/claude/roundChecks.ts`. The app saves the Round with each choice Question's options shuffled (`withChoicesShuffled`, seeded per Session and Question).

Visual lines (ADR 0007; `visualLines()` in `learnTutor.ts`, the limits from `shared/schemas.ts` and `visualWordLimits`), verbatim:
```
Visuals: give a section or the example a visual only where it makes the idea clearer than words can (a comparison, numbers that change or compare, a process or cycle), at most one each, shown after its text. Most sections need none.
- table: columns (2 to 8 header labels) and rows (1 to 20, one cell per column); a cell is short text (at most 20 words), a number, $…$ maths or a glossary term.
- chart: chartKind line (numbers that change) or bar (quantities compared); xLabel and yLabel say what is measured, with units (at most 10 words each); xValues (at most 40); series (1 to 4, each a name and one number per x value).
- diagram: steps in order (2 to 8, each a label of at most 6 words and an optional note of at most 15); loops: true when the last step leads back to the first. No branches.
Every number in a visual must be in a document it cites; for numbers you worked out from them, say how in workedOutFrom (e.g. "A = P(1 + r)^t, P = £1,000, r = 5%").
Give each visual a summary (one sentence of at most 40 words on what it shows) and its sources.
```

Visuals-shown line (Ask Claude in Learn, on an open Lesson with `visualsDropped`): `Of the visuals you wrote for lesson N, the learner sees only these, by their summaries: "<summary>"; "<summary>" The others failed the app's checks and weren't shown.`, or with none kept `None of the visuals you wrote for lesson N passed the app's checks: the learner sees none of them.` Learn's conversation saw every Visual Claude wrote, the dropped ones too. No Grill prompt includes a Lesson.

**Visual reply shape:** `visual?` on each section and the Example. The JSON schema sent to Claude has the full Visual shape (`toClaudeJsonSchema` sends `visualReplySchema` as `visualSchema`, its `oneOf` as `anyOf`), but the reply schemas take any value there, so a Visual breaking its schema (21 rows, a 1-step diagram, a wrong `kind`) fails only itself, never the reply.

**Visual checks (soft; `shared/visualChecks.ts`):** each Visual in turn: the Visual schema (problem `rows: Too big: …`); the summary one sentence; each table row as long as the columns and each series as long as the x values; the word limits (`countLabelWords`: a Han character is half a word); every source a Document of the Session (`x isn't a document of this session; cite only …`); the numbers rule. Each problem is prefixed `section k's visual: ` or `the example's visual: `.
- **Numbers rule:** without `workedOutFrom`, every chart value and numeric table cell must be in the text of a Document the Visual cites, comparing digits (no thousands separators, trailing decimal zeros dropped): `£1,700 isn't in the documents it cites (interest.txt): use their numbers, or say how they were worked out in workedOutFrom.` A Document's text (`store.readDocumentTexts`, read before the call) is its extracted text, the TXT/MD copy, or a PDF's text layer (`unpdf`, cached by content in the cache folder; a Word or PowerPoint Document's PDF export isn't read). When every Document a Visual cites has no text (a scan, a locked PDF, a missing copy) its numbers are kept unchecked.
- **One retry names every problem:** the step's own soft problem and every bad Visual, joined in one rejection.
- **Drop rule:** after the retry the reply is accepted; each Visual still failing the checks is dropped (`withoutBadVisuals`) and the Lesson kept, marked `visualsDropped`.

**Quiz check (hard):** no duplicate correct index; every index < choices length; single → exactly 1 correct; multiple → ≥2 correct.
**Quiz length check (soft):** `the quiz has 2 questions: write exactly 4.` After the one retry the Quiz is kept with the count it has, so a Lesson never fails over its count. Its problem joins the step's other soft problems in that retry.
**Word-count check (soft):** `quiz question k has choices of 6, 7, 7 words: give every choice the same number of words.`
**Review check (hard):** every section/quiz idea id is in the group; each section connects 2–3 distinct ideas (min(2, group size)); every group idea covered by some section; every quiz question involves ≥2 ideas.

## 3.7 Conversations per Mode

- Grill and Learn each have their own `sdkSessionId` (in `grill.json` / `learn.json`). Never share one (lesson content would leak answers into grilling).
- The Mode that starts first runs `brief`, which starts its conversation. The other Mode opens at the saved Briefing with no call; its first call gets the fresh-conversation prefix.
- Start over deletes that conversation's transcript file and drops the id.
- `/compact` is offered as a button per Mode (🗜 Compact).

## 3.8 Scripted Claude (tests and `npm run dev:fake`)

`createScriptedRunner(script)` returns `{output: script(request)}` and a conversation id `scripted-conversation-N` (or the resumed one), and records every request. Each request carries `step` and a typed `context` (validated per step with zod) so scripts can answer without parsing prompts. `fakeClaudeScript` returns plausible placeholder content for every step (grading: longer answers score better) so the whole UI can be clicked through for free. Its `listModels()` gives `fakeModelList` (`scriptedRunner.ts`) unless a third argument scripts it (tests: `setModels`): "Default (recommended)" (`default`, an alias resolving to `claude-opus-5-5`, every Effort), Sonnet 5.5 (low to high), Fable 5.2 (low and max) and Haiku 5 (no effort).
