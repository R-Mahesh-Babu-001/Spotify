import type { RouteObject } from 'react-router';
import { NotFoundPage } from '@/components/not-found-page';
import type { CollectionKind } from '@/features/collection/use-collection';
import { RequireLogin, RequireLogout } from '@/features/auth/auth-gate';

const noFallback = () => null;
const authPages = () => import('@/features/auth/auth-pages');
const collection = (kind: CollectionKind) => async () => {
  const { CollectionPage } = await import('@/features/collection/collection-page');
  return { element: <CollectionPage kind={kind} /> };
};

/* The build replaces DEV with false, which drops the component overview and its demo data. */
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/dev/ui', lazy: async () => ({ Component: (await import('@/dev/dev-ui-page')).DevUiPage }) }]
  : [];

export const routes: RouteObject[] = [
  {
    HydrateFallback: noFallback,
    children: [
      {
        element: <RequireLogin />,
        children: [
          {
            lazy: async () => ({ Component: (await import('@/features/shell/app-shell')).AppShell }),
            children: [
              { index: true, lazy: async () => ({ Component: (await import('@/features/home/home-page')).HomePage }) },
              {
                path: 'section/:id',
                lazy: async () => ({ Component: (await import('@/features/home/section-page')).SectionPage }),
              },
              {
                path: 'search',
                lazy: async () => ({ Component: (await import('@/features/search/search-page')).SearchPage }),
              },
              {
                path: 'library',
                lazy: async () => ({ Component: (await import('@/features/library/library-page')).LibraryPage }),
              },
              { path: 'liked', lazy: collection('liked') },
              { path: 'recent', lazy: collection('recent') },
              { path: 'playlist/:id', lazy: collection('playlist') },
              { path: 'album/:id', lazy: collection('album') },
              { path: 'artist/:id', lazy: collection('artist') },
              { path: 'genre/:id', lazy: collection('genre') },
              {
                path: 'now-playing',
                lazy: async () => ({
                  Component: (await import('@/features/player/now-playing-page')).NowPlayingPage,
                }),
              },
              {
                path: 'notifications',
                lazy: async () => ({
                  Component: (await import('@/features/shell/notifications-page')).NotificationsPage,
                }),
              },
              {
                path: 'profile',
                lazy: async () => ({ Component: (await import('@/features/account/profile-page')).ProfilePage }),
              },
            ],
          },
        ],
      },
      {
        element: <RequireLogout />,
        children: [
          { path: 'login', lazy: async () => ({ Component: (await authPages()).LoginPage }) },
          { path: 'signup', lazy: async () => ({ Component: (await authPages()).SignupPage }) },
        ],
      },
      { path: 'forgot-password', lazy: async () => ({ Component: (await authPages()).ForgotPasswordPage }) },
      { path: 'reset-password', lazy: async () => ({ Component: (await authPages()).ResetPasswordPage }) },
      {
        path: 'privacy',
        lazy: async () => ({ Component: (await import('@/features/account/privacy-page')).PrivacyPage }),
      },
      {
        path: 'status',
        lazy: async () => ({ Component: (await import('@/features/status/status-page')).StatusPage }),
      },
      ...developmentRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
