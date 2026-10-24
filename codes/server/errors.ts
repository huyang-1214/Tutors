// Errors the API maps to status codes: not found → 404, name and Document problems → 400.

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
