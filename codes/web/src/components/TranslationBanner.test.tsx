// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionCommand, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { TranslationBanner, TranslationVisit } from "./TranslationBanner";

afterEach(cleanup);

const offered: SessionView = {
  session: {
    id: "Water cycle",
    title: "Water cycle",
    createdAt: "2026-10-24T10:00:00.000Z",
    updatedAt: "2026-10-24T10:00:00.000Z",
    model: "claude-opus-5-5",
    directions: "",
    files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
    briefing: { summary: "Water moves between sea, sky and land." },
    ideas: [],
    glossary: [],
    notes: [],
  },
  grill: null,
  learn: null,
  translation: { missingPieces: 14, minutes: 6 },
  busy: null,
  error: null,
};

function sender() {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return null;
  });
  return { sent, send };
}

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const banner = () => screen.queryByRole("region", { name: "Translation" });

describe("the translation banner", () => {
  it("offers to translate the pieces in the other Language, with the count and the minutes", () => {
    render(<TranslationBanner view={offered} send={sender().send} />);

    expect(banner()?.textContent).toBe(
      "Parts of this Session are in 中文. Translate them into English? (14 pieces, about 6 minutes)TranslateNot now",
    );
  });

  it("counts one piece and one minute in the singular", () => {
    render(
      <TranslationBanner view={{ ...offered, translation: { missingPieces: 1, minutes: 1 } }} send={sender().send} />,
    );

    expect(screen.getByText(/Parts of this Session/).textContent).toBe(
      "Parts of this Session are in 中文. Translate them into English? (1 piece, about 1 minute)",
    );
  });

  it("isn't shown when nothing is missing in the current Language", () => {
    render(<TranslationBanner view={{ ...offered, translation: null }} send={sender().send} />);

    expect(banner()).toBeNull();
  });

  it("sends translateSession on Translate", async () => {
    const { sent, send } = sender();
    render(<TranslationBanner view={offered} send={send} />);

    await userEvent.setup().click(button("Translate"));

    expect(sent).toEqual([{ type: "translateSession" }]);
  });

  it("shows the progress while the translation runs, and can't be pressed while Claude does other work", () => {
    const translating: SessionView["busy"] = {
      command: { type: "translateSession" },
      message: "Translating 3 of 14…",
      progress: { done: 2, total: 14 },
    };
    const { rerender } = render(<TranslationBanner view={{ ...offered, busy: translating }} send={sender().send} />);
    expect(banner()?.textContent).toBe("⏳ Translating 3 of 14…");
    expect(screen.queryAllByRole("button")).toEqual([]);
    const bar = screen.getByRole("progressbar", { name: "Translating 3 of 14…" });
    expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemax")]).toEqual(["2", "14"]);

    // Its last piece done, nothing is offered any more, but the run is still finishing.
    rerender(<TranslationBanner view={{ ...offered, translation: null, busy: translating }} send={sender().send} />);
    expect(banner()?.textContent).toBe("⏳ Translating 3 of 14…");

    rerender(
      <TranslationBanner
        view={{ ...offered, busy: { command: { type: "nextRound" }, message: "Building the next round…" } }}
        send={sender().send}
      />,
    );
    expect(button("Translate").disabled).toBe(true);
    expect(button("Not now").disabled).toBe(false);
  });

  it("stays hidden after Not now for this visit, across the page's screens, and comes back on the next visit", async () => {
    // A page whose screen changes, as Grill's does from the Briefing to a Round.
    function Page(): ReactElement {
      const [screenNumber, setScreenNumber] = useState(1);
      return (
        <TranslationVisit>
          <TranslationBanner key={screenNumber} view={offered} send={sender().send} />
          <button type="button" onClick={() => setScreenNumber(screenNumber + 1)}>
            Next screen
          </button>
        </TranslationVisit>
      );
    }
    const user = userEvent.setup();
    const { unmount } = render(<Page />);

    await user.click(button("Not now"));
    expect(banner()).toBeNull();
    await user.click(button("Next screen"));
    expect(banner()).toBeNull();

    unmount();
    render(<Page />);
    expect(banner()).not.toBeNull();
  });
});

describe("the translation banner in Chinese", () => {
  it("offers to translate the English pieces into Chinese", async () => {
    const { sent, send } = sender();
    renderInChinese(<TranslationBanner view={offered} send={send} />);

    expect(screen.getByRole("region", { name: "翻译" }).textContent).toBe(
      "本会话有部分内容是英文。要把它们翻译成中文吗？（14 项，约 6 分钟）翻译以后再说",
    );
    await userEvent.setup().click(button("翻译"));
    expect(sent).toEqual([{ type: "translateSession" }]);
    await userEvent.setup().click(button("以后再说"));
    expect(screen.queryByRole("region", { name: "翻译" })).toBeNull();
  });
});
