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
];
