import { useStudyHours } from '../../hooks/useStudyData';
import { formatMoscowDate } from '../../utils/datetime';
import { FunLoader } from '../ambient/FunLoader';
import { GRADES } from '../ambient/loadPhrases';
import { Button } from '../ui/Button';
import { Card, CardHeader, CardTitle } from '../ui/Card';

const columns = 'md:grid-cols-[minmax(0,1fr)_repeat(4,5rem)] md:gap-3';
const metrics = [
  ['totalHours', 'Часы'],
  ['totalPairs', 'Всего пар'],
  ['completedPairs', 'Прошло'],
  ['remainingPairs', 'Осталось'],
] as const;

export function StudyHoursPanel() {
  const { data, isLoading, isFetching, isError, refetch } = useStudyHours();

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-2">
        <div>
          <CardTitle>Текущий семестр</CardTitle>
          {data && (
            <p className="mt-1 text-sm text-dark-textMuted">
              {formatMoscowDate(data.from)} — {formatMoscowDate(data.to)}
            </p>
          )}
        </div>
        <Button size="sm" variant="secondary" loading={isFetching} onClick={() => void refetch()}>
          Обновить
        </Button>
      </CardHeader>
      {isError && (
        <p role="alert" className="mb-3 text-sm text-red-400">
          Не удалось загрузить часы из дневника. {data ? 'Показаны сохранённые данные.' : 'Попробуйте обновить позже.'}
        </p>
      )}
      {isLoading ? (
        <FunLoader compact pool={GRADES} label="Загрузка учебного плана" />
      ) : data && (data.subjects.length === 0 ? (
        <p className="py-6 text-center text-sm text-dark-textMuted">В дневнике пока нет текущих дисциплин.</p>
      ) : (
        <>
          <p className="mb-4 text-sm text-dark-textMuted">
            Одна пара — два академических часа. В прошедшие входят и пропущенные пары.
            Количество примерное из-за странного расписания и пропажи пар.
            {data.subjects.some((subject) => subject.isEstimated) && (
              <span className="mt-1 block">
                ≈ Прогноз на 18 учебных недель по чётным и нечётным неделям. Для практики учитываем часы по плану.
              </span>
            )}
          </p>
          <div aria-hidden="true" className={`hidden md:grid ${columns} pb-2 text-center text-xs text-dark-textMuted`}>
            <span className="text-left">Дисциплина</span>
            {metrics.map(([key, label]) => <span key={key}>{label}</span>)}
          </div>
          <ul className="divide-y divide-dark-border border-t border-dark-border">
            {data.subjects.map((subject) => (
              <li key={subject.subjectName} className={`grid grid-cols-4 ${columns} items-center gap-y-3 py-4 last:pb-0`}>
                <div className="col-span-4 min-w-0 md:col-span-1">
                  <h4 className="wrap-anywhere text-sm font-medium text-dark-text">
                    {subject.subjectIndex && <span className="mr-2 text-xs text-dark-textMuted">{subject.subjectIndex}</span>}
                    {subject.subjectName}
                  </h4>
                  {subject.totalPairs != null && subject.totalPairs > 0 ? (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-dark-border" aria-hidden="true">
                      <div
                        className={`h-full rounded-full ${subject.remainingPairs === 0 ? 'bg-emerald-500' : 'bg-primary-500'}`}
                        style={{ width: `${Math.min(100, 100 * subject.completedPairs / subject.totalPairs)}%` }}
                      />
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-dark-textMuted">Недостаточно данных в расписании</p>
                  )}
                </div>
                {metrics.map(([key, label]) => (
                  <div key={key} className="text-center tabular-nums">
                    <span className="block text-xs text-dark-textMuted md:sr-only">{label}</span>
                    <span className={key === 'remainingPairs' ? 'font-bold text-primary-400' : 'text-dark-text'}>
                      {subject.isEstimated && key !== 'completedPairs' && '≈'}
                      {subject[key]?.toLocaleString('ru-RU') ?? '—'}
                    </span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </>
      ))}
    </Card>
  );
}
