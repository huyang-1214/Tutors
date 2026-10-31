// For component tests: a crawl's events stream as the test plays it. Stub it in with
// `vi.stubGlobal("EventSource", FakeEventSource)`; each EventSource opened is kept, and `emit` sends it a view.
import { act } from "@testing-library/react";
import type { CrawlView } from "../../shared/schemas";

export class FakeEventSource {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;
  constructor(readonly url: string) {
    FakeEventSource.opened.push(this);
  }
  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }
  emit(view: CrawlView): void {
    act(() => this.onmessage?.({ data: JSON.stringify(view) }));
  }
}
