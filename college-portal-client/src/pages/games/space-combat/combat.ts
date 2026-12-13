import { abilities, beamDamage, beamDelay, isAbility, isModuleWave, isStrongWave, MAX_HULL, MAX_RANK, shardCount, shieldDelay, waveTier } from './upgrades';
import type { Module, Ranks, Upgrade } from './upgrades';
import { FlightReplay } from './flightReplay';

export const FIELD_HEIGHT = 400;
export const SHIP_Y = 366;
export type Phase = 'ready' | 'playing' | 'paused' | 'upgrade' | 'over';
export type Sound = 'laser' | 'impact' | 'damage' | 'clear' | 'beam' | 'shield' | 'alarm';
export const bosses = {
  carrier: 'Бастион',
  lancer: 'Копьё',
  dreadnought: 'Левиафан',
  hive: 'Рой',
  tempest: 'Буревестник',
  nova: 'Сверхновая',
} as const;
type BossKind = keyof typeof bosses;
const bossOrder: BossKind[] = ['carrier', 'lancer', 'dreadnought', 'hive', 'tempest', 'nova'];
type Kind = 'scout' | 'wing' | 'guard' | 'seeker' | 'prism' | 'comet' | BossKind;
export type Enemy = { lane: number; x: number; y: number; row: number; hp: number; maxHp: number; kind: Kind };
type Boss = Enemy & { kind: BossKind };
export type Shot = { x: number; y: number; vx: number; vy: number };
type Bolt = Shot & { origin?: Enemy; pierced?: Enemy[] };
type Spark = Shot & { life: number; color: string };
type Strike = { x: number; warning: number; life: number };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export class Combat {
  width: number;
  phase: Phase = 'ready';
  wave = 1;
  score = 0;
  hull = MAX_HULL;
  maxHull = MAX_HULL;
  x: number;
  direction = 0;
  target: number | null = null;
  speed = 260;
  boltSpeed = 360;
  interval = 1;
  salvo = 1;
  power = 1;
  caliber = 0;
  private graceMs = 0;
  private comboMs = 0;
  private multiplier = 5;
  private stasis = 0;
  private critical = 0;
  private siege = 0;
  private recycleMs = 0;
  private pierce = 0;
  private bounty = 0;
  private fastSalvos = 0;
  cooldown = 1;
  elapsed = 0;
  waveTicks = 0;
  reinforcements = 0;
  core = false;
  private squadStart = 0;
  private squadSize = 0;
  private pressure = 0;
  invincible = 0;
  chain = 0;
  chainTime = 0;
  initialCount = 0;
  enemies: Enemy[] = [];
  boss: Boss | null = null;
  bolts: Bolt[] = [];
  hostile: (Shot & { kind?: 'missile' | 'meteor' })[] = [];
  sparks: Spark[] = [];
  strikes: Strike[] = [];
  choices: Upgrade[] = [];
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
    this.waveTicks = this.reinforcements = this.attack = 0;
    this.core = false;
    this.initialCount = 0;
    const escort = this.wave % 5 === 0;
    const budget = this.salvo * (this.power + this.ranks.shards + this.pierce) / this.interval;
    const group = Math.floor((escort ? 4 : 12) * budget / this.enemyHp);
    const limit = escort ? 6 : Math.min(32, 6 + Math.floor(this.wave * .6) + this.pressure * 2);
    this.spawnSquad(clamp(group, escort ? 2 : 5, limit));
    this.phase = 'playing';
  }

  private get enemyHp() {
    const capacity = this.power * this.salvo + this.ranks.shards + this.pierce;
    return Math.min(2 + Math.floor((this.wave - 1) / 7), 1 + capacity);
  }

  private spawnSquad(requested: number) {
    const lanes = clamp(Math.floor((this.width - 48) / 30), 3, 10);
    const count = Math.min(requested, lanes * 5);
    const columns = Math.min(lanes, Math.ceil(Math.sqrt(count * 1.5)));
    this.squadSize = count;
    this.squadStart = this.waveTicks;
    this.initialCount += count;
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / columns);
      const slot = (i + this.wave + this.reinforcements) % 7;
      const kind = this.wave >= 4 && slot === 0 ? 'comet'
        : this.wave >= 3 && slot === 1 ? 'prism'
        : this.wave >= 2 && slot === 2 ? 'seeker'
        : row % 2 ? 'scout' : this.wave >= 3 ? 'guard' : 'wing';
      const armored = kind === 'wing' || kind === 'guard' || kind === 'comet';
      const hp = this.enemyHp + Number(armored && i !== 1);
      const lane = .5 + (i % columns - (Math.min(columns, count - row * columns) - 1) / 2) / Math.max(3, columns);
      this.enemies.push({ lane, row, kind, hp, maxHp: hp, x: 0, y: 0 });
    }
    this.positionEnemies();
  }

  private finishSquad() {
    const escort = this.wave % 5 === 0;
    if (!escort && !this.reinforcements) {
      this.pressure = clamp(this.pressure + (this.waveTicks < 900 ? 1 : this.waveTicks > 1200 ? -1 : 0), 0, 4);
    }
    if (!this.boss && this.waveTicks < (escort ? 240 : 900)) {
      // Project current kills per tick onto the time left. Small cleanup groups
      // at the end keep slower builds from getting a second full wave.
      const duration = Math.max(45, this.waveTicks - this.squadStart);
      const remaining = (escort ? 315 : 1035) - this.waveTicks;
      const count = Math.floor(this.squadSize * remaining / duration);
      this.reinforcements++;
      this.spawnSquad(clamp(count, 1, escort ? 8 : 50));
      this.onSound?.('alarm');
    } else if (escort && !this.boss) {
      this.summonBoss();
    } else {
      if (this.boss) this.hull = Math.min(this.maxHull, this.hull + 1);
      this.score += 50 * this.wave;
      this.offerModules();
    }
  }

  private summonBoss() {
    const kind = bossOrder[(this.wave / 5 - 1) % bossOrder.length];
    const dps = this.salvo * (this.power + this.siege) * (1 + this.critical / 100) / this.interval;
    const time = Math.max(8, 17 - this.waveTicks / 60);
    const hp = Math.max(10 + Math.floor(this.wave / 5) * 3,
      Math.floor(dps * time * (this.wave % 15 === 0 ? .98 : .82) + this.ranks.beam * 2 + this.pressure));
    this.boss = { lane: .5, x: this.width / 2, y: 64, row: 0, kind, hp, maxHp: hp };
    this.enemies = [this.boss];
    this.initialCount = 1;
    this.strikes = [];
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
    this.invincible = 1.05 + this.graceMs / 1000;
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
    // Keep order, limits and random draws in sync with SpaceCombatReplay.OfferModules.
    const tier = waveTier(this.wave);
    const pool: Upgrade[] = [];
    const add = (id: Module, amount: number, room = amount) => {
      if (room > 0) pool.push({ id, amount: Math.min(amount, room) });
    };
    this.choices = [];
    if (isModuleWave(this.wave)) {
      for (const id of abilities) {
        if (this.ranks[id] < MAX_RANK) this.choices.push({ id, amount: this.ranks[id] + 1 });
      }
    }
    if (isStrongWave(this.wave)) {
      add('salvo', 1, Math.min(4, 2 + Math.floor(this.wave / 12)) - this.salvo);
      add('power', 1, Math.min(7, 2 + Math.floor(this.wave / 6)) - this.power);
      if (this.interval >= .56) add('rapid', 6 + tier);
      if (this.wave > 3) {
        add('critical', 3 + tier, 30 - this.critical);
        add('siege', 1, 4 - this.siege);
        add('pierce', 1, 1 - this.pierce);
        add('plating', 1, 9 - this.maxHull);
        add('recycle', 10 + tier * 2, 45 - this.recycleMs);
      }
      // Maxed builds can still earn enhanced versions of repeatable rewards.
      if (pool.length + this.choices.length < 3) {
        add('primed', 5);
        add('bounty', tier * 3);
        add('repair', 3, this.maxHull - this.hull);
      }
    } else {
      add('drive', 4 + tier, 60 - Math.round((this.speed - 260) / 2.6));
      add('velocity', 5 + tier, 65 - Math.round((this.boltSpeed - 360) / 3.6));
      if (this.hull <= 2) this.choices.push({ id: 'repair', amount: 1 });
      else add('repair', 1, this.maxHull - this.hull);
      add('grace', 50 + 10 * tier, 400 - this.graceMs);
      add('combo', 100 + 50 * tier, 2000 - this.comboMs);
      add('multiplier', 1, 12 - this.multiplier);
      add('caliber', 1, 5 - this.caliber);
      add('stasis', 1 + Math.ceil(tier / 2), 18 - this.stasis);
      add('primed', 2 + Math.floor(tier / 3));
      add('bounty', tier);
    }
    while (this.choices.length < 3 && pool.length) {
      this.choices.push(pool.splice(Math.floor(this.random() * pool.length), 1)[0]);
    }
    this.direction = 0;
    this.target = null;
    this.phase = 'upgrade';
    this.onSound?.('clear');
  }

  select(id: Module) {
    const index = this.choices.findIndex(choice => choice.id === id);
    if (this.phase !== 'upgrade' || index < 0) return;
    this.replay?.event('u' + index);
    const { amount } = this.choices[index];
    this.fastSalvos = 0;
    if (isAbility(id)) {
      this.ranks[id] = amount;
      if (id === 'shield') this.charges = this.ranks.shield;
      if (id === 'beam') this.beamTimer = 0;
    } else {
      switch (id) {
        case 'rapid': this.interval *= 1 - amount / 100; break;
        case 'salvo': this.salvo += amount; break;
        case 'drive': this.speed += 2.6 * amount; break;
        case 'velocity': this.boltSpeed += 3.6 * amount; break;
        case 'power': this.power += amount; break;
        case 'repair': this.hull += amount; break;
        case 'plating': this.maxHull += amount; this.hull += amount; break;
        case 'grace': this.graceMs += amount; break;
        case 'combo': this.comboMs += amount; break;
        case 'multiplier': this.multiplier += amount; break;
        case 'caliber': this.caliber += amount; break;
        case 'stasis': this.stasis += amount; break;
        case 'critical': this.critical += amount; break;
        case 'siege': this.siege += amount; break;
        case 'recycle': this.recycleMs += amount; break;
        case 'pierce': this.pierce += amount; break;
        case 'bounty': this.bounty += amount; break;
        case 'primed': this.fastSalvos = amount; break;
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
    if (e === this.boss && !this.core && this.waveTicks < 900) {
      this.core = true;
      e.hp = e.maxHp = Math.max(1, Math.ceil(e.maxHp * (1020 - this.waveTicks) / Math.max(120, Math.round(this.elapsed * 60))));
      this.enemyTimer = .35;
      this.onSound?.('alarm');
      return;
    }
    this.chain = Math.min(this.chain + 1, this.multiplier);
    this.chainTime = 2.6 + this.comboMs / 1000;
    this.score += (e === this.boss ? 50 * this.wave : 10) * this.chain + this.bounty;
    if (this.recycleMs) this.cooldown = Math.max(0, this.cooldown - this.recycleMs / 1000);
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
    if (e === this.boss) return (this.wave % 15 === 0 ? 17 : 11.5) * this.enemyScale;
    return 6 * this.enemyScale;
  }

  private firePlayer(dt: number) {
    this.cooldown -= dt;
    if (this.cooldown <= 0) {
      if (this.fastSalvos) this.fastSalvos--;
      this.cooldown += this.fastSalvos ? this.interval / 2 : this.interval;
      for (let i = 0; i < this.salvo; i++) {
        const offset = i - (this.salvo - 1) / 2;
        this.bolts.push({ x: this.x + offset * 4, y: SHIP_Y - 15, vx: offset * 18, vy: -this.boltSpeed });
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
      const widthBonus = b.origin ? 0 : this.caliber;
      const e = this.enemies.findLast(e => e !== b.origin && !b.pierced?.includes(e) && Math.abs(e.x - b.x) < this.halfWidth(e) + widthBonus &&
        Math.abs(e.y - b.y) < (e === this.boss ? 6 : 4) * this.enemyScale + 3);
      if (e) {
        let damage = b.origin ? 1 : this.power + (e === this.boss ? this.siege : 0);
        if (!b.origin && this.critical && this.random() * 100 < this.critical) {
          damage *= 2;
          this.burst(e.x, e.y, '#fff399', 10);
        }
        this.hit(e, damage);
        if (!b.origin && !b.pierced && this.ranks.shards && !this.boss) this.split(e);
        if (!b.origin && (b.pierced?.length ?? 0) < this.pierce) {
          b.pierced ??= [];
          b.pierced.push(e);
        } else this.bolts.splice(i, 1);
        this.onSound?.('impact');
      } else if (b.y < -10 || b.y > FIELD_HEIGHT || b.x < -10 || b.x > this.width + 10) this.bolts.splice(i, 1);
    }
  }

  private volley(shooter: Enemy, count: number, spread: number, speed: number) {
    speed *= 1 - this.stasis / 100;
    const aim = Math.atan2(SHIP_Y - shooter.y, this.x - shooter.x);
    for (let i = 0; i < count; i++) {
      const angle = clamp(aim + (i - (count - 1) / 2) * spread, .14, Math.PI - .14);
      this.hostile.push({ x: shooter.x, y: shooter.y + 9, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
  }

  private missile(shooter: Enemy, offset = 0) {
    this.hostile.push({ kind: 'missile', x: shooter.x + offset, y: shooter.y + 10,
      vx: offset * 3, vy: 142 * (1 - this.stasis / 100) });
  }

  private meteor(offset = 0) {
    const target = clamp(this.x + offset, 12, this.width - 12);
    const x = target < this.width / 2 ? Math.min(this.width - 12, target + 106) : Math.max(12, target - 106);
    const vy = 218 * (1 - this.stasis / 100);
    this.hostile.push({ kind: 'meteor', x, y: -10, vx: (target - x) * vy / (SHIP_Y + 10), vy });
  }

  private bossAttack(boss: Boss) {
    const enraged = this.core || boss.hp <= boss.maxHp / 2;
    const final = this.wave % 15 === 0;
    const even = this.attack % 2 === 0;
    if (boss.kind === 'hive') {
      this.missile(boss, -18);
      this.missile(boss, 18);
    } else if (boss.kind === 'tempest' || (boss.kind === 'nova' && !even)) {
      this.meteor();
      this.meteor(this.attack % 4 < 2 ? 68 : -68);
    } else if (even && boss.kind !== 'carrier') {
      this.strikes.push({ x: this.x, warning: .95, life: .38 });
      if (final && enraged) {
        for (const dx of [-60, 60]) this.strikes.push({ x: this.x + dx, warning: .95, life: .38 });
      }
    }
    if ((boss.kind === 'carrier' && even) || (boss.kind === 'nova' && enraged)) this.missile(boss);
    const count = boss.kind === 'lancer' || boss.kind === 'hive' ? 1 : (final ? 5 : 3) + (enraged ? 2 : 0);
    this.volley(boss, count, .18, enraged ? 190 : 165);
    this.enemyTimer = (final ? 1.15 : 1.48) * (enraged ? .8 : 1);
  }

  private fireEnemies(dt: number) {
    this.enemyTimer -= dt;
    if (this.enemyTimer <= 0 && this.enemies.length) {
      this.attack++;
      if (this.boss) this.bossAttack(this.boss);
      else {
        const shooter = this.enemies[Math.floor(this.random() * this.enemies.length)];
        const speed = Math.min(205, 119 + this.wave * 4);
        if (shooter.kind === 'seeker') this.missile(shooter);
        else if (shooter.kind === 'prism') this.strikes.push({ x: this.x, warning: .95, life: .38 });
        else if (shooter.kind === 'comet') this.meteor();
        else if (shooter.kind === 'scout') {
          this.hostile.push({ x: shooter.x, y: shooter.y + 9, vx: 0, vy: speed * (1 - this.stasis / 100) });
        } else this.volley(shooter, shooter.kind === 'guard' ? 2 : 1, .2, speed);
        if (this.wave >= 8 && this.attack % 4 === 0) this.meteor(this.attack % 8 ? 48 : -48);
        this.enemyTimer = Math.max(.54, 1.5 - this.wave * .042 - this.pressure * .045) * (.85 + this.random() * .3);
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
      if (b.kind === 'missile' && b.y < SHIP_Y - 78) {
        const desired = clamp((this.x - b.x) * 2.8, -156, 156);
        b.vx += clamp(desired - b.vx, -300 * dt, 300 * dt);
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const radius = b.kind === 'meteor' ? 16 : b.kind === 'missile' ? 12 : 10;
      if (Math.abs(b.x - this.x) < radius && Math.abs(b.y - SHIP_Y) < radius) {
        this.hostile.splice(i, 1);
        this.damage();
      } else if (b.y > FIELD_HEIGHT || b.x < -5 || b.x > this.width + 5) this.hostile.splice(i, 1);
    }
  }

  tick(dt: number) {
    if (this.phase !== 'playing') return;
    this.waveTicks++;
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
    if (this.phase === 'playing' && !this.enemies.length) this.finishSquad();
  }
}
