import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSession } from "@/lib/api/session";
import { endSplash } from "./splash";

const router = {
  state: { initialized: true, navigation: { state: "idle" } },
} as unknown as Parameters<typeof endSplash>[0];
const splash = () => document.getElementById("splash");
let opened: "navigate" | "reload";

beforeEach(() => {
  opened = "navigate";
  vi.useFakeTimers();
  useSession.setState({ status: "out" });
  document.body.innerHTML =
    '<div id="splash"><p id="splash-name">Mahesh Music</p></div>';
  vi.spyOn(performance, "getEntriesByType").mockImplementation(() => [
    { type: opened } as PerformanceNavigationTiming,
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("lasts 2 seconds in total, with the fade", () => {
  const [, fade, wait] =
    /animation: splash-out (\d+)ms (\d+)ms/.exec(
      readFileSync("index.html", "utf8"),
    ) ?? [];
  expect(Number(fade) + Number(wait)).toBe(2000);
});

it("is removed when its own animation ends, not when the name has moved in", () => {
  endSplash(router);
  document
    .getElementById("splash-name")
    ?.dispatchEvent(new Event("animationend", { bubbles: true }));
  vi.advanceTimersByTime(1900);
  expect(splash()).not.toBeNull();
  splash()?.dispatchEvent(new Event("animationend", { bubbles: true }));
  expect(splash()).toBeNull();
});

it("is removed when it ended before the app had loaded", () => {
  splash()?.setAttribute("style", "visibility: hidden");
  endSplash(router);
  expect(splash()).toBeNull();
});

it("does not hold up a page that is loaded again", () => {
  opened = "reload";
  endSplash(router);
  vi.advanceTimersByTime(50);
  expect(splash()).toBeNull();
});
