import type { RouteObject } from 'react-router';
import { NotFoundPage } from '@/components/not-found-page';
import { RequireLogin, RequireLogout } from '@/features/auth/auth-gate';

const noFallback = () => null;
const authPages = () => import('@/features/auth/auth-pages');
const simplePages = () => import('@/features/shell/simple-pages');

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
              { path: 'search', lazy: async () => ({ Component: (await simplePages()).SearchPage }) },
              { path: 'library', lazy: async () => ({ Component: (await simplePages()).LibraryPage }) },
              { path: 'notifications', lazy: async () => ({ Component: (await simplePages()).NotificationsPage }) },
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
        path: 'status',
        lazy: async () => ({ Component: (await import('@/features/status/status-page')).StatusPage }),
      },
      ...developmentRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
