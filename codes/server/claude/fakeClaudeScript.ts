// Plausible placeholder replies for every step, so `npm run dev:fake` can click through the UI without tokens.
import type { ClaudeScript } from "./scriptedRunner";

export const fakeClaudeScript: ClaudeScript = (request) => {
  switch (request.step) {
    case "brief": {
      const file = request.context.documents[0]?.name ?? "document";
      const idea = (n: number) => ({
        title: `Placeholder idea ${n}`,
        description: `Fake Claude's key idea ${n}, standing in for one the documents would give.`,
        sources: [{ file, page: n }],
      });
      return {
        summary:
          "This is fake Claude's Briefing: no documents were read and no tokens were spent. " +
          "It stands in for a plain summary of what the documents are about and why they matter.",
        ideas: [1, 2, 3, 4, 5].map(idea),
        glossary: [{ term: "Placeholder", definition: "Text that stands in for the real thing.", source: { file } }],
      };
    }
    case "findSources":
      // An idea with "nowhere" in its title isn't found, so the "not in documents" path can be clicked through too.
      return {
        ideas: request.context.ideas.map(({ id, title }) => ({
          ideaId: id,
          sources: /nowhere/i.test(title) ? [] : [{ file: "placeholder.pdf", page: 1 }],
        })),
      };
    case "buildRound":
      return {
        questions: request.context.slots.map(({ number, ideas }) => ({
          number,
          text: `In a sentence, what is one thing the documents say about “${ideas.map(({ title }) => title).join("” and “")}”?`,
        })),
      };
  }
};
