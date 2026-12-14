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

export function useStudyHours() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['study-hours', user?.id, user?.studentProfile?.studyGroupId, user?.studentProfile?.externalStudentId],
    enabled: Boolean(user && (user.hasDiaryLink || user.role === 'Admin')),
    queryFn: async ({ signal }) => (await gradesApi.getStudyHours(signal)).data,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useAttestation(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['attestation', user?.id, user?.studentProfile?.studyGroupId, user?.studentProfile?.externalStudentId],
    enabled: enabled && Boolean(user && (user.hasDiaryLink || user.role === 'Admin')),
    queryFn: async ({ signal }) => (await gradesApi.getAttestation(signal)).data,
    staleTime: 10 * 60 * 1000,
  });
}

/** Обязательные работы из дневника за диапазон дат (для календаря оценок). */
export function useRequiredTasks(from: string | null, to: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['required-tasks', user?.id, user?.studentProfile?.externalStudentId, from, to],
    enabled: Boolean(from && to && user && (user.hasDiaryLink || user.role === 'Admin')),
    queryFn: async ({ signal }) => (await scheduleApi.getRequiredTasks(from!, to!, signal)).data,
    staleTime: 10 * 60 * 1000,
  });
}

