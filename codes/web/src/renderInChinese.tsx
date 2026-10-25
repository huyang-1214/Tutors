// For component tests: renders the element as the app shows it with 中文 chosen. Without it, the text is English.
import { render, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import { LanguageProvider } from "./language";

export function renderInChinese(element: ReactElement): RenderResult {
  return render(<LanguageProvider initial="zh">{element}</LanguageProvider>);
}
