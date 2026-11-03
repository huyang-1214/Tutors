// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  copyPagePath,
  forgetSession,
  homePath,
  modeButtonPath,
  modePagePath,
  rememberSession,
  sessionPagePath,
  settingsPath,
  useRoute,
  type Route,
} from "./router";

afterEach(() => history.replaceState(null, "", "/"));

function routeAt(url: string): Route {
  history.replaceState(null, "", url);
  return renderHook(() => useRoute()).result.current;
}

describe("the router, with Home at the root and Learn as the default Mode", () => {
  it("gives Learn the bare Session paths and Grill the /grill ones, and copies on Home", () => {
    expect(homePath).toBe("/");
    expect([modePagePath("learn"), modePagePath("grill")]).toEqual(["/learn", "/grill"]);
    expect(sessionPagePath("Water cycle", "learn")).toBe("/sessions/Water%20cycle");
    expect(sessionPagePath("Water cycle", "learn", "i2")).toBe("/sessions/Water%20cycle?idea=i2");
    expect(sessionPagePath("Water cycle", "grill")).toBe("/sessions/Water%20cycle/grill");
    expect(copyPagePath("Water cycle · v2")).toBe("/?copyFrom=Water%20cycle%20%C2%B7%20v2");
  });

  it.each<[string, Route]>([
    ["/", { page: "home", mode: null }],
    ["/?copyFrom=Water%20cycle", { page: "home", mode: null, copyFrom: "Water cycle" }],
    ["/?copyFrom=", { page: "home", mode: null }],
    ["/learn", { page: "modePage", mode: "learn" }],
    ["/grill", { page: "modePage", mode: "grill" }],
    // The old copy paths, from before Home made the Sessions, open Home copying.
    ["/learn?copyFrom=Water%20cycle", { page: "home", mode: null, copyFrom: "Water cycle" }],
    ["/grill?copyFrom=Water%20cycle", { page: "home", mode: null, copyFrom: "Water cycle" }],
    ["/sessions/Water%20cycle", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/sessions/Water%20cycle?idea=i2", { page: "session", mode: "learn", sessionId: "Water cycle", ideaId: "i2" }],
    ["/sessions/Water%20cycle/grill", { page: "session", mode: "grill", sessionId: "Water cycle" }],
    ["/sessions/Water%20cycle/learn", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/nowhere", { page: "home", mode: null }],
    ["/settings", { page: "settings", mode: null }],
  ])("reads %s", (url, route) => {
    expect(routeAt(url)).toEqual(route);
  });
});

describe("the left bar's Mode buttons", () => {
  it.each([homePath, `${homePath}?copyFrom=Tides`, settingsPath])(
    "lead from %s, which belongs to no Mode, to the remembered Session or the Mode page",
    (path) => {
      const page = routeAt(path);
      rememberSession("grill", "Water cycle");

      expect(modeButtonPath("grill", page)).toBe("/sessions/Water%20cycle/grill");
      expect(modeButtonPath("learn", page)).toBe("/learn");
      forgetSession("Water cycle");
    },
  );

  it("lead within a Mode to its page, and to the other Mode's remembered Session", () => {
    rememberSession("learn", "Tides");
    rememberSession("grill", "Water cycle");

    expect(modeButtonPath("grill", routeAt("/sessions/Water%20cycle/grill"))).toBe("/grill");
    expect(modeButtonPath("grill", routeAt("/learn"))).toBe("/sessions/Water%20cycle/grill");
    expect(modeButtonPath("learn", routeAt("/learn"))).toBe("/learn");
    forgetSession("water CYCLE");
    expect(modeButtonPath("grill", routeAt("/learn"))).toBe("/grill");
    forgetSession("Tides");
  });

  it("gives Settings its own path", () => {
    expect(settingsPath).toBe("/settings");
  });
});
