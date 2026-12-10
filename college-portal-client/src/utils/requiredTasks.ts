import type { RequiredTask, RequiredTasksResponse } from '../types';

/** Flat "day → required tasks" index, optionally limited to one subject. */
export function buildRequiredTasksByDay(
  response: RequiredTasksResponse | null | undefined,
  subjectName?: string | null,
): Map<string, RequiredTask[]> {
  const index = new Map<string, RequiredTask[]>();
  const wanted = subjectName?.trim().toLowerCase() || null;

  for (const day of response?.days ?? []) {
    const iso = day.date.slice(0, 10);
    // Точка нужна только для работ, которые ещё не оценены: если у задачи уже
    // есть mark — она закрыта, точку не рисуем.
    const tasks = (day.tasks ?? []).filter(
      (task) =>
        !task.mark?.trim() &&
        (!wanted || task.subjectName.trim().toLowerCase() === wanted),
    );
    if (tasks.length === 0) continue;

    const list = index.get(iso) ?? [];
    list.push(...tasks);
    index.set(iso, list);
  }

  return index;
}

/**
 * First and last day (ISO) of the month key 'YYYY-MM'. Used to load required
 * tasks for exactly the month the calendar is showing.
 */
export function monthDateRange(monthIso: string): { from: string; to: string } {
  const [year, month] = monthIso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${monthIso}-01`,
    to: `${monthIso}-${String(lastDay).padStart(2, '0')}`,
  };
}
