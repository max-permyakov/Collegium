import { abilities, beamDamage, beamDelay, isAbility, MAX_HULL, MAX_RANK, shardCount, shieldDelay } from './upgrades';
import type { Module, Ranks } from './upgrades';
import { FlightReplay } from './flightReplay';

export const FIELD_HEIGHT = 400;
export const SHIP_Y = 366;
export type Phase = 'ready' | 'playing' | 'paused' | 'upgrade' | 'over';
export type Sound = 'laser' | 'impact' | 'damage' | 'clear' | 'beam' | 'shield' | 'alarm';
export const bosses = {
  carrier: 'Бастион',
  lancer: 'Копьё',
  dreadnought: 'Левиафан',
} as const;
type BossKind = keyof typeof bosses;
type Kind = 'scout' | 'wing' | 'guard' | BossKind;
export type Enemy = { lane: number; x: number; y: number; row: number; hp: number; maxHp: number; kind: Kind };
type Boss = Enemy & { kind: BossKind };
export type Shot = { x: number; y: number; vx: number; vy: number };
type Bolt = Shot & { origin?: Enemy };
type Spark = Shot & { life: number; color: string };
type Strike = { x: number; warning: number; life: number };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export class Combat {
  width: number;
  phase: Phase = 'ready';
  wave = 1;
  score = 0;
  hull = MAX_HULL;
  x: number;
  direction = 0;
  target: number | null = null;
  speed = 260;
  boltSpeed = 360;
  interval = 1;
  salvo = 1;
  power = 1;
  cooldown = 1;
  elapsed = 0;
  invincible = 0;
  chain = 0;
  chainTime = 0;
  initialCount = 0;
  enemies: Enemy[] = [];
  boss: Boss | null = null;
  bolts: Bolt[] = [];
  hostile: Shot[] = [];
  sparks: Spark[] = [];
  strikes: Strike[] = [];
  choices: Module[] = [];
  ranks: Ranks = { shield: 0, shards: 0, beam: 0 };
  charges = 0;
  beamX = 0;
  beamFlash = 0;
  private shieldTimer = 0;
  private beamTimer = 0;
  private enemyTimer = 2;
  private attack = 0;
  readonly replay?: FlightReplay;
  private seed: number;
  onSound?: (sound: Sound) => void;

  get enemyScale() {
    return clamp(this.width / 235, 2, 3.25);
  }

  constructor(width: number, seed?: number) {
    this.width = clamp(Math.round(width), 160, 2400);
    this.x = this.width / 2;
    this.seed = seed ?? Math.floor(Math.random() * 0x80000000);
    if (seed !== undefined) this.replay = new FlightReplay(this.width);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  resize(width: number) {
    width = clamp(Math.round(width), 160, 2400);
    if (width === this.width) return;
    this.replay?.event('w' + width);
    const ratio = width / this.width;
    this.x = clamp(this.x * ratio, 14, width - 14);
    for (const list of [this.enemies, this.bolts, this.hostile, this.sparks, this.strikes]) {
      for (const item of list) item.x *= ratio;
    }
    this.beamX *= ratio;
    this.target = null;
    this.width = width;
  }

  startWave() {
    this.enemies = [];
    this.bolts = [];
    this.hostile = [];
    this.sparks = [];
    this.strikes = [];
    this.choices = [];
    this.boss = null;
    this.elapsed = 0;
    this.cooldown = this.interval;
    this.enemyTimer = 1.5;
    this.chain = this.chainTime = 0;
    const escort = this.wave % 5 === 0;
    const columns = escort ? 3 : Math.min(6, 3 + Math.floor(this.wave / 6) + Number(this.wave % 2 === 0));
    const rows = !escort && this.wave % 3 === 0 ? 3 : 2;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const kind = row === 0 && this.wave >= 3 ? 'guard' : row % 2 ? 'scout' : 'wing';
        const hp = { scout: 2, wing: 3, guard: 4 }[kind] + Math.floor((this.wave - 1) / 15);
        this.enemies.push({ lane: (col + 0.5) / columns, row, kind, hp, maxHp: hp, x: 0, y: 0 });
      }
    }
    this.initialCount = this.enemies.length;
    this.positionEnemies();
    this.phase = 'playing';
  }

  private summonBoss() {
    const kind = this.wave % 15 === 0 ? 'dreadnought' : this.wave % 15 === 5 ? 'carrier' : 'lancer';
    const hp = (kind === 'dreadnought' ? 30 : 12) + Math.floor(this.wave / 5) * 2;
    this.boss = { lane: .5, x: this.width / 2, y: 64, row: 0, kind, hp, maxHp: hp };
    this.enemies = [this.boss];
    this.initialCount = 1;
    this.bolts = [];
    this.hostile = [];
    this.elapsed = this.attack = 0;
    this.enemyTimer = 1.4;
    this.onSound?.('alarm');
  }

  private positionEnemies() {
    if (this.boss) {
      const travel = Math.min(this.width * .32, 155);
      this.boss.x = this.width / 2 + travel * Math.sin(this.elapsed * (this.boss.kind === 'lancer' ? .85 : .49));
      this.boss.y = 68 + 12 * Math.sin(this.elapsed * .81);
      return;
    }
    const drift = Math.sin(this.elapsed * (.7 + Math.min(this.wave, 12) * .035)) * Math.min(20, 6 + this.wave * 3);
    const descent = this.elapsed * Math.min(3.2, 2.45 + this.wave * .055);
    for (const e of this.enemies) {
      e.x = 24 + e.lane * (this.width - 48) + drift;
      e.y = 49 + e.row * 29 + descent + Math.sin(this.elapsed * 2 + e.lane * 6) * 3;
    }
  }

  private burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 18 + Math.random() * 75;
      this.sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .15 + Math.random() * .35, color });
    }
  }

  private damage() {
    if (this.invincible > 0) return;
    this.invincible = 1.05;
    if (this.charges) {
      if (this.charges === this.ranks.shield) this.shieldTimer = shieldDelay(this.ranks.shield);
      this.charges--;
      this.burst(this.x, SHIP_Y, '#79efdb', 14);
      this.onSound?.('shield');
      return;
    }
    this.hull--;
    this.chain = this.chainTime = 0;
    this.burst(this.x, SHIP_Y, '#ffa477', 18);
    this.onSound?.('damage');
    if (!this.hull) this.phase = 'over';
  }

  private offerModules() {
    if (this.boss) {
      this.choices = abilities.filter(id => this.ranks[id] < MAX_RANK);
      if (this.choices.length < 3 && this.salvo < 5) this.choices.push('salvo');
      if (this.choices.length < 3) this.choices.push('power');
    } else {
      const pool: Module[] = [];
      if (this.interval > .5) pool.push('rapid');
      if (this.speed < 390) pool.push('drive');
      if (this.boltSpeed < 540) pool.push('velocity');
      if (this.hull < MAX_HULL) pool.push('repair');
      if (pool.length < 3) pool.push('primed');
      this.choices = [];
      while (this.choices.length < 3 && pool.length) {
        this.choices.push(pool.splice(Math.floor(this.random() * pool.length), 1)[0]);
      }
    }
    this.direction = 0;
    this.target = null;
    this.phase = 'upgrade';
    this.onSound?.('clear');
  }

  select(id: Module) {
    if (this.phase !== 'upgrade' || !this.choices.includes(id)) return;
    this.replay?.event('u' + this.choices.indexOf(id));
    if (isAbility(id)) {
      this.ranks[id]++;
      if (id === 'shield') this.charges = this.ranks.shield;
      if (id === 'beam') this.beamTimer = 0;
    } else {
      switch (id) {
        case 'rapid': this.interval *= .95; break;
        case 'salvo': this.salvo++; break;
        case 'drive': this.speed += 13; break;
        case 'velocity': this.boltSpeed += 18; break;
        case 'power': this.power++; break;
        case 'repair': this.hull++; break;
      }
    }
    this.wave++;
    this.startWave();
    if (id === 'primed') this.cooldown = 0;
  }

  private hit(e: Enemy, damage: number) {
    e.hp -= damage;
    this.burst(e.x, e.y, e.hp > 0 ? '#bcb5ff' : '#ffc988', e.hp > 0 ? 4 : 12);
    if (e.hp > 0) return;
    this.chain = Math.min(this.chain + 1, 5);
    this.chainTime = 2.6;
    this.score += (e === this.boss ? 50 * this.wave : 10) * this.chain;
    this.enemies.splice(this.enemies.indexOf(e), 1);
  }

  private split(e: Enemy) {
    const count = shardCount(this.ranks.shards);
    const distance = (target: Enemy) => Math.hypot(target.x - e.x, target.y - e.y);
    const nearby = this.enemies.filter(target => target !== e && distance(target) < 190)
      .sort((a, b) => distance(a) - distance(b));
    for (let i = 0; i < count; i++) {
      const other = nearby[i];
      const aim = other ? Math.atan2(other.y - e.y, other.x - e.x) : -Math.PI * (i + .5) / count;
      this.bolts.push({ x: e.x, y: e.y, vx: Math.cos(aim) * 240, vy: Math.sin(aim) * 240, origin: e });
    }
  }

  private halfWidth(e: Enemy) {
    if (e === this.boss) return (e.kind === 'dreadnought' ? 17 : 11.5) * this.enemyScale;
    return 6 * this.enemyScale;
  }

  private firePlayer(dt: number) {
    this.cooldown -= dt;
    if (this.cooldown <= 0) {
      this.cooldown += this.interval;
      for (let i = 0; i < this.salvo; i++) {
        const offset = i - (this.salvo - 1) / 2;
        this.bolts.push({ x: this.x + offset * 4, y: SHIP_Y - 15, vx: offset * 25, vy: -this.boltSpeed });
      }
      this.onSound?.('laser');
    }
    this.beamFlash = Math.max(0, this.beamFlash - dt);
    if (this.ranks.beam) {
      this.beamTimer -= dt;
      if (this.beamTimer <= 0) {
        const targets = this.enemies.filter(e => Math.abs(e.x - this.x) <= this.halfWidth(e) + 2);
        if (targets.length) {
          this.beamX = this.x;
          this.beamFlash = .2;
          this.beamTimer = beamDelay(this.ranks.beam);
          for (const e of targets) this.hit(e, beamDamage(this.ranks.beam));
          this.onSound?.('beam');
        }
      }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const e = this.enemies.findLast(e => e !== b.origin && Math.abs(e.x - b.x) < this.halfWidth(e) &&
        Math.abs(e.y - b.y) < (e === this.boss ? 6 : 4) * this.enemyScale + 3);
      if (e) {
        this.hit(e, b.origin ? 1 : this.power);
        this.bolts.splice(i, 1);
        if (!b.origin && this.ranks.shards) this.split(e);
        this.onSound?.('impact');
      } else if (b.y < -10 || b.y > FIELD_HEIGHT || b.x < -10 || b.x > this.width + 10) this.bolts.splice(i, 1);
    }
  }

  private volley(shooter: Enemy, count: number, spread: number, speed: number) {
    const aim = Math.atan2(SHIP_Y - shooter.y, this.x - shooter.x);
    for (let i = 0; i < count; i++) {
      const angle = clamp(aim + (i - (count - 1) / 2) * spread, .14, Math.PI - .14);
      this.hostile.push({ x: shooter.x, y: shooter.y + 9, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
  }

  private fireEnemies(dt: number) {
    this.enemyTimer -= dt;
    if (this.enemyTimer <= 0 && this.enemies.length) {
      const boss = this.boss;
      if (boss) {
        const enraged = boss.hp <= boss.maxHp / 2;
        const final = boss.kind === 'dreadnought';
        this.attack++;
        if (boss.kind !== 'carrier' && this.attack % 2 === 0) {
          this.strikes.push({ x: this.x, warning: .95, life: .38 });
          if (final && enraged) {
            for (const dx of [-60, 60]) this.strikes.push({ x: this.x + dx, warning: .95, life: .38 });
          }
        }
        const count = boss.kind === 'lancer' ? 1 : (final ? 5 : 3) + (enraged ? 2 : 0);
        this.volley(boss, count, .18, enraged ? 180 : 155);
        this.enemyTimer = (final ? 1.15 : 1.65) * (enraged ? .8 : 1);
      } else {
        const shooter = this.enemies[Math.floor(this.random() * this.enemies.length)];
        const speed = Math.min(192, 117 + this.wave * 3);
        if (shooter.kind === 'scout') {
          this.hostile.push({ x: shooter.x, y: shooter.y + 9, vx: 0, vy: speed });
        } else this.volley(shooter, shooter.kind === 'guard' ? 2 : 1, .2, speed);
        this.enemyTimer = Math.max(.65, 1.6 - this.wave * .045) * (.85 + this.random() * .3);
      }
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const strike = this.strikes[i];
      if (strike.warning > 0) strike.warning -= dt;
      else {
        if (Math.abs(strike.x - this.x) < 17) this.damage();
        strike.life -= dt;
        if (strike.life <= 0) this.strikes.splice(i, 1);
      }
    }
    for (let i = this.hostile.length - 1; i >= 0; i--) {
      const b = this.hostile[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (Math.abs(b.x - this.x) < 10 && Math.abs(b.y - SHIP_Y) < 10) {
        this.hostile.splice(i, 1);
        this.damage();
      } else if (b.y > FIELD_HEIGHT || b.x < -5 || b.x > this.width + 5) this.hostile.splice(i, 1);
    }
  }

  tick(dt: number) {
    if (this.phase !== 'playing') return;
    this.elapsed += dt;
    this.invincible = Math.max(0, this.invincible - dt);
    this.chainTime = Math.max(0, this.chainTime - dt);
    if (!this.chainTime) this.chain = 0;
    if (this.charges < this.ranks.shield) {
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) {
        this.charges++;
        this.shieldTimer = shieldDelay(this.ranks.shield);
      }
    }
    const travel = this.speed * dt;
    const pointer = this.target === null ? null : clamp(Math.round(1023 * this.target / this.width), 0, 1023);
    this.replay?.tick(pointer === null ? 1 + this.direction : 3 + pointer);
    const delta = pointer === null ? this.direction * travel : clamp(pointer / 1023 * this.width - this.x, -travel, travel);
    this.x = clamp(this.x + delta, 13, this.width - 13);
    this.positionEnemies();
    this.firePlayer(dt);
    this.fireEnemies(dt);
    for (const p of this.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    if (this.sparks.length) this.sparks = this.sparks.filter(p => p.life > 0);
    if (this.enemies.some(e => e.y >= SHIP_Y - 12)) this.phase = 'over';
    if (this.phase === 'playing' && !this.enemies.length) {
      if (this.wave % 5 === 0 && !this.boss) this.summonBoss();
      else {
        this.score += 50 * this.wave;
        this.offerModules();
      }
    }
  }
}
