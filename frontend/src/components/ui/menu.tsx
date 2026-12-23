import type { LucideIcon } from 'lucide-react';
import { DropdownMenu as Radix } from 'radix-ui';
import type { ReactElement } from 'react';
import { cx } from '@/lib/cx';

export type MenuItem =
  | 'separator'
  | {
      label: string;
      icon?: LucideIcon;
      onSelect: () => void;
      disabled?: boolean;
      destructive?: boolean;
    };

type MenuProps = {
  trigger: ReactElement;
  items: readonly MenuItem[];
  align?: 'start' | 'end';
};

export function Menu({ trigger, items, align = 'end' }: MenuProps) {
  return (
    <Radix.Root>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 animate-fade-in overflow-y-auto rounded-panel bg-raised p-1 ring-1 ring-control/40 data-[state=closed]:animate-fade-out"
        >
          {items.map((item, index) => {
            if (item === 'separator') {
              return (
                <Radix.Separator key={`separator-${String(index)}`} className="mx-3 my-1 h-px bg-control/40" />
              );
            }
            const Icon = item.icon;
            return (
              <Radix.Item
                key={item.label}
                disabled={item.disabled ?? false}
                onSelect={item.onSelect}
                className={cx(
                  'flex min-h-touch cursor-pointer items-center gap-3 rounded-art px-3 text-sm outline-none data-disabled:cursor-default data-disabled:opacity-45 data-highlighted:bg-ink data-highlighted:text-canvas dense:min-h-9',
                  item.destructive && 'text-error',
                )}
              >
                {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                {item.label}
              </Radix.Item>
            );
          })}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
