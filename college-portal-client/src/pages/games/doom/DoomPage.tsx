import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

const GAME_URL = '/games/doom/index.html';

const CONTROLS: Array<[string, string]> = [
  ['W A S D / стрелки', 'движение'],
  ['Мышь', 'поворот и прицел'],
  ['Ctrl / ЛКМ', 'огонь'],
  ['Пробел', 'использовать, открыть дверь'],
  ['Shift', 'бег'],
  ['1–7', 'смена оружия'],
  ['Tab', 'карта уровня'],
  ['Esc', 'меню и выход из захвата мыши'],
  ['Alt + Enter', 'полный экран'],
  ['F1', 'справка по управлению'],
];

export default function DoomPage() {
  const shell = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [session, setSession] = useState(0);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === shell.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const node = shell.current;
    if (!node) return;
    try {
      if (document.fullscreenElement === node) await document.exitFullscreen();
      else await node.requestFullscreen();
    } catch {
      // Some browsers refuse fullscreen without a direct gesture on the frame.
    }
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Link to="/games" className="text-sm text-dark-textMuted hover:text-primary-400">← Игры</Link>
        <h1 className="mt-1 text-2xl font-bold text-dark-text sm:text-3xl">DOOM · Freedoom</h1>
        <p className="text-sm text-dark-textMuted">
          Классический шутер 1993 года прямо в браузере: движок Dwasm (WebAssembly-порт PrBoom+)
          и свободные игровые данные Freedoom Phase 1.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={toggleFullscreen}>
          {fullscreen ? 'Выйти из полного экрана' : 'Во весь экран'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setSession((value) => value + 1)}
        >
          Перезапустить игру
        </button>
        <span className="text-xs text-dark-textMuted">
          Нужны клавиатура и мышь — на телефоне играть не получится.
        </span>
      </div>

      <p className="text-xs text-dark-textMuted">
        После запуска игра крутит деморолик: нажмите{' '}
        <kbd className="rounded border border-dark-border bg-dark-card px-1.5 py-0.5 font-mono text-xs text-dark-text">Esc</kbd>{' '}
        и выберите <b className="text-dark-text">New Game</b>. Полный экран — кнопка{' '}
        <b className="text-dark-text">⛶</b> в углу игрового поля или{' '}
        <kbd className="rounded border border-dark-border bg-dark-card px-1.5 py-0.5 font-mono text-xs text-dark-text">Alt</kbd>+<kbd className="rounded border border-dark-border bg-dark-card px-1.5 py-0.5 font-mono text-xs text-dark-text">Enter</kbd>.
      </p>

      <div
        ref={shell}
        className={[
          'relative w-full overflow-hidden bg-black',
          fullscreen
            ? 'flex h-full w-full items-center justify-center'
            : 'aspect-[4/3] rounded-xl border border-dark-border sm:aspect-video',
        ].join(' ')}
      >
        <iframe
          key={session}
          src={GAME_URL}
          title="DOOM · Freedoom"
          className="h-full w-full border-0 bg-black"
          allow="fullscreen; autoplay; pointer-lock"
          loading="lazy"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="card space-y-2 p-4 text-sm">
          <h2 className="text-base font-semibold text-dark-text">Управление</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            {CONTROLS.map(([keys, action]) => (
              <div key={keys} className="contents">
                <dt><kbd className="rounded border border-dark-border bg-dark-card px-1.5 py-0.5 font-mono text-xs text-dark-text">{keys}</kbd></dt>
                <dd className="text-dark-textMuted">{action}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-dark-textMuted">
            Клик по игровому полю захватывает мышь и включает звук, <kbd className="font-mono">Esc</kbd> отпускает её обратно.
          </p>
        </section>

        <section className="card space-y-2 p-4 text-sm">
          <h2 className="text-base font-semibold text-dark-text">Об игре</h2>
          <p className="text-dark-textMuted">
            Freedoom — свободная замена оригинальным файлам DOOM: другие уровни, монстры и оформление,
            но тот же движок и та же механика. Здесь доступна первая фаза (Freedoom: Phase 1).
          </p>
          <p className="text-xs text-dark-textMuted">
            Прогресс сохраняется внутри игрового поля и живёт до перезагрузки страницы.
          </p>
          <p className="text-xs text-amber-300/90">
            Внимание: игра содержит сцены насилия, как и оригинальный DOOM.
          </p>
          <p className="text-xs text-dark-textMuted">
            <a className="underline hover:text-primary-400" href="/games/doom/LICENSE-DWASM-GPL-2.0.txt" target="_blank" rel="noreferrer">Dwasm</a>
            {' '}— GPL-2.0,{' '}
            <a className="underline hover:text-primary-400" href="/games/doom/LICENSE-FREEDOOM.txt" target="_blank" rel="noreferrer">Freedoom</a>
            {' '}— свободная лицензия. Оригинальные файлы DOOM не используются.
          </p>
        </section>
      </div>
    </div>
  );
}
