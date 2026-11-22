// A Mode's Claude conversation as its progress keeps it: the id every later call resumes, and the Directions edit it
// knows of, so it is told of a newer one once (`directionsNews`).
import type { GrillProgress, LearnProgress, Session } from "../../shared/schemas";

export type Conversation = Pick<GrillProgress & LearnProgress, "sdkSessionId" | "directionsToldAt">;

// The conversation a Mode's next call continues, from its progress.
export function conversationOf(progress: Conversation): Conversation {
  return { sdkSessionId: progress.sdkSessionId, directionsToldAt: progress.directionsToldAt };
}

// The conversation after a Claude call in it, to save on the Mode's progress: the call began it with the Directions
// as they stand, or told it of their last edit. `session` is the one the call was made with.
export function conversationAfter(session: Session, sdkSessionId: string): Conversation {
  const { directionsChangedAt } = session;
  return directionsChangedAt === undefined ? { sdkSessionId } : { sdkSessionId, directionsToldAt: directionsChangedAt };
}
