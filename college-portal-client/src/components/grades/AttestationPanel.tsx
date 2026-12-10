import { useMemo, useState } from 'react';
import { Badge } from '../ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card';
import { FunLoader } from '../ambient/FunLoader';
import { GRADES } from '../ambient/loadPhrases';
import { useAttestation } from '../../hooks/useStudyData';
import { formatMoscowDateTime } from '../../utils/datetime';
import {
  attestationMarkClassName,
  averageNumericMark,
  buildAttestationRows,
  countNumericMarks,
  courseLabel,
  findCurrentAcademicYear,
  findCurrentTerm,
  termLabel,
  type DisplayAttestationMark,
} from '../../utils/attestation';

function MarkChip({ mark }: { mark: DisplayAttestationMark | null }) {
  if (!mark) {
    return <span className="text-center text-sm text-dark-textMuted">—</span>;
  }

  return (
    <span
      className={`inline-flex min-h-7 min-w-10 items-center justify-center rounded-lg border px-2 py-0.5 text-center text-sm font-semibold ${attestationMarkClassName(mark.tone)}`}
    >
      {mark.label}
    </span>
  );
}

export function AttestationPanel() {
  const { data, isLoading, isError, isFetching, refetch, dataUpdatedAt } = useAttestation();
  const [selectedYearId, setSelectedYearId] = useState<number | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);

  const years = useMemo(() => data?.academicYears ?? [], [data?.academicYears]);
  const currentYear = useMemo(() => findCurrentAcademicYear(years), [years]);
  const selectedYear = useMemo(
    () => years.find((year) => year.id === selectedYearId) ?? currentYear,
    [years, selectedYearId, currentYear],
  );
  const selectedTerm = useMemo(() => {
    if (!selectedYear) return null;
    return selectedYear.terms.find((term) => term.id === selectedTermId) ?? findCurrentTerm(selectedYear);
  }, [selectedYear, selectedTermId]);

  const rows = useMemo(
    () => buildAttestationRows(data?.subjects ?? [], selectedYear, selectedTerm),
    [data?.subjects, selectedYear, selectedTerm],
  );

  const termAverage = useMemo(() => averageNumericMark(rows, 'termMark'), [rows]);
  const finalAverage = useMemo(() => averageNumericMark(rows, 'finalMark'), [rows]);
  const termCounts = useMemo(() => countNumericMarks(rows, 'termMark'), [rows]);

  const selectYear = (yearId: number) => {
    const year = years.find((item) => item.id === yearId) ?? null;
    setSelectedYearId(yearId);
    setSelectedTermId(year ? findCurrentTerm(year)?.id ?? year.terms[0]?.id ?? null : null);
  };

  const periodLabel = selectedYear && selectedTerm
    ? `${courseLabel(selectedYear.number)} · ${termLabel(selectedYear.termType, selectedTerm.number)}`
    : 'Данные из дневника';

  return (
    <Card variant="hover">
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Итоговые оценки</CardTitle>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-dark-textMuted">
            <span>{periodLabel}</span>
            {selectedTerm?.isActive && <Badge variant="primary" size="sm">Сейчас</Badge>}
            {dataUpdatedAt > 0 && (
              <span className="text-xs">
                · обновлено {formatMoscowDateTime(dataUpdatedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isLoading || isFetching}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dark-border bg-dark-card text-dark-textMuted transition-colors hover:border-primary-500/40 hover:text-primary-400 ${isFetching ? 'animate-spin' : ''}`}
          title="Обновить итоговые оценки"
          aria-label="Обновить итоговые оценки"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading ? (
          <FunLoader compact pool={GRADES} label="Загрузка итоговых оценок" />
        ) : isError ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-6 text-center">
            <p className="text-sm text-red-400">Не удалось загрузить итоговые оценки из дневника.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 rounded-lg border border-dark-border bg-dark-card px-3 py-1.5 text-sm text-dark-text transition-colors hover:border-primary-500/40"
            >
              Попробовать снова
            </button>
          </div>
        ) : years.length === 0 ? (
          <p className="rounded-xl border border-dark-border bg-dark-bg px-4 py-6 text-center text-sm text-dark-textMuted">
            В дневнике пока нет данных об итоговых оценках.
          </p>
        ) : (
          <>
            <div>
              <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-dark-textMuted">Курс</h2>
              <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
                {years.map((year) => {
                  const active = year.id === selectedYear?.id;
                  const hasActiveTerm = year.terms.some((term) => term.isActive);
                  return (
                    <button
                      key={year.id}
                      type="button"
                      onClick={() => selectYear(year.id)}
                      aria-pressed={active}
                      className={`snap-start flex flex-shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${
                        active
                          ? 'border-primary-500/60 bg-primary-500/10 text-primary-300'
                          : 'border-dark-border bg-dark-card text-dark-textMuted hover:border-primary-500/40'
                      }`}
                    >
                      <span>{courseLabel(year.number)}</span>
                      {hasActiveTerm && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-label="Текущий курс" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedYear && selectedYear.terms.length > 0 && (
              <div>
                <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-dark-textMuted">Семестр</h2>
                <div className="flex flex-wrap gap-2">
                  {selectedYear.terms.map((term) => {
                    const active = term.id === selectedTerm?.id;
                    return (
                      <button
                        key={term.id}
                        type="button"
                        onClick={() => setSelectedTermId(term.id)}
                        aria-pressed={active}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition-colors ${
                          active
                            ? 'border-primary-500/60 bg-primary-500/10 text-primary-300'
                            : 'border-dark-border bg-dark-card text-dark-textMuted hover:border-primary-500/40'
                        }`}
                      >
                        <span>{termLabel(selectedYear.termType, term.number)}</span>
                        {term.isActive && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-label="Текущий семестр" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-dark-border bg-dark-bg px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wide text-dark-textMuted">Средний за семестр</p>
                <p className="mt-0.5 text-xl font-bold text-dark-text">{termAverage != null ? termAverage.toFixed(2) : '—'}</p>
              </div>
              <div className="rounded-xl border border-dark-border bg-dark-bg px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wide text-dark-textMuted">Средний итоговый</p>
                <p className="mt-0.5 text-xl font-bold text-dark-text">{finalAverage != null ? finalAverage.toFixed(2) : '—'}</p>
              </div>
              {[5, 4, 3, 2].map((mark) => (
                <div key={mark} className="flex items-center justify-between rounded-xl border border-dark-border bg-dark-bg px-3 py-2.5">
                  <span className="text-sm text-dark-textMuted">Оценка {mark}</span>
                  <span className="text-lg font-bold text-dark-text">{termCounts[mark] ?? 0}</span>
                </div>
              ))}
            </div>

            {rows.length === 0 ? (
              <p className="rounded-xl border border-dark-border bg-dark-bg px-4 py-6 text-center text-sm text-dark-textMuted">
                За выбранный период оценок нет.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-dark-border bg-dark-bg">
                <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 border-b border-dark-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-dark-textMuted sm:px-4">
                  <span>Предмет</span>
                  <span className="text-center">Семестр</span>
                  <span className="text-center">Итоговая</span>
                </div>
                {rows.map((row, index) => (
                  <div
                    key={`${row.subject.name}-${index}`}
                    className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] items-center gap-2 border-b border-dark-border/60 px-3 py-2.5 last:border-b-0 sm:px-4"
                  >
                    <span className="min-w-0 text-sm leading-snug text-dark-text" title={row.subject.name}>
                      {row.subject.name}
                    </span>
                    <div className="flex justify-center"><MarkChip mark={row.termMark} /></div>
                    <div className="flex justify-center"><MarkChip mark={row.finalMark} /></div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
