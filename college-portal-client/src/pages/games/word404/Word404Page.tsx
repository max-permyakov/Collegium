import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { word404Api } from '../../../services/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Nickname } from '../../../components/profile/Nickname';
import { notifySuccess } from '../../../utils/notify';
import type { Word404StateDto, Word404GuessDto, Word404LetterMark, Word404Length, Word404LeaderboardDto } from '../../../types';

const MAX_ATTEMPTS = 6;
const ROWS: Record<Word404Length, string[][]> = {
  4: [
    ['Й','Ц','У','К','Е','Н','Г','Ш','Щ','З','Х','Ъ'],
    ['Ф','Ы','В','А','П','Р','О','Л','Д','Ж','Э'],
    ['Я','Ч','С','М','И','Т','Ь','Б','Ю'],
  ],
  5: [
    ['Й','Ц','У','К','Е','Н','Г','Ш','Щ','З','Х','Ъ'],
    ['Ф','Ы','В','А','П','Р','О','Л','Д','Ж','Э'],
    ['Я','Ч','С','М','И','Т','Ь','Б','Ю'],
  ],
  6: [
    ['Й','Ц','У','К','Е','Н','Г','Ш','Щ','З','Х','Ъ'],
    ['Ф','Ы','В','А','П','Р','О','Л','Д','Ж','Э'],
    ['Я','Ч','С','М','И','Т','Ь','Б','Ю'],
  ],
};

// ─── Tile component ────────────────────────────────────────────

function Tile({ letter, mark, delay, highlight }: {
  letter: string;
  mark: Word404LetterMark | null;
  delay: number;
  highlight?: boolean;
}) {
  const colors = mark === 'correct' ? 'bg-emerald-400 text-slate-950 border-emerald-400'
    : mark === 'present' ? 'bg-amber-400 text-slate-950 border-amber-400'
    : mark === 'absent' ? 'bg-slate-700/70 text-slate-300 border-slate-600'
    : highlight ? 'bg-dark-border/60 text-dark-text border-primary-400/50'
    : 'bg-dark-bg text-dark-text border-dark-border/70';

  return (
    <div
      className={`w-10 h-10 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center rounded-md text-lg sm:text-2xl font-bold border-2 select-none
        ${colors} ${mark ? 'animate-pop' : ''}`}
      style={mark ? { animationDelay: `${delay}ms`, animationDuration: '250ms' } : undefined}
    >
      {letter}{mark && <span className="sr-only">{mark === 'correct' ? ' на месте' : mark === 'present' ? ' есть в другом месте' : ' отсутствует'}</span>}
    </div>
  );
}

// ─── Board ─────────────────────────────────────────────────────

function Board({ length, guesses, currentIndex, typed }: {
  length: Word404Length;
  guesses: Word404GuessDto[];
  currentIndex: number;
  typed: string;
}) {
  const rows = Array.from({ length: MAX_ATTEMPTS }, (_, i) => {
    if (i < guesses.length) {
      const g = guesses[i];
      return { guess: g.guess.split(''), marks: g.marks, isGuessed: true };
    }
    if (i === currentIndex) {
      const chars = typed.padEnd(length, ' ').split('');
      return { guess: chars, marks: null, isGuessed: false, isCurrent: true };
    }
    return { guess: Array<string>(length).fill(''), marks: null, isGuessed: false };
  });

  return (
    <div className="flex flex-col items-center gap-1 sm:gap-2">
      {rows.map((row, ri) => (
        <div key={ri} className="flex gap-1 sm:gap-2">
          {row.guess.map((ch, ci) => (
            <Tile
              key={ci}
              letter={ch === ' ' ? '' : ch}
              mark={row.marks?.[ci] ?? null}
              delay={ri * 50}
              highlight={row.isCurrent && ci < typed.length}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// ─── Keyboard ──────────────────────────────────────────────────

function VirtualKeyboard({ length, usedKeys, onKey, onEnter, onBackspace, disabled }: {
  length: Word404Length;
  usedKeys: Record<string, Word404LetterMark>;
  onKey: (k: string) => void;
  onEnter: () => void;
  onBackspace: () => void;
  disabled: boolean;
}) {
  const rows = ROWS[length];

  const keyClass = (key: string) => {
    const m = usedKeys[key];
    const base = 'flex-1 min-w-0 h-11 sm:h-12 flex items-center justify-center rounded-md text-xs sm:text-base font-bold select-none touch-manipulation transition-colors';
    if (m === 'correct') return `${base} bg-emerald-400 text-slate-950`;
    if (m === 'present') return `${base} bg-amber-400 text-slate-950`;
    if (m === 'absent') return `${base} bg-slate-700/60 text-slate-400`;
    return `${base} bg-dark-border/60 text-dark-text hover:bg-dark-border active:bg-dark-border`;
  };

  const actionClass =
    'flex-[1.8] min-w-0 h-11 sm:h-12 flex items-center justify-center rounded-md text-xs sm:text-sm font-bold bg-dark-border/60 text-dark-text hover:bg-dark-border active:bg-dark-border select-none touch-manipulation transition-colors';

  return (
    <div className="w-full max-w-[520px] mx-auto space-y-1.5 sm:space-y-2 select-none">
      {rows.map((row, ri) => (
        <div key={ri} className="flex justify-center gap-1 sm:gap-1.5">
          {ri === rows.length - 1 && (
            <button
              type="button"
              className={`${actionClass} ${disabled ? 'opacity-40' : ''}`}
              aria-label="Удалить букву" disabled={disabled} onClick={onBackspace}
            >
              ⌫
            </button>
          )}
          {row.map((k) => (
            <button
              key={k}
              type="button"
              className={`${keyClass(k)} ${disabled ? 'opacity-40' : ''}`}
              disabled={disabled} onClick={() => onKey(k)}
            >
              {k}
            </button>
          ))}
          {ri === rows.length - 1 && (
            <button
              type="button"
              className={`${actionClass} ${disabled ? 'opacity-40' : ''}`}
              aria-label="Проверить слово" disabled={disabled} onClick={onEnter}
            >
              Enter
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Leaderboard ────────────────────────────────────────────────

function Leaderboard({ data, length }: { data: Word404LeaderboardDto | null; length: number }) {
  if (!data) return null;

  const medal = (rank: number) => rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Рейтинг{length > 0 ? ` (${length} буквы)` : ' (все длины)'}</CardTitle>
        <CardDescription>Топ-20 по количеству отгаданных слов</CardDescription>
      </CardHeader>
      <CardContent>
        {data.entries.length === 0 ? (
          <p className="text-dark-textMuted text-sm py-4 text-center">Пока никто не отгадал ни одного слова.</p>
        ) : (
          <ol className="space-y-1">
            {data.entries.map((e) => (
              <li
                key={e.userId}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm ${
                  e.isCurrentUser ? 'bg-primary-500/15 text-primary-300 border border-primary-500/30' : 'text-dark-text'
                }`}
              >
                <span className="w-8 text-center font-semibold text-dark-textMuted">
                  {medal(e.rank) ?? e.rank}
                </span>
                <span className="flex-1 truncate">
                  <Nickname color={e.nicknameColor}>{e.displayName}</Nickname>
                </span>
                <span className="font-mono font-semibold">{e.solved}</span>
              </li>
            ))}
          </ol>
        )}
        {data.currentUserRank != null && !data.entries.some((e) => e.isCurrentUser) && (
          <p className="text-xs text-dark-textMuted mt-3 px-3">
            Ваше место: {data.currentUserRank}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Main page ─────────────────────────────────────────────────

export default function Word404Page() {
  const [length, setLength] = useState<Word404Length>(4);

  // Game state
  const [state, setState] = useState<Word404StateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');

  // Leaderboard
  const [boardFilter, setBoardFilter] = useState<number>(0);
  const [board, setBoard] = useState<Word404LeaderboardDto | null>(null);
  const [boardLoading, setBoardLoading] = useState(true);

  const boardRequest = useRef(0);
  const roundRequest = useRef(0);
  const guessPending = useRef(false);
  const fetchBoard = useCallback(async (len: number) => {
    const request = ++boardRequest.current;
    setBoardLoading(true);
    try {
      const res = await word404Api.getLeaderboard(len);
      if (request === boardRequest.current) setBoard(res.data ?? null);
    } catch { if (request === boardRequest.current) setBoard(null); }
    finally { if (request === boardRequest.current) setBoardLoading(false); }
  }, []);

  const startRound = useCallback(async (len: Word404Length) => {
    const request = ++roundRequest.current;
    setLoading(true);
    setError('');
    setTyped('');
    try {
      const res = await word404Api.start(len);
      if (request === roundRequest.current) setState(res.data ?? null);
    } catch { if (request === roundRequest.current) { setError('Не удалось начать раунд'); setState(null); } }
    finally { if (request === roundRequest.current) setLoading(false); }
  }, []);

  useEffect(() => {
    startRound(length);
  }, [length, startRound]);

  useEffect(() => { void fetchBoard(boardFilter); }, [boardFilter, fetchBoard]);

  const handleGuess = useCallback(async (guess: string) => {
    if (!state?.roundId || state.status !== 'playing' || guessPending.current) return;
    guessPending.current = true;
    const request = roundRequest.current;
    try {
      const res = await word404Api.guess(state.roundId, guess);
      if (request !== roundRequest.current) return;
      const newState = res.data;
      if (newState) {
        setState(newState);
        if (newState.status === 'solved') {
          notifySuccess('🎉 Слово отгадано!');
          fetchBoard(boardFilter);
        } else if (newState.status === 'failed') {
          fetchBoard(boardFilter);
        }
      }
    } catch {
      if (request === roundRequest.current) { setError('Не удалось отправить слово. Попробуйте ещё раз.'); setTyped(guess); }
    } finally { guessPending.current = false; }
  }, [state, boardFilter, fetchBoard]);

  const onKey = (k: string) => {
    if (!state || state.status !== 'playing' || guessPending.current) return;
    if (typed.length < length) setTyped(prev => prev + k);
  };

  const onEnter = () => {
    if (!state || state.status !== 'playing' || guessPending.current) return;
    if (typed.length !== length) return;
    const guess = typed;
    setTyped('');
    handleGuess(guess);
  };

  const onBackspace = () => {
    if (!state || state.status !== 'playing' || guessPending.current) return;
    setTyped(prev => prev.slice(0, -1));
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (guessPending.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey || !(e.target instanceof Element) || e.target.closest('input, textarea, select, [contenteditable=true]')) return;
      if (e.key === 'Enter' && e.target.closest('button, a')) return;
      if (!state || state.status !== 'playing') {
        if (e.key === 'Enter' && state && (state.status === 'solved' || state.status === 'failed')) {
          startRound(length);
          return;
        }
        // Enter on empty state to start
        if (e.key === 'Enter' && state?.status === 'empty') {
          startRound(length);
          return;
        }
        return;
      }
      const key = e.key.toUpperCase();

      // Russian letter as typed
      if (/^[А-ЯЁ]$/.test(key)) {
        e.preventDefault();
        if (typed.length < length) setTyped(prev => prev + (key === 'Ё' ? 'Е' : key));
        return;
      }

      // Latin → Russian mapping (ЙЦУКЕН)
      const latinToRus: Record<string, string> = {
        Q: 'Й', W: 'Ц', E: 'У', R: 'К', T: 'Е', Y: 'Н', U: 'Г', I: 'Ш', O: 'Щ', P: 'З',
        A: 'Ф', S: 'Ы', D: 'В', F: 'А', G: 'П', H: 'Р', J: 'О', K: 'Л', L: 'Д',
        Z: 'Я', X: 'Ч', C: 'С', V: 'М', B: 'И', N: 'Т', M: 'Ь',
      };
      const latKey = e.key.length === 1 ? e.key.toUpperCase() : '';
      const rus = latKey && latinToRus[latKey];
      if (rus) {
        e.preventDefault();
        if (typed.length < length) setTyped(prev => prev + rus);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (typed.length !== length) return;
        const guess = typed;
        setTyped('');
        handleGuess(guess);
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        setTyped(prev => prev.slice(0, -1));
        return;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [state, typed, length, handleGuess, startRound]);

  // Build usedKeys from all guesses
  const usedKeys: Record<string, Word404LetterMark> = {};
  state?.guesses.forEach((g) => {
    g.guess.split('').forEach((ch, i) => {
      const m = g.marks[i];
      const prio = { correct: 3, present: 2, absent: 1 };
      const cur = usedKeys[ch];
      if (!cur || prio[m] > (prio[cur] ?? 0)) usedKeys[ch] = m;
    });
  });

  const currentIndex = state?.guesses.length ?? 0;
  const disabled = !state || state.status !== 'playing';
  const statusMessage = state?.status === 'solved'
    ? `🎉 Верно! Слово: ${state.answer} (${state.attemptsUsed}/${MAX_ATTEMPTS})`
    : state?.status === 'failed'
    ? '😔 Не угадали. Слово перенесено в конец — попробуете его позже'
    : state?.status === 'empty'
    ? 'Слова закончились — сообщите админу 🙂'
    : null;

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <Link to="/games" className="text-sm text-dark-textMuted hover:text-primary-400">← Игры</Link>
        <h1 className="text-xl sm:text-2xl font-bold text-dark-text mt-1">404: Word Not Found</h1>
        <p className="text-dark-textMuted text-sm">Угадайте слово из 4, 5 или 6 букв за 6 попыток</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{error}</div>
      )}

      {/* Settings row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {[4, 5, 6].map((l) => (
            <button
              key={l}
              type="button"
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                length === l ? 'bg-primary-500 text-slate-950' : 'bg-dark-border/50 text-dark-textMuted hover:text-dark-text'
              }`}
              aria-pressed={length === l} onClick={() => setLength(l as Word404Length)}
            >
              {l} {l === 4 ? 'буквы' : 'букв'}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setTyped('')} disabled={!typed || loading}>
          Очистить
        </Button>
      </div>

      {/* Legend */}
      <Card padding="sm" className="border-dark-border/60">
        <div className="flex items-center justify-center gap-3 text-xs text-dark-textMuted flex-wrap">
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded bg-emerald-500/80" /> На месте</span>
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded bg-amber-500/80" /> Есть в другом месте</span>
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded bg-slate-700/60" /> Нет</span>
        </div>
      </Card>

      {/* Game board */}
      <Card className="overflow-hidden">
        <div className="p-3 sm:p-5">
          {loading ? (
            <div className="flex flex-col items-center gap-1 sm:gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex gap-1 sm:gap-2">
                  {Array.from({ length }, (_, j) => (
                    <div key={j} className="w-10 h-10 sm:w-14 sm:h-14 skeleton rounded-md" />
                  ))}
                </div>
              ))}
            </div>
          ) : !state?.hasWordsAvailable && state?.status === 'empty' ? (
            <div className="text-center py-8 text-dark-textMuted">
              <div className="text-5xl mb-3">📭</div>
              <p className="text-lg font-semibold mb-1">Слова закончились</p>
              <p className="text-sm">В этой длине больше нет неотгаданных слов. Админ скоро добавит новые!</p>
              <Button variant="ghost" size="sm" className="mt-3" onClick={() => startRound(length)}>
                Попробовать снова
              </Button>
            </div>
          ) : (
            <>
              <Board
                length={length}
                guesses={state?.guesses ?? []}
                currentIndex={currentIndex}
                typed={typed}
              />

              {/* Status */}
              {statusMessage && (
                <div className={`mt-4 text-center text-sm font-semibold rounded-lg p-3 border ${
                  state?.status === 'solved' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : state?.status === 'failed' ? 'bg-red-500/10 text-red-300 border-red-500/30'
                  : 'bg-dark-border/50 text-dark-textMuted border-dark-border'
                }`}>
                  {statusMessage}
                  {(state?.status === 'solved' || state?.status === 'failed') && (
                    <div className="mt-2">
                      <Button variant="primary" size="sm" onClick={() => startRound(length)}>
                        {state.status === 'solved' ? 'Следующее слово' : 'Попробовать другое слово'}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </Card>

      {/* Virtual keyboard */}
      <VirtualKeyboard
        length={length}
        usedKeys={usedKeys}
        onKey={onKey}
        onEnter={onEnter}
        onBackspace={onBackspace}
        disabled={disabled}
      />

      <p className="hidden sm:block text-xs text-dark-textMuted text-center">Вводите буквы клавиатурой ниже или физической клавиатурой</p>

      {/* Length filter for leaderboard */}
      <div className="flex gap-1.5">
        {[0, 4, 5, 6].map((l) => (
          <button
            key={l}
            type="button"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              boardFilter === l ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30' : 'bg-dark-border/30 text-dark-textMuted'
            }`}
            aria-pressed={boardFilter === l} onClick={() => setBoardFilter(l)}
          >
            {l === 0 ? 'Все' : `${l} букв`}
          </button>
        ))}
      </div>

      {/* Leaderboard */}
      {boardLoading && !board ? (
        <Card>
          <CardContent className="p-4">
            <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="skeleton h-10" />)}</div>
          </CardContent>
        </Card>
      ) : (
        <Leaderboard data={board} length={boardFilter} />
      )}
    </div>
  );
}
