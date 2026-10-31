import { useEffect, useId, type ReactElement, type ReactNode } from "react";

// A dialog: a centred card on the overlay, named by its heading. Escape or a click outside the card cancels. A
// `className` sizes a card that needs more room.
export function Dialog({
  title,
  onCancel,
  className,
  children,
}: {
  title: ReactNode;
  className?: string;
  onCancel: () => void;
  children: ReactNode;
}): ReactElement {
  const titleId = useId();
  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", cancelOnEscape);
    return () => window.removeEventListener("keydown", cancelOnEscape);
  }, [onCancel]);

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className={className === undefined ? "dialog" : `dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
