import { Link } from 'react-router-dom';

export function GamesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-3xl font-bold">Игры</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <article className="card flex flex-col gap-3">
          <div aria-hidden="true" className="relative flex h-28 items-end justify-around overflow-hidden rounded-xl border-b-4 border-cyan-500 bg-slate-900 pb-2">
            <span className="relative mb-3 h-14 w-10 -rotate-6 rounded-lg bg-sky-400"><span className="absolute right-1 top-4 h-1.5 w-3 rounded-sm bg-slate-950" /></span><span className="font-mono text-2xl text-cyan-300">E = mc²</span>
          </div>
          <h2 className="text-xl font-semibold">Побег от Физики / 1С</h2>
          <p className="grow text-dark-textMuted">Перепрыгивайте препятствия и пригибайтесь под волнами. Два режима и личный рекорд.</p>
          <Link className="btn btn-primary" to="/games/escape">Открыть раннер</Link>
        </article>
        <article className="card flex flex-col gap-3">
          <div aria-hidden="true" className="flex h-28 items-center justify-center gap-1 rounded-xl bg-slate-900">
            {Array.from('БАЙТ').map((letter, index) => <span key={letter} className={'grid h-11 w-11 place-items-center rounded-lg font-mono text-xl font-bold text-white ' + ['bg-emerald-700','bg-slate-700','bg-amber-700','bg-emerald-700'][index]}>{letter}</span>)}
          </div>
          <h2 className="text-xl font-semibold">404 · Word Not Found</h2>
          <p className="grow text-dark-textMuted">Угадайте слово за шесть попыток. Цвет букв поможет выбрать следующий ход.</p>
          <Link className="btn btn-primary" to="/games/word404">Открыть игру в слова</Link>
        </article>
        <article className="card flex flex-col gap-3">
          <div aria-hidden="true" className="c4-preview">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((slot) => (
              <span key={slot} className={`c4-preview__coin ${slot === 3 || slot === 4 ? 'c4-preview__coin--red' : ''}`}>К</span>
            ))}
          </div>
          <h2 className="text-xl font-semibold">4 в ряд</h2>
          <p className="grow text-dark-textMuted">Соберите четыре КепкаCoin в ряд против бота, случайного соперника или друга.</p>
          <Link className="btn btn-primary" to="/games/connect4">Открыть 4 в ряд</Link>
        </article>
      </div>
    </div>
  );
}
