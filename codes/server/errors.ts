// Errors the API maps to status codes: not found → 404, name and Document problems → 400, rule errors → 409.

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

export class SessionNameError extends Error {}

export class DocumentError extends Error {}

// A command the Session's state doesn't allow. It changes nothing and is answered at once, not stored as the error.
export class RuleError extends Error {}

// Breaks a Grill rule (guide §1.3).
export class GrillRuleError extends RuleError {}

// Breaks a rule shared by both Modes, such as editing Key ideas once a Mode is past its Briefing.
export class SessionRuleError extends RuleError {}
