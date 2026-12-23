import type { RouteObject } from 'react-router';
import { AppLayout } from '@/components/app-layout';
import { NotFoundPage } from '@/components/not-found-page';

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    // Shown while the first lazy route loads.
    HydrateFallback: () => null,
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('@/features/status/status-page')).StatusPage,
        }),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // The build replaces DEV with false, which drops this page and its demo data.
  ...(import.meta.env.DEV
    ? [
        {
          path: '/dev/ui',
          HydrateFallback: () => null,
          lazy: async () => ({ Component: (await import('@/dev/dev-ui-page')).DevUiPage }),
        },
      ]
    : []),
];
