import { useCallback } from 'react';
import { useNavigate } from 'react-router';

/** Goes to the page before this one, or Home when the app was opened with a direct link. */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    const first = !((window.history.state as { idx?: number } | null)?.idx ?? 0);
    void (first ? navigate('/') : navigate(-1));
  }, [navigate]);
}
