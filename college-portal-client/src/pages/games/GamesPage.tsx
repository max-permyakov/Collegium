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
        <article className="card flex flex-col gap-3">
          <div className="relative flex h-28 items-center overflow-hidden rounded-xl bg-slate-950">
            <img src="/games/space-combat/interceptor.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[center_48%] [image-rendering:pixelated]" />
            <span aria-hidden="true" className="relative pl-5 text-3xl leading-[.82] font-black tracking-tighter text-orange-100 uppercase italic">Space<br /><span className="text-orange-300">Combat</span></span>
          </div>
          <h2 className="text-xl font-semibold">Space Combat</h2>
          <p className="grow text-dark-textMuted">Побеждайте боссов каждой пятой волны и оснащайте корабль щитом, осколками или сквозным лазером.</p>
          <Link className="btn btn-primary" to="/games/space-combat">Открыть Space Combat</Link>
        </article>
        <article className="card flex flex-col gap-3">
          <div aria-hidden="true" className="relative flex h-28 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-b from-red-950 via-stone-950 to-black">
            <span className="text-4xl font-black italic tracking-tighter text-red-500 [text-shadow:0_0_18px_rgba(239,68,68,.55)]">DOOM</span>
            <span className="absolute right-3 bottom-2 font-mono text-[10px] tracking-[.3em] text-red-300/80 uppercase">Freedoom</span>
          </div>
          <h2 className="text-xl font-semibold">DOOM · Freedoom</h2>
          <p className="grow text-dark-textMuted">Классический шутер в браузере: свободная кампания Freedoom на движке PrBoom+. Нужны клавиатура и мышь.</p>
          <Link className="btn btn-primary" to="/games/doom">Играть в DOOM</Link>
        </article>
      </div>
    </div>
  );
}
