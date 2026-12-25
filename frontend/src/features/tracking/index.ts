import { getAccessToken, refreshSession, useSession } from '@/lib/api/session';
import { type EventsBody, type SendResult, Tracker } from './tracker';

async function post(body: EventsBody, keepalive: boolean): Promise<Response> {
  return fetch('/api/v1/events', {
    method: 'POST',
    keepalive,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken() ?? ''}` },
    body: JSON.stringify(body),
  });
}

async function send(body: EventsBody, { keepalive }: { keepalive: boolean }): Promise<SendResult> {
  try {
    const userId = useSession.getState().user?.id;
    let response = await post(body, keepalive);
    if (response.status === 401 && !keepalive && (await refreshSession())) {
      if (useSession.getState().user?.id !== userId) return 'failed'; // These are not the plays of who is here now.
      response = await post(body, false);
    }
    if (response.ok) return 'sent';
    return response.status === 422 ? 'rejected' : 'failed';
  } catch {
    return 'failed';
  }
}

export const tracker = new Tracker(send);
