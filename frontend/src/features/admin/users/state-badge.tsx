import { Badge } from '@/components/ui/badge';
import type { Schemas } from '../use-admin';

const states = {
  active: { label: 'Active', tone: 'accent' },
  new: { label: 'New', tone: 'fresh' },
  inactive: { label: 'Inactive', tone: 'neutral' },
  blocked: { label: 'Blocked', tone: 'danger' },
} as const;

export function StateBadge({ state, dot = false }: { state: Schemas['UserState']; dot?: boolean }) {
  const { label, tone } = states[state];
  return (
    <Badge tone={tone} dot={dot}>
      {label}
    </Badge>
  );
}
