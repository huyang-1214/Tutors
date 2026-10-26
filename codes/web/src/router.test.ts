// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  copyPagePath,
  forgetSession,
  homePath,
  modeButtonPath,
  rememberSession,
  sessionPagePath,
  settingsPath,
  useRoute,
  welcomePath,
  type Route,
} from "./router";

afterEach(() => history.replaceState(null, "", "/"));

function routeAt(url: string): Route {
  history.replaceState(null, "", url);
  return renderHook(() => useRoute()).result.current;
}

describe("the router, with the Welcome page at the root and Learn as the default Mode", () => {
  it("gives Learn the bare Session paths and Grill the /grill ones", () => {
    expect(welcomePath).toBe("/");
    expect([homePath("learn"), homePath("grill")]).toEqual(["/learn", "/grill"]);
    expect(sessionPagePath("Water cycle", "learn")).toBe("/sessions/Water%20cycle");
    expect(sessionPagePath("Water cycle", "learn", "i2")).toBe("/sessions/Water%20cycle?idea=i2");
    expect(sessionPagePath("Water cycle", "grill")).toBe("/sessions/Water%20cycle/grill");
    expect(copyPagePath("Water cycle", "learn")).toBe("/learn?copyFrom=Water%20cycle");
    expect(copyPagePath("Water cycle", "grill")).toBe("/grill?copyFrom=Water%20cycle");
  });

  it.each<[string, Route]>([
    ["/", { page: "welcome", mode: null }],
    ["/learn", { page: "home", mode: "learn" }],
    ["/learn?copyFrom=Water%20cycle", { page: "home", mode: "learn", copyFrom: "Water cycle" }],
    ["/grill", { page: "home", mode: "grill" }],
    ["/grill?copyFrom=Water%20cycle", { page: "home", mode: "grill", copyFrom: "Water cycle" }],
    ["/sessions/Water%20cycle", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/sessions/Water%20cycle?idea=i2", { page: "session", mode: "learn", sessionId: "Water cycle", ideaId: "i2" }],
    ["/sessions/Water%20cycle/grill", { page: "session", mode: "grill", sessionId: "Water cycle" }],
    ["/sessions/Water%20cycle/learn", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/nowhere", { page: "welcome", mode: null }],
    ["/settings", { page: "settings", mode: null }],
  ])("reads %s", (url, route) => {
    expect(routeAt(url)).toEqual(route);
  });
});

describe("the Welcome and Settings pages, which belong to no Mode", () => {
  it.each([welcomePath, settingsPath])("lead the Mode buttons from %s to the remembered Session or home", (path) => {
    const page = routeAt(path);
    rememberSession("grill", "Water cycle");

    expect(modeButtonPath("grill", page)).toBe("/sessions/Water%20cycle/grill");
    expect(modeButtonPath("learn", page)).toBe("/learn");
    forgetSession("Water cycle");
  });

  it("gives Settings its own path", () => {
    expect(settingsPath).toBe("/settings");
  });
});
