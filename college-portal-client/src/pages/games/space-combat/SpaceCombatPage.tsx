import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gamesApi } from '../../../services/api';
import { FlightLeaderboard } from './FlightLeaderboard';
import { useAuth } from '../../../context/AuthContext';
import { bosses, Combat, FIELD_HEIGHT } from './combat';
import { abilities, describeModule, isAbility, isModuleWave, isStrongWave, MAX_RANK, modules } from './upgrades';
import type { Sound } from './combat';
import { makeRenderer } from './render';
import './space-combat.css';

const format = (n: number) => String(n).padStart(5, '0');
const GAME = 'space-combat';
const MODE = 'survival';
const snapshot = (g: Combat) => ({
  phase: g.phase, wave: g.wave, score: g.score, hull: g.hull, maxHull: g.maxHull, chain: g.chain,
  enemies: g.enemies.length, initial: g.initialCount, choices: g.choices,
  seconds: g.waveTicks / 60, reinforcements: g.reinforcements, core: g.core,
  interval: g.interval, salvo: g.salvo, power: g.power,
  ranks: { ...g.ranks }, charges: g.charges,
  boss: g.boss && { kind: g.boss.kind, hp: Math.max(0, g.boss.hp), maxHp: g.boss.maxHp },
});
function readBest(key: string) {
  try { return Math.max(0, Number(localStorage.getItem(key)) || 0); }
  catch { return 0; }
}
const tones = {
  laser: [650, 200, .065], impact: [180, 55, .08], damage: [130, 32, .24], clear: [390, 790, .27],
  beam: [880, 210, .2], shield: [290, 760, .14], alarm: [175, 95, .38],
};
function SpaceCombat({ recordKey }: { recordKey: string }) {
  const cache = useQueryClient();
  const boardKey = ['game-leaderboard', GAME, MODE, recordKey];
  const board = useQuery({
    queryKey: boardKey, staleTime: 0, refetchOnWindowFocus: true, networkMode: 'always',
    queryFn: async () => (await gamesApi.getLeaderboard(GAME, MODE)).data,
  });
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async ({ ticket, inputs }: { ticket: string; inputs: string }) =>
      (await gamesApi.submitScore(GAME, MODE, ticket, inputs)).data,
    onSuccess: () => cache.invalidateQueries({ queryKey: boardKey }),
  });
  const submit = save.mutate;
  const ticket = useRef('');
  const [starting, setStarting] = useState(false);
  const [localFlight, setLocalFlight] = useState(false);
  const mounted = useRef(false);
  const [initial] = useState(() => new Combat(600));
  const model = useRef(initial);
  const [hud, setHud] = useState(() => snapshot(initial));
  const [best, setBest] = useState(() => readBest(recordKey));
  const record = useRef(best);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wake = useRef<() => void>(() => {});
  const held = useRef(new Set<string>());
  const audio = useRef<AudioContext | null>(null);
  const soundEnabled = useRef(true);
  const lastImpact = useRef(-1);
  const [sound, setSound] = useState(true);
  const pointer = useRef<number | null>(null);

  const sync = useCallback(() => {
    const g = model.current;
    setHud(snapshot(g));
    if (g.phase === 'over' && g.score > 0 && ticket.current && g.replay) {
      submit({ ticket: ticket.current, inputs: g.replay.finish() });
      ticket.current = '';
    }
    if (g.score > record.current) {
      record.current = Math.max(readBest(recordKey), g.score);
      setBest(record.current);
      try { localStorage.setItem(recordKey, String(record.current)); } catch { /* Keep the session best in memory. */ }
    }
  }, [recordKey, submit]);
  function enableAudio() {
    if (!soundEnabled.current || !window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state === 'suspended') void audio.current.resume().catch(() => {});
    } catch { /* Audio is optional on devices with a restricted audio context. */ }
  }
  function playSound(key: Sound) {
    const ctx = audio.current;
    if (!soundEnabled.current || !ctx || ctx.state !== 'running') return;
    const [from, to, duration] = tones[key];
    const now = ctx.currentTime;
    if (key === 'impact') {
      if (now - lastImpact.current < .06) return;
      lastImpact.current = now;
    }
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = key === 'damage' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    gain.gain.setValueAtTime(.055, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now + duration);
  }
  function play() {
    held.current.clear();
    pointer.current = null;
    enableAudio();
    sync();
    wake.current();
  }
  async function start() {
    if (starting || save.isPending) return;
    enableAudio();
    setStarting(true);
    save.reset();
    let session;
    try { session = (await gamesApi.startRun(MODE, GAME)).data; }
    catch { /* A flight can still be played locally while the API is offline. */ }
    if (!mounted.current) return;
    ticket.current = session?.ticket ?? '';
    setLocalFlight(!session?.ticket);
    setStarting(false);
    model.current = new Combat(model.current.width, session?.seed);
    model.current.onSound = playSound;
    model.current.startWave();
    play();
  }
  const pause = useCallback(() => {
    const g = model.current;
    if (g.phase !== 'playing') return;
    g.phase = 'paused';
    g.direction = 0;
    g.target = null;
    held.current.clear();
    pointer.current = null;
    sync();
  }, [sync]);
  function resume() {
    model.current.phase = 'playing';
    play();
  }

  useEffect(() => {
    mounted.current = true;
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const draw = makeRenderer(ctx);
    let frame = 0, last = 0, accumulator = 0;
    const tick = (now: number) => {
      frame = 0;
      const g = model.current;
      if (g.phase !== 'playing') return;
      const { phase, wave, score, hull, chain, charges } = g;
      const bossHp = g.boss?.hp;
      const second = Math.floor(g.waveTicks / 60);
      const { reinforcements, core } = g;
      accumulator += Math.min((now - last) / 1000, .08);
      last = now;
      while (accumulator >= 1 / 60) { g.tick(1 / 60); accumulator -= 1 / 60; }
      draw(g);
      if (phase !== g.phase || wave !== g.wave || score !== g.score || hull !== g.hull ||
        second !== Math.floor(g.waveTicks / 60) || reinforcements !== g.reinforcements || core !== g.core ||
        chain !== g.chain || charges !== g.charges || bossHp !== g.boss?.hp) sync();
      if (g.phase === 'playing') frame = requestAnimationFrame(tick);
    };
    wake.current = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      accumulator = 0;
      frame = requestAnimationFrame(tick);
    };
    const resize = () => {
      const box = el.getBoundingClientRect();
      if (!box.height || !box.width) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(box.width * scale);
      el.height = Math.round(box.height * scale);
      const g = model.current;
      g.resize(FIELD_HEIGHT * box.width / box.height);
      ctx.setTransform(el.width / g.width, 0, 0, el.height / FIELD_HEIGHT, 0, 0);
      draw(g);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('blur', pause);
    return () => {
      mounted.current = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('blur', pause);
      if (audio.current) void audio.current.close().catch(() => {});
      audio.current = null;
    };
  }, [pause, sync]);

  useEffect(() => {
    if (hud.phase === 'playing') canvas.current?.focus({ preventScroll: true });
    if (['paused', 'over', 'upgrade'].includes(hud.phase)) panel.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [hud.phase]);

  function keys(e: KeyboardEvent, down: boolean) {
    const g = model.current;
    if (down && !e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
      if (g.phase === 'playing') pause();
      else if (g.phase === 'paused') resume();
      return;
    }
    if (g.phase !== 'playing' || !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) return;
    e.preventDefault();
    if (down) held.current.add(e.code); else held.current.delete(e.code);
    g.target = null;
    const left = held.current.has('ArrowLeft') || held.current.has('KeyA');
    const right = held.current.has('ArrowRight') || held.current.has('KeyD');
    g.direction = Number(right) - Number(left);
  }
  function steer(e: PointerEvent<HTMLCanvasElement>, down = false) {
    const g = model.current;
    if (g.phase !== 'playing' || !e.isPrimary) return;
    if (down) {
      e.currentTarget.setPointerCapture(e.pointerId);
      pointer.current = e.pointerId;
    }
    if (e.pointerType !== 'mouse' && pointer.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect();
    g.target = (e.clientX - box.left) * g.width / box.width;
  }
  const ready = hud.phase === 'ready';
  const rank = board.data?.currentUserRank;
  const ranked = rank != null && !localFlight;
  const equipped = abilities.filter(id => hud.ranks[id] > 0);
  const moduleReward = isModuleWave(hud.wave) && hud.choices.some(c => isAbility(c.id));
  const strong = isStrongWave(hud.wave);
  const finalBoss = hud.wave % 15 === 0;
  const nextBossWave = Math.ceil(hud.wave / 5) * 5;
  return (
    <div className="sc-page" onKeyDown={e => keys(e, true)} onKeyUp={e => keys(e, false)}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) pause(); }}>
      <nav className="sc-nav">
        <Link to="/games" className="sc-back">← Все игры</Link>
        <a href="#sc-ranking" className="sc-rank-link" onClick={pause}>
          Рейтинг игроков{rank != null && ` · №${rank}`} ↓
        </a>
      </nav>
      <header className="sc-heading">
        <h1>Space Combat</h1>
        <div className="sc-best"><span>{ranked ? 'Рекорд в рейтинге' : 'Рекорд на устройстве'}</span>
          <strong>{format(ranked ? board.data?.currentUserBest ?? 0 : best)}</strong></div>
      </header>
      <div className="sc-layout">
        <div className="sc-arena">
          <section className="sc-console" aria-label="Игровая арена">
            <div className="sc-bar">
              <div className="sc-readout"><small>Волна</small><b>{String(hud.wave).padStart(2, '0')}</b></div>
              <div className="sc-readout"><small>Очки</small><b>{format(hud.score)}</b></div>
              <div className="sc-readout"><small>Корпус</small><span className="sc-hull" aria-label={`Прочность ${hud.hull} из ${hud.maxHull}`}>
                {Array.from({ length: hud.maxHull }, (_, n) => <i key={n} className={n < hud.hull ? 'on' : ''} />)}
              </span></div>
              <div className="sc-actions">
                <button type="button" aria-label="Звук" aria-pressed={sound} title={sound ? 'Выключить звук' : 'Включить звук'} onClick={() => {
                  soundEnabled.current = !sound; setSound(!sound); enableAudio();
                  if (model.current.phase === 'playing') canvas.current?.focus();
                }}>
                  <span aria-hidden="true">{sound ? '◖))' : '◖×'}</span>
                </button>
                <button type="button" disabled={!['playing', 'paused'].includes(hud.phase)}
                  aria-label={hud.phase === 'paused' ? 'Продолжить бой' : 'Пауза'} title="Пауза (P)"
                  onClick={() => hud.phase === 'paused' ? resume() : pause()}>{hud.phase === 'paused' ? '▷' : 'Ⅱ'}</button>
              </div>
            </div>
            <div className={'sc-stage' + (ready ? ' sc-stage--ready' : '')}>
              <canvas ref={canvas} tabIndex={hud.phase === 'playing' ? 0 : -1} aria-label="Поле боя. Управляйте кораблём стрелками или касанием."
                onPointerDown={e => steer(e, true)} onPointerMove={e => steer(e)}
                onLostPointerCapture={() => { pointer.current = null; }} />
              {ready && <div className="sc-intro">
                <h2 lang="en"><span>Space</span><span>Combat</span></h2>
                <p>Каждую третью волну выбирайте сильное улучшение. Каждую пятую побеждайте босса, чтобы открыть боевые модули.</p>
                <button className="sc-launch" disabled={starting} onClick={start}><span aria-hidden="true">▶</span> {starting ? 'Готовим полёт…' : 'Начать полёт'}</button>
              </div>}
              {hud.boss && (hud.phase === 'playing' || hud.phase === 'paused') && <div className={'sc-boss' + (finalBoss ? ' sc-boss--final' : '')}>
                <div><b>{hud.core ? 'Ядро' : finalBoss ? 'Финальный босс' : 'Босс'} · {bosses[hud.boss.kind]}</b>
                  <span>{hud.boss.hp} / {hud.boss.maxHp}</span></div>
                <progress aria-label="Прочность босса" value={hud.boss.hp} max={hud.boss.maxHp} />
              </div>}
              {hud.phase === 'playing' && !hud.boss && hud.reinforcements > 0 &&
                <div key={hud.reinforcements} className="sc-alert">Подкрепление противника</div>}
              {hud.phase === 'playing' && hud.chain > 1 && <div className="sc-combo">Серия ×{hud.chain}</div>}
              {['upgrade', 'paused', 'over'].includes(hud.phase) && <div className="sc-shade" ref={panel}>
                <div className="sc-dialog">
                  {hud.phase === 'upgrade' ? <>
                    <small>Волна {hud.wave} · {hud.seconds.toFixed(1).replace('.', ',')} с{hud.boss && ' · Босс побеждён'}</small>
                    <h2>{moduleReward ? 'Боевой модуль' : strong ? 'Сильное улучшение' : 'Выберите улучшение'}</h2>
                    {hud.boss && !strong && abilities.some(id => hud.ranks[id] < MAX_RANK) &&
                      <p>Боевые модули доступны после волны {Math.ceil(hud.wave / 3) * 3}.</p>}
                    <div className="sc-options">{hud.choices.map(choice => <button key={choice.id} onClick={() => { model.current.select(choice.id); play(); }}>
                      <b>{modules[choice.id]} {isAbility(choice.id) && <em>Ур. {choice.amount}/{MAX_RANK}</em>}</b>
                      <span>{describeModule(choice)}</span>
                    </button>)}</div>
                  </> : hud.phase === 'paused' ? <>
                    <h2>Пауза</h2><button className="sc-launch" onClick={resume}>Продолжить полёт</button>
                  </> : <>
                    <small>{hud.hull ? 'Пришельцы прорвали рубеж' : 'Корабль потерян'}</small><h2>Полёт завершён</h2>
                    <p>Волна {hud.wave} · {hud.score.toLocaleString('ru-RU')} очк.</p>
                    {!localFlight && hud.score === 0 && <p>Для места в рейтинге наберите очки за уничтожение целей.</p>}
                    {localFlight && <p>Полёт без рейтинга. Результат сохранён на устройстве.</p>}
                    {save.isPending && <p role="status">Сохраняем результат…</p>}
                    {save.data && <p role="status">{save.data.isPersonalBest ? 'Новый рекорд!' : 'Результат сохранён.'}
                      {save.data.rank != null && ` Ваше место — ${save.data.rank}.`}</p>}
                    {save.isError && <p role="status">Не удалось записать результат. <button className="underline" onClick={() => save.variables && submit(save.variables)}>Повторить</button></p>}
                    <button className="sc-launch" disabled={starting || save.isPending} onClick={start}>{starting ? 'Готовим полёт…' : 'Новый полёт'}</button>
                    <a className="sc-results-link" href="#sc-ranking">К рейтингу ↓</a>
                  </>}
                </div>
              </div>}
            </div>
            <div className="sc-footer"><span><i /> Автоогонь</span><span>{hud.salvo} × {hud.power} ур. / {Number(hud.interval.toFixed(2)).toLocaleString('ru-RU')} с</span>
              {!ready && <strong>{Math.floor(hud.seconds)} с · Цели {hud.enemies} / {hud.initial}</strong>}
            </div>
            {!ready && <div className="sc-loadout">
              {!hud.boss && <span>{nextBossWave % 15 === 0 ? 'Финальный босс' : 'Босс'} · волна {nextBossWave}</span>}
              {!hud.boss && <span>Сильное улучшение · волна {Math.ceil(hud.wave / 3) * 3}</span>}
              {equipped.map(id => <span key={id}>{modules[id]} · ур. {hud.ranks[id]}{id === 'shield' && ` · заряд ${hud.charges}/${hud.ranks.shield}`}</span>)}
            </div>}
          </section>
          <p className="sc-help"><kbd>←</kbd> <kbd>→</kbd> или <kbd>A</kbd> <kbd>D</kbd> для манёвра. Можно вести корабль мышью или пальцем.</p>
        </div>
        <FlightLeaderboard board={board.data} localBest={best} localFlight={localFlight} failed={board.isError}
          refreshing={board.isFetching} refresh={() => { pause(); void board.refetch(); }} />
      </div>
    </div>
  );
}

export default function SpaceCombatPage() {
  const { user } = useAuth();
  const key = 'collegium.space-combat.best.' + user?.id;
  return <SpaceCombat key={key} recordKey={key} />;
}
