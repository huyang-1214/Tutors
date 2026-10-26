// The translateSession command (ADR 0005): every piece of the Session with no version in the current Language is
// translated into it, one Claude call per piece in translation order, the Briefing first so its translated glossary is
// given to every later piece. Each piece is saved as soon as it passes the checks (which renders its files again), so
// the learner sees it translated at once and nothing done is lost or paid for twice.
import type { Language, SharedCommand, TranslationPiece } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import type { ServerStrings } from "../../shared/strings/server";
import { missingPieces, modesOf, pieceName, savedIn } from "../../shared/translationPieces";
import type { SessionRecords } from "../../shared/translations";
import { ClaudeReplyError } from "../claude/stepCaller";
import type { Translator } from "../claude/translator";
import { RuleError, SessionNotFoundError, SessionRuleError } from "../errors";
import type { CommandHandler } from "./service";
import type { SessionStore } from "./store";

export type TranslateSessionCommand = Extract<SharedCommand, { type: "translateSession" }>;

// `language` is read before each piece: a switch stops the translation after the piece in progress.
export function createTranslateSession(
  store: SessionStore,
  translator: Translator,
  language: () => Language,
): CommandHandler<TranslateSessionCommand> {
  return async (sessionId, _command, context) => {
    const target = language();
    const pieces = missingPieces(await store.readRecords(sessionId), target);
    if (pieces.length === 0) throw new SessionRuleError(stringsFor(target).server.translation.nothingMissing);

    // A piece whose reply fails the checks twice stays untranslated, and the rest carry on.
    const failed: { piece: TranslationPiece; error: ClaudeReplyError }[] = [];
    // The failed pieces, named in the Language of the moment.
    const failedNames = (strings: ServerStrings["translation"]) =>
      failed.map(({ piece }) => pieceName(strings.pieces, piece));
    try {
      for (const [index, piece] of pieces.entries()) {
        if (language() !== target) break;
        // A Start over of the piece's Mode cancels the translation while it is on that piece.
        context.workingFor(modesOf(piece));
        if (context.signal.aborted) return;
        context.setBusy(stringsFor(target).server.busy.translating(index + 1, pieces.length), {
          done: index,
          total: pieces.length,
        });
        // Read afresh, so each piece is given the glossary as the pieces before it left it.
        const records = await store.readRecords(sessionId);
        let translated: SessionRecords;
        try {
          translated = await translator.translatePiece({
            records,
            piece,
            target,
            sessionFolder: store.sessionFolder(sessionId),
            signal: context.signal,
          });
        } catch (error) {
          if (!(error instanceof ClaudeReplyError)) throw error;
          failed.push({ piece, error });
          continue;
        }
        if (translated !== records) await store.writeRecords(sessionId, keeping(piece, translated));
      }
    } catch (error) {
      // Any other error ends the run at once. The pieces that failed before it are still named, so the learner knows
      // them; a refusal or a Session gone is answered as it is.
      if (failed.length === 0 || error instanceof RuleError || error instanceof SessionNotFoundError) throw error;
      const strings = stringsFor(language()).server.translation;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(strings.stopped(failedNames(strings), reason), { cause: error });
    }

    // Retry sends the command again, which translates only what is still missing.
    if (failed.length > 0) {
      const strings = stringsFor(language()).server.translation;
      throw new Error(strings.failed(failedNames(strings)), { cause: failed[0]?.error });
    }
  };
}

// Of the records, the one that keeps the piece: the only one its translation changed.
function keeping(piece: TranslationPiece, { session, grill, learn }: SessionRecords): Partial<SessionRecords> {
  return { session: { session }, grill: { grill }, learn: { learn } }[savedIn(piece)];
}
