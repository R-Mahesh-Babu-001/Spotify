import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { ChevronRight } from '@/components/ui/icons';
import { useSession } from '@/lib/api/session';
import { cx } from '@/lib/cx';
import { allows } from '../access';
import { MainHeader, PageBody, panel } from '../admin-page';
import { NewRequests } from '../admin-shell';
import { groups } from '../destinations';
import { useNewRequests } from '../use-admin';

export function MorePage() {
  const role = useSession((state) => state.user?.role);
  const requests = useNewRequests();
  return (
    <>
      <MainHeader tag={<Badge tone="accent">Back to app</Badge>} />
      <PageBody gap="lg">
        <div className="pt-1">
          <h1 className="text-headline-md">More</h1>
          <p className="mt-0.5 text-body-sm text-muted">Manage catalog, insights &amp; system</p>
        </div>
        {groups.map(({ title, items }) => {
          const shown = items.filter((item) => allows(role, item.role));
          if (shown.length === 0) return null;
          return (
            <section key={title} aria-label={title}>
              <h2 className="mb-2 px-1 text-label-md text-muted">{title}</h2>
              <ul className={cx(panel, 'divide-y divide-raised overflow-hidden')}>
                {shown.map(({ to, label, icon: Icon }) => (
                  <li key={to}>
                    <Link
                      to={to}
                      className="flex min-h-14 items-center justify-between px-3 py-2 -outline-offset-2 transition-colors over:bg-bar"
                    >
                      <span className="flex items-center gap-3">
                        <span className="grid size-touch place-items-center rounded-art bg-bar">
                          <Icon />
                        </span>
                        <span className="text-title-md">{label}</span>
                      </span>
                      <span className="flex items-center gap-2 text-muted">
                        {to === '/admin/requests' && <NewRequests count={requests.data?.new ?? 0} />}
                        <ChevronRight />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </PageBody>
    </>
  );
}
