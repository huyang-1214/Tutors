// The Directions as a Session saves them, on the new-Session form (`store.create`) and when edited (`setDirections`).
import { maxDirectionsLength, type Language } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { SessionRuleError } from "../errors";

// The text trimmed, or a SessionRuleError in the Language when that is longer than the limit.
export function savedDirections(directions: string, language: Language): string {
  const trimmed = directions.trim();
  if (trimmed.length > maxDirectionsLength) {
    throw new SessionRuleError(stringsFor(language).server.directionsTooLong(maxDirectionsLength));
  }
  return trimmed;
}
