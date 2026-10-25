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
  type Route,
} from "./router";

afterEach(() => history.replaceState(null, "", "/"));

function routeAt(url: string): Route {
  history.replaceState(null, "", url);
  return renderHook(() => useRoute()).result.current;
}

describe("the router, with Learn as the default Mode", () => {
  it("gives Learn the bare paths and Grill the /grill ones", () => {
    expect([homePath("learn"), homePath("grill")]).toEqual(["/", "/grill"]);
    expect(sessionPagePath("Water cycle", "learn")).toBe("/sessions/Water%20cycle");
    expect(sessionPagePath("Water cycle", "learn", "i2")).toBe("/sessions/Water%20cycle?idea=i2");
    expect(sessionPagePath("Water cycle", "grill")).toBe("/sessions/Water%20cycle/grill");
    expect(copyPagePath("Water cycle", "grill")).toBe("/grill?copyFrom=Water%20cycle");
  });

  it.each<[string, Route]>([
    ["/", { page: "home", mode: "learn" }],
    ["/?copyFrom=Water%20cycle", { page: "home", mode: "learn", copyFrom: "Water cycle" }],
    ["/grill", { page: "home", mode: "grill" }],
    ["/sessions/Water%20cycle", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/sessions/Water%20cycle?idea=i2", { page: "session", mode: "learn", sessionId: "Water cycle", ideaId: "i2" }],
    ["/sessions/Water%20cycle/grill", { page: "session", mode: "grill", sessionId: "Water cycle" }],
    ["/learn", { page: "home", mode: "learn" }],
    ["/sessions/Water%20cycle/learn", { page: "session", mode: "learn", sessionId: "Water cycle" }],
    ["/nowhere", { page: "home", mode: "learn" }],
    ["/settings", { page: "settings", mode: null }],
  ])("reads %s", (url, route) => {
    expect(routeAt(url)).toEqual(route);
  });
});

describe("the Settings page, which belongs to no Mode", () => {
  it("has its own path, and the Mode buttons go to the remembered Session or home", () => {
    const settings = routeAt(settingsPath);
    rememberSession("grill", "Water cycle");

    expect(settingsPath).toBe("/settings");
    expect(modeButtonPath("grill", settings)).toBe("/sessions/Water%20cycle/grill");
    expect(modeButtonPath("learn", settings)).toBe("/");
    forgetSession("Water cycle");
  });
});
