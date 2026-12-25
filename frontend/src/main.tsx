import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { connectPlayer } from '@/features/player/connect';
import { watchInstall } from '@/features/pwa/install';
import { startServiceWorker } from '@/features/pwa/update';
import { AppTitle } from '@/features/shell/app-config';
import { endSplash } from '@/features/shell/splash';
import { clearOldData } from '@/lib/old-data';
import { onUserChange, refreshSession } from '@/lib/api/session';
import { createQueryClient } from '@/lib/query-client';
import { routes } from './routes';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

watchInstall();
await clearOldData();
const queryClient = createQueryClient();
onUserChange(() => {
  queryClient.clear();
});
connectPlayer();
void refreshSession(); // Now, so that it doesn't wait for the code of the page.
const router = createBrowserRouter(routes);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppTitle />
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
endSplash(router);
void startServiceWorker();
