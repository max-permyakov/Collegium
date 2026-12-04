import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../services/api';
import { Button } from '../ui/Button';
import { formatMoscowDate } from '../../utils/datetime';

export function DiarySecurityPanel({ userId }: { userId: string }) {
  const status = useQuery({
    queryKey: ['admin', 'diary-status', userId],
    queryFn: async () => (await adminApi.getDiaryCredentials(userId)).data,
  });
  return (
    <section className="card space-y-2 text-sm" aria-label="Состояние дневника">
      <h3 className="font-semibold">Связь с дневником</h3>
      {status.isPending && <p role="status">Получаем состояние…</p>}
      {status.isError && <Button onClick={() => void status.refetch()}>Повторить запрос</Button>}
      {status.data && <>
        <p>{status.data.notStudent ? 'Дневник не подтвердил студенческую роль' : status.data.linkedAt ? 'Дневник привязан' : 'Дневник ещё не привязан'}</p>
        <p>Последняя синхронизация · {status.data.lastSyncedAt ? formatMoscowDate(status.data.lastSyncedAt) : 'сведений пока нет'}</p>
      </>}
    </section>
  );
}
