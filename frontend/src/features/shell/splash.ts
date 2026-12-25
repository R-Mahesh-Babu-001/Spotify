import type { DataRouter } from "react-router";
import { appName } from "./app-config";
import { APP_NAME } from "@/lib/app-name";
import { useSession } from "@/lib/api/session";

/** Removes the splash screen of index.html, which ends by itself after 2 seconds. */
export function endSplash(router: Pick<DataRouter, "state">): void {
  const splash = document.getElementById("splash");
  if (!splash) return;
  const name = document.getElementById("splash-name");
  if (name && appName() !== APP_NAME) name.textContent = appName();

  if (getComputedStyle(splash).visibility === "hidden") {
    splash.remove(); // It ended before this script arrived.
    return;
  }
  splash.addEventListener("animationend", (event) => {
    if (event.target === splash) splash.remove();
  });

  // Loading the page again does not open the app, so it doesn't have to wait.
  const [visit] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  if (visit?.type !== "reload") return;
  const timer = setInterval(() => {
    const { initialized, navigation } = router.state;
    const ready =
      initialized &&
      navigation.state === "idle" &&
      useSession.getState().status !== "checking";
    if (ready) splash.remove();
    if (!splash.isConnected) clearInterval(timer);
  }, 50);
}
