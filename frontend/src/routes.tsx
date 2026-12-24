import type { RouteObject } from 'react-router';
import { AppLayout } from '@/components/app-layout';
import { NotFoundPage } from '@/components/not-found-page';

const noFallback = () => null;

const status: RouteObject = {
  lazy: async () => ({ Component: (await import('@/features/status/status-page')).StatusPage }),
};

/*
 * Until the music API exists, the listener screens run on a fictional catalog in development.
 * The build replaces DEV with false, which drops these routes and the demo data.
 */
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        HydrateFallback: noFallback,
        lazy: async () => ({ Component: (await import('@/dev/demo-app')).DemoApp }),
        children: [
          { index: true, lazy: async () => ({ Component: (await import('@/features/home/home-page')).HomePage }) },
          { path: 'explore', lazy: async () => ({ Component: (await import('@/features/explore/explore-page')).ExplorePage }) },
          { path: 'genre/:slug', lazy: async () => ({ Component: (await import('@/features/explore/genre-page')).GenrePage }) },
          { path: 'library', lazy: async () => ({ Component: (await import('@/features/library/library-page')).LibraryPage }) },
          { path: 'profile', lazy: async () => ({ Component: (await import('@/features/profile/profile-page')).ProfilePage }) },
          {
            path: 'album/:id',
            lazy: async () => {
              const { CollectionPage } = await import('@/features/collection/collection-page');
              return { element: <CollectionPage kind="album" /> };
            },
          },
          {
            path: 'playlist/:id',
            lazy: async () => {
              const { CollectionPage } = await import('@/features/collection/collection-page');
              return { element: <CollectionPage kind="playlist" /> };
            },
          },
        ],
      },
      {
        path: '/dev/ui',
        HydrateFallback: noFallback,
        lazy: async () => ({ Component: (await import('@/dev/dev-ui-page')).DevUiPage }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  ...developmentRoutes,
  {
    element: <AppLayout />,
    HydrateFallback: noFallback,
    children: [
      ...(import.meta.env.DEV ? [] : [{ index: true, ...status } as RouteObject]),
      { path: 'status', ...status },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
