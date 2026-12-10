import type { AttestationAcademicYear, AttestationMark, AttestationSubject, AttestationTerm } from '../types';

export type AttestationMarkTone = 'excellent' | 'good' | 'satisfactory' | 'bad' | 'pass' | 'fail' | 'unknown';

export interface DisplayAttestationMark {
  label: string;
  numeric: number | null;
  tone: AttestationMarkTone;
}

const NUMERIC_MARKS: Record<string, number> = {
  five: 5,
  four: 4,
  three: 3,
  two: 2,
};

const PASS_MARKS = new Set(['success', 'passed', 'pass', 'зачёт', 'зачет', 'зачтено']);
const FAIL_MARKS = new Set(['fail', 'failed', 'notpassed', 'незачёт', 'незачет', 'не зачтено']);

const TONE_CLASSES: Record<AttestationMarkTone, string> = {
  excellent: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  good: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  satisfactory: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  bad: 'bg-red-500/15 text-red-400 border-red-500/30',
  pass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  fail: 'bg-red-500/15 text-red-400 border-red-500/30',
  unknown: 'bg-dark-border/70 text-dark-textMuted border-dark-border',
};

export function attestationMarkClassName(tone: AttestationMarkTone): string {
  return TONE_CLASSES[tone];
}

/** Turns the diary's enum-like mark ("Five", "Success") into a compact label plus tone. */
export function parseAttestationMark(mark?: AttestationMark | string | null): DisplayAttestationMark | null {
  const raw = typeof mark === 'string' ? mark : mark?.value;
  if (!raw || !raw.trim()) return null;

  const normalized = raw.trim().toLowerCase();
  const numeric = NUMERIC_MARKS[normalized];
  if (numeric != null) {
    const tone: AttestationMarkTone =
      numeric >= 5 ? 'excellent' : numeric === 4 ? 'good' : numeric === 3 ? 'satisfactory' : 'bad';
    return { label: String(numeric), numeric, tone };
  }

  if (PASS_MARKS.has(normalized)) return { label: 'Зачёт', numeric: null, tone: 'pass' };
  if (FAIL_MARKS.has(normalized)) return { label: 'Незачёт', numeric: null, tone: 'fail' };

  const plainNumber = Number(normalized.replace(',', '.'));
  if (Number.isFinite(plainNumber) && normalized !== '') {
    const tone: AttestationMarkTone =
      plainNumber >= 4.5 ? 'excellent' : plainNumber >= 3.5 ? 'good' : plainNumber >= 2.5 ? 'satisfactory' : 'bad';
    return { label: raw, numeric: plainNumber, tone };
  }

  return { label: raw, numeric: null, tone: 'unknown' };
}

export function findCurrentAcademicYear(years: AttestationAcademicYear[]): AttestationAcademicYear | null {
  return years.find((year) => year.terms.some((term) => term.isActive)) ?? years[years.length - 1] ?? null;
}

export function findCurrentTerm(year: AttestationAcademicYear | null | undefined): AttestationTerm | null {
  if (!year) return null;
  return year.terms.find((term) => term.isActive) ?? year.terms[0] ?? null;
}

export function courseLabel(number: number): string {
  return `${number} курс`;
}

export function termLabel(termType: string, number: number): string {
  const noun =
    termType.toLowerCase() === 'trimester' ? 'триместр'
      : termType.toLowerCase() === 'quarter' ? 'четверть'
        : 'семестр';
  return `${number} ${noun}`;
}

export interface AttestationSubjectRow {
  subject: AttestationSubject;
  termMark: DisplayAttestationMark | null;
  finalMark: DisplayAttestationMark | null;
}

/** Subjects that belong to the selected course, with the selected term's mark resolved. */
export function buildAttestationRows(
  subjects: AttestationSubject[],
  year: AttestationAcademicYear | null,
  term: AttestationTerm | null,
): AttestationSubjectRow[] {
  if (!year || !term) return [];

  const termId = String(term.id);

  return subjects
    .filter((subject) => Object.prototype.hasOwnProperty.call(subject.marks ?? {}, termId))
    .map((subject) => ({
      subject,
      termMark: parseAttestationMark(subject.marks?.[termId]),
      finalMark: parseAttestationMark(subject.finalMark),
    }))
    .sort((a, b) => {
      const aHas = a.termMark ? 0 : 1;
      const bHas = b.termMark ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.subject.name.localeCompare(b.subject.name, 'ru');
    });
}

export function countNumericMarks(rows: AttestationSubjectRow[], field: 'termMark' | 'finalMark'): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const row of rows) {
    const numeric = row[field]?.numeric;
    if (numeric != null) counts[numeric] = (counts[numeric] ?? 0) + 1;
  }
  return counts;
}

export function averageNumericMark(rows: AttestationSubjectRow[], field: 'termMark' | 'finalMark'): number | null {
  const values = rows
    .map((row) => row[field]?.numeric)
    .filter((value): value is number => value != null);
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
