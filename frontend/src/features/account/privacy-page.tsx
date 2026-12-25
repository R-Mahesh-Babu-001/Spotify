import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { ArrowLeft } from '@/components/ui/icons';
import { useAppConfig } from '@/features/shell/app-config';
import { useGoBack } from '@/hooks/use-go-back';

/** What the app really stores. Update it together with the tracker and the database tables. */
export function PrivacyPage() {
  const goBack = useGoBack();
  const { name } = useAppConfig();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-12">
      <div className="mb-4 flex min-h-15 items-center gap-1">
        <IconButton icon={ArrowLeft} label="Go back" variant="plain" className="-ml-2" onClick={goBack} />
        <h1 className="text-headline-lg">Privacy</h1>
      </div>
      <div className="space-y-8">
        <p className="text-muted">
          {name} records how you use it, to show what you played, to suggest music and to understand how the app is
          used. This page lists everything it records.
        </p>
        <Section title="What you listen to">
          <li>The song, when you started it and where in the app you started it, for example a playlist.</li>
          <li>How many seconds you really heard. Pauses and skipped parts don’t count.</li>
          <li>Whether you finished the song or skipped it.</li>
          <li>A play counts after 30 seconds, or after half of a song shorter than a minute.</li>
        </Section>
        <Section title="Time in the app">
          <li>
            How long you use the app, updated every 30 seconds. The clock stops when the app is hidden and no music is
            playing.
          </li>
          <li>Whether you use Android, iOS or a web browser on another device.</li>
        </Section>
        <Section title="What you search for">
          <li>Words that find nothing are counted, so that the team can add missing music. Your name is not stored.</li>
        </Section>
        <Section title="Your account">
          <li>Your name, your email address and a scrambled form of your password that can’t be turned back.</li>
          <li>The songs you like and the playlists you make.</li>
          <li>For every login, its time and the name of your browser, so that logins can be ended.</li>
          <li>
            Songs you ask for, problems you report and feedback you send, with your name. Messages from the team, and
            whether you opened them.
          </li>
          <li>Your network address, briefly, to stop too many attempts to log in or sign up.</li>
        </Section>
        <Section title="Who can see it">
          <li>You see your recently played songs. Other listeners can’t.</li>
          <li>
            The owner of this app and the team they choose can see your name, email address, what you played and when,
            your time in the app, your devices and the names of your playlists.
          </li>
          <li>What the team changes, for example blocking an account, is written down with the name of who did it.</li>
          <li>Playlists are private until you make them public. Then other listeners can open them.</li>
          <li>There are no ads, and your data isn’t sold. The database and the files are stored by Neon in Singapore.</li>
        </Section>
        <Section title="On this device">
          <li>Your queue, recent searches and events that are still waiting to be sent. Logging out removes them.</li>
          <li>
            Songs you download, with their covers, and the number of your account, so that they play without internet.
            Logging out removes them too.
          </li>
          <li>The app itself, so that it opens without internet, and whether you closed the suggestion to install it.</li>
          <li>The volume and the version of this saved data, which stay. A cookie keeps you logged in.</li>
        </Section>
        <Section title="How long it is kept">
          <li>
            As long as you have an account. You can’t delete your history or account in the app yet. Ask the owner of
            this app, who can delete your account with everything in it.
          </li>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-headline-sm">{title}</h2>
      <ul className="list-disc space-y-2 pl-5 text-body-lg text-muted">{children}</ul>
    </section>
  );
}
