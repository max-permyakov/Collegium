import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { collegeInfoApi } from '../services/api';

/**
 * Refreshes the shared college teacher directory when an editor opens.
 * The backend throttles real external refreshes, so this is safe to call on
 * every form open and keeps the teacher picker in sync with the official site.
 */
export function useRefreshTeachersOnOpen(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    queryClient
      .fetchQuery({
        queryKey: ['college-teachers'],
        queryFn: async () => (await collegeInfoApi.getTeachers(true)).data,
        staleTime: 0,
      })
      .catch(() => {
        // Keep the cached list if the external site is unavailable.
      });
  }, [enabled, queryClient]);
}
