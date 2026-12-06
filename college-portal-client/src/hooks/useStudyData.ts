import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { gradesApi, scheduleApi } from '../services/api';

export function useScheduleWeek(start: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['schedule', user?.id, user?.studentProfile?.studyGroupId, user?.studentProfile?.externalStudentId, start],
    enabled: Boolean(user?.studentProfile),
    queryFn: async ({ signal }) => (await scheduleApi.getWeek(start, signal)).data,
  });
}

export function usePerformance() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['performance', user?.id, user?.studentProfile?.studyGroupId, user?.studentProfile?.externalStudentId],
    enabled: Boolean(user && (user.hasDiaryLink || user.role === 'Admin')),
    queryFn: async ({ signal }) => (await gradesApi.getPerformance(signal)).data,
  });
}

