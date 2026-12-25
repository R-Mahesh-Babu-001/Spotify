import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Install, IosShare, X } from "@/components/ui/icons";
import { useAppConfig } from "@/features/shell/app-config";
import { hideInstall, install, installLabel, useInstall } from "./install";

/** Installs, or explains how to. Not shown when the app is installed or the browser can't do it. */
export function InstallApp({
  children,
}: {
  children: (start: () => void) => React.ReactNode;
}) {
  const way = useInstall((state) => state.way);
  const [explaining, setExplaining] = useState(false);
  const { name } = useAppConfig();
  if (!way) return null;
  return (
    <>
      {children(() => {
        if (way === "browser") void install();
        else setExplaining(true);
      })}
      <Dialog
        open={explaining}
        onOpenChange={setExplaining}
        title={installLabel()}
        actions={
          <Button
            onClick={() => {
              setExplaining(false);
            }}
          >
            Got it
          </Button>
        }
      >
        <ol className="list-decimal space-y-3 pl-5">
          {way === "ios" ? (
            <li>
              Press Share{" "}
              <IosShare className="inline size-5 align-text-bottom text-accent" />{" "}
              in Safari. It may be in the menu with three dots.
            </li>
          ) : (
            <li>Open the menu of your browser, the three dots at the top.</li>
          )}
          <li>Choose “Add to Home Screen”. You may have to scroll down.</li>
          <li>Press Add, then open {name} from your Home Screen and log in.</li>
        </ol>
      </Dialog>
    </>
  );
}

/** The suggestion on Home. */
export function InstallCard() {
  const hidden = useInstall((state) => state.hidden);
  const { name } = useAppConfig();
  if (hidden) return null;
  return (
    <InstallApp>
      {(start) => (
        <section
          aria-label={installLabel()}
          className="flex items-center gap-3 rounded-panel bg-surface py-2 pr-1 pl-4"
        >
          <Install className="size-6 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 text-body-md">
            <span className="block text-title-sm">{installLabel()}</span>
            Open {name} like any other app, also without internet.
          </p>
          <Button variant="secondary" onClick={start}>
            Add
          </Button>
          <IconButton
            icon={X}
            label="Hide this suggestion"
            onClick={hideInstall}
          />
        </section>
      )}
    </InstallApp>
  );
}
