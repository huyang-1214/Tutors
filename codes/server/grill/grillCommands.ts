// Grill's command handlers. Each reads the records, says what Claude is doing, calls the Tutor and saves the result.
import type { GrillTutor } from "../claude/tutor";
import type { CommandHandler } from "../sessions/service";
import type { SessionStore } from "../sessions/store";

export function createGrillCommands(store: SessionStore, tutor: GrillTutor): CommandHandler {
  return async (sessionId, command, context) => {
    switch (command.type) {
      case "start": {
        // Already started (a second tab, or a Retry racing the first start): nothing to do.
        if ((await store.readGrill(sessionId)) !== null) return;
        const session = await store.read(sessionId);
        context.setBusy("Reading documents…");
        const briefed = await tutor.brief({ session, sessionFolder: store.sessionFolder(sessionId) });
        await store.write({
          ...session,
          briefing: { summary: briefed.summary },
          ideas: briefed.ideas,
          glossary: briefed.glossary,
        });
        await store.writeGrill(sessionId, { stage: "briefing", sdkSessionId: briefed.sdkSessionId });
        return;
      }
    }
  };
}
