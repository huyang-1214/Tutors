# Learn & Grill

A local study app for one person: you give it documents and Directions, and Claude either teaches you their Key ideas (Learn) or questions you until you understand them (Grill).

## Sessions

**Session**:
One study setup: a name, its Documents, Directions, Briefing, Key ideas, Session glossary and Notes for Claude. Studied in either Mode, or both.
_Avoid_: Project, workspace, study

**Sessions folder**:
A parent folder holding many Sessions. Several can be listed; one is open at a time.
_Avoid_: Library, root

**Document**:
A file given to a Session to study from, or one web page fetched from a Web link. Each is kept in the Session as it was when added.
_Avoid_: Source, upload, attachment

**Web link**:
A web address the learner gives a new Session, with its Reach. The pages it reaches, and the supported files they link to there, are fetched once and kept as Documents; the Session never fetches them again. Other sites are never followed.
_Avoid_: URL source, crawl, website

**Reach**:
How far a Web link is followed on its own site: Under this address (pages whose address starts with the link's folder) or Linked from this page (pages reached by following links from it, up to three clicks away).
_Avoid_: Scope, depth, crawl mode

**Page set**:
A folder the learner picks, holding pages saved from one or more Web links: each page as fetched, its main text, its address and its title. Any new Session can take its pages as Documents without fetching them again. It may sit in a Sessions folder, beside the Sessions, but is never a Session or inside one.
_Avoid_: Archive, download, export, saved session

**Directions**:
What the learner wants to focus on, why, and how deep. Can be changed at any Stage; a change applies to everything Claude writes from then on, in either Mode, while what is already written stays as it is.
_Avoid_: Goal, prompt, instructions, description

**Copy**:
A new Session started from an existing one, with its Documents and Directions prefilled and fresh progress.
_Avoid_: Clone, duplicate

**Delete / Restore**:
Delete hides a Session (restorable) or removes its folder; Restore brings a hidden one back or copies one in from another folder.
_Avoid_: Archive

## Modes

**Mode**:
How a Session is studied: Learn or Grill. Each Mode has its own Stage, progress and Claude conversation. There is no end: leaving pauses it.
_Avoid_: Tab, view

**Stage**:
Where a Mode is: briefing → active → (Grill only: final) → finished.
_Avoid_: Grill status, Learn status, phase

**Claude conversation**:
The resumable exchange with Claude that one Mode of one Session keeps. Never shared between Modes.
_Avoid_: SDK session, chat, thread, transcript

**Start over**:
Resetting one Mode to its Briefing: that Mode's progress and Claude conversation are deleted; Documents, Directions, Key ideas and Session glossary stay.
_Avoid_: Reset, restart

## Briefing and ideas

**Briefing**:
Claude's plain-language summary of the Documents, plus the Key ideas and a starting Session glossary. Written once, by whichever Mode starts first.
_Avoid_: Overview, intro

**Key idea**:
One thing from the Documents the learner must understand; the unit progress is tracked by. Editable only until either Mode leaves its Briefing.
_Avoid_: Topic, concept, objective

**Status**:
A Key idea's standing in Grill: unseen, missed, partial or understood.
_Avoid_: State, progress (for this meaning)

**Session glossary**:
Terms from the Documents with plain definitions, collected by both Modes as jargon comes up.
_Avoid_: Dictionary, vocabulary

**Note for Claude**:
A correction or instruction from the learner that later Lessons and answers follow; optionally pinned to one Key idea.
_Avoid_: Comment, memo

## Grill

**Round**:
A batch of up to five Questions.
_Avoid_: Batch, set, quiz

**Final round**:
A Round run once every Key idea is understood, whose Questions each connect two or three ideas at Grill level.
_Avoid_: Exam, boss round

**Question**:
One prompt in a Round, testing one or more Key ideas at one Level, in one Question format.
_Avoid_: Item, prompt

**Question format**:
How a Question is answered: Open answer (the learner writes it), Single choice (pick the one right option) or Multiple choice (pick every right option). Choice answers are checked by the app at once; Open answers are judged by Claude.
_Avoid_: Question type, kind, mode

**Level**:
How demanding a Question is: 1 Warm-up, 2 Explain, 3 Apply, 4 Grill. Each Key idea also carries its current Level.
_Avoid_: Difficulty, tier

**Answer**:
The learner's reply to a Question: their own words for an Open answer, the options picked for a choice Question. Final once given.
_Avoid_: Response, submission

**Hint**:
A nudge towards an Answer that doesn't give it away; at most three per Question, each more detailed.
_Avoid_: Clue, tip

**Give up**:
Saying "I don't know" to a Question: the explanation is shown and it counts as wrong.
_Avoid_: Skip, pass

**Verdict**:
The judgement of one Answer for one Key idea: correct, partial, wrong or gave-up.
_Avoid_: Grade, score, result

**Summary**:
Grill's written record of where the learner stands: Directions, each idea's Status and takeaway, mistakes with corrections, glossary and history.
_Avoid_: Report, transcript

## Learn

**Lesson**:
A short page teaching one Key idea, ending with a Quiz.
_Avoid_: Page, chapter, article

**Visual**:
A table, chart or diagram in a Lesson section or example, added only where it makes the idea clearer, with a one-sentence summary. Its numbers come from the Documents or are worked out from them, never invented.
_Avoid_: Figure, graphic, illustration, image

**Quiz**:
As many choice questions as the Quiz length, at the end of a Lesson, checked instantly and never changing a Status.
_Avoid_: Test, exercise

**Review lesson**:
A Lesson that connects Key ideas, unlocked once every idea's Lesson is done; Learn's counterpart to the Final round.
_Avoid_: Recap lesson, summary lesson

**Reference sheet**:
A printable page built from Lessons: "Key ideas at a glance" or "How it all fits together".
_Avoid_: Cheat sheet, handout

## Either Mode

**Side question**:
A question the learner asks Claude about the Documents at any time ("Ask Claude"). Never changes a Status, and never gives away an open Question.
_Avoid_: Chat message, query

**Simplify**:
Asking Claude to say a piece of text again in simpler words ("Say that again, simpler").
_Avoid_: Rephrase, ELI5

**Finished**:
Grill: every Key idea understood and the Final round(s) passed. Learn: every Review lesson done.
_Avoid_: Complete, ended, done

## App

**Home**:
The one place a new Session is made, choosing at the start which Mode to begin with. It also shows the Sessions in progress.
_Avoid_: Welcome page, start page, dashboard

**Mode page**:
The Learn page or the Grill page: every Session in the open Sessions folder, grouped by where it stands in that Mode, to pick one to study. No Session is made there.
_Avoid_: Learn home, Grill home, Mode home

**Setting**:
A choice that applies to the whole app rather than to one Session, made on the Settings page.
_Avoid_: Preference, option, config

**Language**:
The Setting for which language Claude writes in and the app shows: English or Chinese (Simplified). Each launch starts in English; a change lasts until the app is closed. Changing it affects what is written from then on; what was already written keeps its language until it is translated.
_Avoid_: Locale

**Model**:
The Setting for which Claude model does every piece of Claude's work, chosen from the Model list. Every Session uses it, including ones made before a change; a change applies from the next Claude call and lasts until the next change. It is remembered between launches.
_Avoid_: Engine, AI

**Model list**:
The models the learner's Claude login offered when the learner last asked for them ("Update models"), each with the Efforts it supports. Never updated on its own; until the first update it holds only Opus 5.5.
_Avoid_: Model catalogue, available models

**Effort**:
The Setting for how hard Claude works on each call, from the levels the chosen Model supports (high unless changed). Changes and is remembered as Model is.
_Avoid_: Thinking, reasoning level

**Quiz length**:
The Setting for how many questions each Quiz has, from 1 to 8 (4 unless changed). It is remembered between launches. A change applies to every Quiz written from then on; a Quiz already written keeps its questions until its Lesson is written again.
_Avoid_: Quiz size, question count

**Grill question formats**:
The Setting for which Question formats Grill may use: one or more of Open answer, Single choice and Multiple choice (Open answer only unless changed). It is remembered between launches. A change applies from the next Round; a Round already built keeps its Questions.
_Avoid_: Question types, answer modes

**Text size**:
The Setting for how large the app's text is: Small, Normal, Large or Extra large (Normal unless changed). It is remembered between launches and applies at once in the app, and to pages opened in a new tab from then on; Visuals and exported PDFs keep their own size.
_Avoid_: Font size, zoom

**Translation**:
A version of Claude's writing in a Session in the other Language, written by Claude on request and kept beside the original, so either Language can be shown. Quotes from the Documents and the learner's own words are never translated.
_Avoid_: Localisation, conversion

**Piece**:
One part of a Session translated as a whole: the Briefing, a Lesson, a Round, a Mode's Side questions, or the Summary.
_Avoid_: Chunk, section, item
