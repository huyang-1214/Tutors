// The Text size the app's text is shown at: a scale of the root element's font size, which every size in rem and em
// follows, while widths in px stay. The Setting is saved by the server; the browser keeps a copy, so main.tsx can show
// the first paint at launch already at it, before the saved one arrives.
import { defaultTextSize, textSizeScales, textSizeSchema, type TextSize } from "../../shared/schemas";

const storageKey = "grill-tutor-text-size";

export function applyTextSize(textSize: TextSize): void {
  const scale = textSizeScales[textSize];
  document.documentElement.style.fontSize = scale === 1 ? "" : `${Math.round(scale * 100)}%`;
  try {
    localStorage.setItem(storageKey, textSize);
  } catch {
    // Storage blocked: launch shows Normal until the saved size arrives.
  }
}

// The browser's copy, or Normal when there is none or it isn't a size.
export function storedTextSize(): TextSize {
  try {
    return textSizeSchema.catch(defaultTextSize).parse(localStorage.getItem(storageKey));
  } catch {
    return defaultTextSize;
  }
}
