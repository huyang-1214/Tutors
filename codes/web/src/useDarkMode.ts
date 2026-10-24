import { useCallback, useEffect, useState } from "react";

const storageKey = "grill-tutor-dark-mode";
// Keeps every hook instance in sync when one of them toggles.
const changeEvent = "grill-tutor-dark-mode-change";

function readDarkMode(): boolean {
  try {
    return localStorage.getItem(storageKey) === "true";
  } catch {
    return false;
  }
}

export function useDarkMode(): [boolean, (dark: boolean) => void] {
  const [dark, setDarkState] = useState(readDarkMode);

  useEffect(() => {
    const sync = (event: Event): void => setDarkState((event as CustomEvent<boolean>).detail);
    window.addEventListener(changeEvent, sync);
    return () => window.removeEventListener(changeEvent, sync);
  }, []);

  const setDark = useCallback((next: boolean) => {
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
    window.dispatchEvent(new CustomEvent(changeEvent, { detail: next }));
  }, []);

  return [dark, setDark];
}
