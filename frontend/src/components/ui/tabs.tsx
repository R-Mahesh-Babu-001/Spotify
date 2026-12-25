import { Tabs as Radix } from 'radix-ui';
import type { ReactNode } from 'react';

type Tab = { value: string; label: string; content: ReactNode; disabled?: boolean };
type TabsProps = { label: string; tabs: readonly Tab[]; defaultValue?: string; className?: string };

export function Tabs({ label, tabs, defaultValue, className }: TabsProps) {
  const initial = defaultValue ?? tabs[0]?.value;
  return (
    <Radix.Root {...(initial ? { defaultValue: initial } : {})} className={className}>
      <Radix.List aria-label={label} className="flex gap-2 overflow-x-auto overflow-y-hidden">
        {tabs.map((tab) => (
          <Radix.Trigger
            key={tab.value}
            value={tab.value}
            disabled={tab.disabled ?? false}
            className="min-h-touch shrink-0 rounded-t-art border-b-2 px-2 border-transparent text-body-md font-semibold text-muted transition -outline-offset-2 disabled:opacity-45 data-[state=active]:border-ink data-[state=active]:text-ink over:text-ink dense:min-h-10"
          >
            {tab.label}
          </Radix.Trigger>
        ))}
      </Radix.List>
      {tabs.map((tab) => (
        <Radix.Content key={tab.value} value={tab.value} className="rounded-panel pt-4">
          {tab.content}
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
