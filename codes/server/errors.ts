// Errors the API maps to status codes: not found → 404, name, Document, Web link, Sessions folder, Page set, restore
// folder and Settings change problems → 400, rule errors → 409.
import type { SessionCommand } from "../shared/schemas";

export class SessionNotFoundError extends Error {
  constructor() {
    super("Session not found.");
  }
}

export class DocumentNotFoundError extends Error {
  constructor() {
    super("Document not found.");
  }
}

// A crawl the app doesn't know: never started, or started before the app last restarted.
export class CrawlNotFoundError extends Error {
  constructor() {
    super("Crawl not found.");
  }
}

// A Web link the crawl API refuses before crawling: not an address, or not http or https. Worded in the Language.
export class WebLinkError extends Error {}

export class SessionNameError extends Error {}

export class DocumentError extends Error {}

// A Sessions folder change the app refuses: a bad path, a folder it can't use, or a switch while Claude works.
export class SessionsFolderError extends Error {}

// A folder the app won't save a Page set to or open one from: not a full path, a file, inside a Sessions folder,
// holding other files, or with an unreadable `page-set.json`. Worded in the Language.
export class PageSetError extends Error {}

// A folder to restore a Session from that the app can't use: not a full path, not there, or not a whole Session.
export class InvalidFolderError extends Error {}

// A Settings change the app refuses: a Model the Model list doesn't offer, or an Effort the Model doesn't support. It
// is answered as any other invalid request.
export class SettingsChangeError extends Error {
  constructor() {
    super("Invalid request.");
  }
}

// A command failed after saving part of its work: Retry sends `command`, which does the rest, instead of the command
// that failed. The page shows `cause`'s message.
export class RetryWithCommandError extends Error {
  constructor(
    readonly command: SessionCommand,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

// A save kept every record but couldn't write the files rendered from them (the glossary file, the Summary file,
// Learn's saved pages): the work is saved, so Retry writes the files again (`writeFiles`) instead of repeating it.
export class FilesNotWrittenError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

// A command the Session's state doesn't allow. It changes nothing and is answered at once, not stored as the error.
export class RuleError extends Error {}

// Breaks a Grill rule (guide §1.3).
export class GrillRuleError extends RuleError {}

// Breaks a Learn rule (guide §1.3).
export class LearnRuleError extends RuleError {}

// Breaks a rule shared by both Modes, such as editing Key ideas once a Mode is past its Briefing.
export class SessionRuleError extends RuleError {}
