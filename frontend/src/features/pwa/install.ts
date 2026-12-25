import { create } from "zustand";
import { deviceType } from "@/features/tracking/tracker";

/** Only Chrome, Edge and other Chromium browsers have this event. */
type InstallEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
};

const HIDDEN_KEY = "lowtide-install-hidden";

type InstallState = {
  /** `browser` can install with one tap. On `ios`, and in the `menu` of Android browsers, people have to do it themselves. */
  way: "browser" | "ios" | "menu" | null;
  /** The listener closed the suggestion on Home. It stays in Profile. */
  hidden: boolean;
};

export const useInstall = create<InstallState>()(() => ({
  way: null,
  hidden: localStorage.getItem(HIDDEN_KEY) !== null,
}));

let event: InstallEvent | null = null;

const byHand = () =>
  (({ ios: "ios", android: "menu", web: null }) as const)[deviceType()];

/** Computers have no Home Screen. */
export const installLabel = () =>
  deviceType() === "web" ? "Install the app" : "Add to Home Screen";

/** Called once at startup: the event comes early, and only once. */
export function watchInstall(): void {
  const installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
  if (installed) return;
  useInstall.setState({ way: byHand() });
  window.addEventListener("beforeinstallprompt", (offered) => {
    offered.preventDefault();
    event = offered as InstallEvent;
    useInstall.setState({ way: "browser" });
  });
  window.addEventListener("appinstalled", () => {
    event = null;
    useInstall.setState({ way: null });
  });
}

export async function install(): Promise<void> {
  const asked = event;
  if (!asked) return;
  event = null; // It works only once. The browser sends a new one if it is still possible.
  useInstall.setState({ way: byHand() });
  await asked.prompt();
}

export function hideInstall(): void {
  localStorage.setItem(HIDDEN_KEY, "1");
  useInstall.setState({ hidden: true });
}
