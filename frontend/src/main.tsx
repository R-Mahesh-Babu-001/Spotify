import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { connectPlayer } from '@/features/player/connect';
import { AppTitle } from '@/features/shell/app-config';
import { createQueryClient } from '@/lib/query-client';
import { routes } from './routes';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

connectPlayer();
const queryClient = createQueryClient();
const router = createBrowserRouter(routes);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppTitle />
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
