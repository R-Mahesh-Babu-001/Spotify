import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useToastStore } from "@/components/ui/toast-store";
import { usePlayerStore } from "@/features/player/player-store";
import {
  hideInstall,
  install,
  installLabel,
  useInstall,
  watchInstall,
} from "./install";
import { startServiceWorker } from "./update";

const toasts = () => useToastStore.getState().toasts;
const reload = vi.fn();
let worker: { postMessage: ReturnType<typeof vi.fn> };
let container: EventTarget;

beforeEach(() => {
  vi.stubEnv("PROD", true);
  reload.mockReset();
  vi.stubGlobal("location", { reload });
  worker = { postMessage: vi.fn() };
  const registration = Object.assign(new EventTarget(), {
    waiting: worker,
    installing: null,
  });
  container = Object.assign(new EventTarget(), {
    controller: {},
    register: vi.fn(() => Promise.resolve(registration)),
  });
  Object.defineProperty(navigator, "serviceWorker", {
    value: container,
    configurable: true,
  });
  useToastStore.setState({ toasts: [] });
  usePlayerStore.setState({ status: "paused" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  usePlayerStore.setState(usePlayerStore.getInitialState());
});

it("offers an update, and reloads only after the listener agreed", async () => {
  await startServiceWorker();
  expect(toasts()[0]).toMatchObject({
    lasting: true,
    action: { label: "Update" },
  });
  expect(worker.postMessage).not.toHaveBeenCalled();
  toasts()[0]?.action?.onClick();
  expect(worker.postMessage).toHaveBeenCalledWith("update");
  expect(reload).not.toHaveBeenCalled();
  container.dispatchEvent(new Event("controllerchange"));
  expect(reload).toHaveBeenCalledOnce();
});

it("never interrupts music, neither to ask nor to reload", async () => {
  usePlayerStore.setState({ status: "playing" });
  await startServiceWorker();
  expect(toasts()).toHaveLength(0);
  usePlayerStore.setState({ status: "paused" });
  expect(toasts()).toHaveLength(1);
  toasts()[0]?.action?.onClick();
  usePlayerStore.setState({ status: "playing" });
  container.dispatchEvent(new Event("controllerchange"));
  expect(reload).not.toHaveBeenCalled();
  usePlayerStore.setState({ status: "paused" });
  expect(reload).toHaveBeenCalledOnce();
});

it("says nothing on the first visit", async () => {
  Object.assign(container, { controller: null });
  vi.useFakeTimers();
  const started = startServiceWorker();
  await vi.runAllTimersAsync();
  await started;
  vi.useRealTimers();
  expect(toasts()).toHaveLength(0);
});

it("installs once with the event of the browser, and remembers a closed suggestion", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  watchInstall();
  expect(useInstall.getState().way).toBeNull();
  const prompt = vi.fn(() => Promise.resolve({ outcome: "accepted" }));
  const event = Object.assign(
    new Event("beforeinstallprompt", { cancelable: true }),
    { prompt },
  );
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(useInstall.getState().way).toBe("browser");
  await install();
  await install();
  expect(prompt).toHaveBeenCalledOnce();
  expect(useInstall.getState().way).toBeNull();
  hideInstall();
  expect(localStorage.getItem("lowtide-install-hidden")).toBe("1");
});

it("explains how on an Android browser that offers nothing, and offers nothing in the installed app", () => {
  vi.stubGlobal("navigator", {
    userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/150 Mobile",
    maxTouchPoints: 5,
  });
  expect(installLabel()).toBe("Add to Home Screen");
  useInstall.setState({ way: null });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  watchInstall();
  expect(useInstall.getState().way).toBeNull();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  watchInstall();
  expect(useInstall.getState().way).toBe("menu");
  window.dispatchEvent(new Event("appinstalled"));
  expect(useInstall.getState().way).toBeNull();
});
