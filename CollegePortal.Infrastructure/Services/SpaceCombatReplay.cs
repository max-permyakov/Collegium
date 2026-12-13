using System.Globalization;

namespace CollegePortal.Infrastructure.Services;

// Replays the fixed 60 Hz simulation in games/space-combat/combat.ts.
// Only controls, viewport resizes and upgrade choices come from the browser.
internal sealed class SpaceCombatReplay
{
    private const double Dt = 1d / 60;
    internal const string CurrentPrefix = "v3,";
    private const double ShipY = 366;
    internal const int MaxFrames = 2 * 60 * 60 * 60;
    private enum Phase { Playing, Upgrade, Over }
    private enum Kind { Scout, Wing, Guard, Seeker, Prism, Comet, Carrier, Lancer, Dreadnought, Hive, Tempest, Nova }
    private static readonly Kind[] BossOrder = [Kind.Carrier, Kind.Lancer, Kind.Dreadnought, Kind.Hive, Kind.Tempest, Kind.Nova];
    private enum Hazard { Bolt, Missile, Meteor }
    private enum Module
    {
        Shield, Shards, Beam, Rapid, Drive, Velocity, Repair, Primed, Salvo, Power,
        Plating, Grace, Combo, Multiplier, Caliber, Stasis, Critical, Siege, Recycle, Pierce, Bounty
    }

    private sealed class Enemy(Kind kind, int hp, double lane, int row)
    {
        public readonly Kind Kind = kind;
        public int MaxHp = hp;
        public readonly int Row = row;
        public readonly double Lane = lane;
        public int Hp = hp;
        public double X, Y;
    }
    private sealed class Shot(double x, double y, double vx, double vy, Enemy? origin = null, Hazard hazard = Hazard.Bolt)
    {
        public double X = x, Y = y;
        public double Vx = vx;
        public readonly double Vy = vy;
        public readonly Hazard Type = hazard;
        public readonly Enemy? Origin = origin;
        public List<Enemy>? Pierced;
    }
    private sealed class Strike(double x)
    {
        public double X = x, Warning = .95, Life = .38;
    }

    private uint _seed;
    private readonly bool _progressive, _adaptive;
    private int _waveTicks, _squadStart, _squadSize, _pressure, _reinforcements;
    private bool _core;
    private Phase _phase;
    private readonly List<Enemy> _enemies = [];
    private readonly List<Shot> _bolts = [], _hostile = [];
    private readonly List<Strike> _strikes = [];
    private readonly List<(Module Id, int Amount)> _choices = [];
    private int _maxHull = 5, _multiplier = 5, _caliber, _graceMs, _comboMs, _stasis;
    private int _critical, _siege, _recycleMs, _pierce, _bounty, _fastSalvos;
    private Enemy? _boss;
    private int _width, _wave = 1, _score, _hull = 5, _salvo = 1, _power = 1, _chain, _attack;
    private int _shield, _shards, _beam, _charges;
    private double _x, _speed = 260, _boltSpeed = 360, _interval = 1, _cooldown, _elapsed;
    private double _invincible, _chainTime, _enemyTimer, _shieldTimer, _beamTimer;
    private double Scale => Math.Clamp(_width / 235d, 2, 3.25);

    private SpaceCombatReplay(int seed, int width, int version)
    {
        _progressive = version >= 2;
        _adaptive = version >= 3;
        _seed = (uint)seed;
        _width = width;
        _x = width / 2d;
        StartWave();
    }

    internal static int? Score(int seed, string inputs, int frameBudget, CancellationToken ct = default)
    {
        var data = inputs.AsSpan();
        // Flights already underway retain their original rules and RNG sequence.
        int version = data.StartsWith(CurrentPrefix, StringComparison.Ordinal) ? 3 :
            data.StartsWith("v2,", StringComparison.Ordinal) ? 2 : 1;
        if (version >= 2) data = data[3..];
        SpaceCombatReplay? game = null;
        int remaining = Math.Min(MaxFrames, frameBudget);
        foreach (var range in data.Split(','))
        {
            ct.ThrowIfCancellationRequested();
            var token = data[range];
            if (token.Length < 2 || game?._phase == Phase.Over) return null;
            if (token[0] == 'w')
            {
                if (!Number(token[1..], out int width) || width is < 160 or > 2400) return null;
                if (game == null) game = new(seed, width, version);
                else game.Resize(width);
                continue;
            }
            if (game == null) return null;
            if (token[0] == 'u')
            {
                if (game._phase != Phase.Upgrade || !Number(token[1..], out int index) ||
                    index >= game._choices.Count) return null;
                game.Select(game._choices[index]);
                continue;
            }
            int colon = token.IndexOf(':');
            if (colon < 1 || !Number(token[..colon], out int frames) || frames < 1 || frames > remaining ||
                !Number(token[(colon + 1)..], out int control) || control > 1026) return null;
            remaining -= frames;
            for (int i = 0; i < frames; i++)
            {
                if (game._phase != Phase.Playing) return null;
                if ((i & 1023) == 0) ct.ThrowIfCancellationRequested();
                game.Tick(control);
            }
        }
        return game?._phase == Phase.Over ? game._score : null;
    }

    private static bool Number(ReadOnlySpan<char> text, out int value) =>
        int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out value);

    private double Random()
    {
        _seed = unchecked(_seed * 1664525u + 1013904223u);
        return _seed / 4294967296d;
    }

    private void Resize(int width)
    {
        if (_width == width) return;
        double ratio = (double)width / _width;
        _x = Math.Clamp(_x * ratio, 14, width - 14);
        foreach (var e in _enemies) e.X *= ratio;
        foreach (var b in _bolts) b.X *= ratio;
        foreach (var b in _hostile) b.X *= ratio;
        foreach (var s in _strikes) s.X *= ratio;
        _width = width;
    }

    private void StartWave()
    {
        _enemies.Clear(); _bolts.Clear(); _hostile.Clear(); _strikes.Clear(); _choices.Clear();
        _boss = null;
        _elapsed = _chainTime = 0;
        _chain = 0;
        _cooldown = _interval;
        _enemyTimer = 1.5;
        bool escort = _wave % 5 == 0;
        if (_adaptive)
        {
            _waveTicks = _reinforcements = _attack = 0;
            _core = false;
            double budget = _salvo * (_power + _shards + _pierce) / _interval;
            int group = (int)((escort ? 4 : 12) * budget / EnemyHp);
            int limit = escort ? 6 : Math.Min(32, 6 + (int)(_wave * .6) + _pressure * 2);
            SpawnSquad(Math.Clamp(group, escort ? 2 : 5, limit));
            _phase = Phase.Playing;
            return;
        }
        int cols = escort ? 3 : Math.Min(6, 3 + _wave / 6 + (_wave % 2 == 0 ? 1 : 0));
        int rows = !escort && _wave % 3 == 0 ? 3 : 2;
        for (int row = 0; row < rows; row++)
        for (int col = 0; col < cols; col++)
        {
            var kind = row == 0 && _wave >= 3 ? Kind.Guard : row % 2 == 1 ? Kind.Scout : Kind.Wing;
            int hp = (kind == Kind.Guard ? 4 : kind == Kind.Wing ? 3 : 2) + (_wave - 1) / (_progressive ? 4 : 15);
            _enemies.Add(new(kind, hp, (col + .5) / cols, row));
        }
        _phase = Phase.Playing;
        PositionEnemies();
    }

    private int EnemyHp => Math.Min(2 + (_wave - 1) / 7, 1 + _power * _salvo + _shards + _pierce);

    private void SpawnSquad(int requested)
    {
        int lanes = Math.Clamp((_width - 48) / 30, 3, 10);
        int count = Math.Min(requested, lanes * 5);
        int columns = Math.Min(lanes, (int)Math.Ceiling(Math.Sqrt(count * 1.5)));
        _squadSize = count;
        _squadStart = _waveTicks;
        for (int i = 0; i < count; i++)
        {
            int row = i / columns;
            int slot = (i + _wave + _reinforcements) % 7;
            var kind = _wave >= 4 && slot == 0 ? Kind.Comet
                : _wave >= 3 && slot == 1 ? Kind.Prism
                : _wave >= 2 && slot == 2 ? Kind.Seeker
                : row % 2 == 1 ? Kind.Scout : _wave >= 3 ? Kind.Guard : Kind.Wing;
            bool armored = kind is Kind.Wing or Kind.Guard or Kind.Comet;
            int hp = EnemyHp + (armored && i != 1 ? 1 : 0);
            double lane = .5 + (i % columns - (Math.Min(columns, count - row * columns) - 1) / 2d) / Math.Max(3, columns);
            _enemies.Add(new(kind, hp, lane, row));
        }
        PositionEnemies();
    }

    private void FinishSquad()
    {
        bool escort = _wave % 5 == 0;
        if (!escort && _reinforcements == 0)
            _pressure = Math.Clamp(_pressure + (_waveTicks < 900 ? 1 : _waveTicks > 1200 ? -1 : 0), 0, 4);
        if (_boss == null && _waveTicks < (escort ? 240 : 900))
        {
            int duration = Math.Max(45, _waveTicks - _squadStart);
            int remaining = (escort ? 315 : 1035) - _waveTicks;
            int count = _squadSize * remaining / duration;
            _reinforcements++;
            SpawnSquad(Math.Clamp(count, 1, escort ? 8 : 50));
        }
        else if (escort && _boss == null) SummonBoss();
        else
        {
            if (_boss != null) _hull = Math.Min(_maxHull, _hull + 1);
            _score += 50 * _wave;
            OfferModules();
        }
    }

    private void SummonBoss()
    {
        var kind = _wave % 15 == 0 ? Kind.Dreadnought : _wave % 15 == 5 ? Kind.Carrier : Kind.Lancer;
        int baseHp = kind == Kind.Dreadnought ? (_progressive ? 48 : 30) : 12;
        int hp = baseHp + _wave / 5 * (_progressive ? 8 : 2);
        if (_adaptive)
        {
            kind = BossOrder[(_wave / 5 - 1) % BossOrder.Length];
            double dps = _salvo * (_power + _siege) * (1 + _critical / 100d) / _interval;
            double time = Math.Max(8, 17 - _waveTicks / 60d);
            hp = Math.Max(10 + _wave / 5 * 3, (int)(dps * time * (_wave % 15 == 0 ? .98 : .82) + _beam * 2 + _pressure));
            _strikes.Clear();
        }
        _boss = new(kind, hp, .5, 0)
            { X = _width / 2d, Y = 64 };
        _enemies.Add(_boss);
        _bolts.Clear(); _hostile.Clear();
        _elapsed = 0; _attack = 0; _enemyTimer = 1.4;
    }

    private void PositionEnemies()
    {
        if (_boss != null)
        {
            _boss.X = _width / 2d + Math.Min(_width * .32, 155) * Math.Sin(_elapsed * (_boss.Kind == Kind.Lancer ? .85 : .49));
            _boss.Y = 68 + 12 * Math.Sin(_elapsed * .81);
            return;
        }
        double drift = Math.Sin(_elapsed * (.7 + Math.Min(_wave, 12) * .035)) * Math.Min(20, 6 + _wave * 3);
        double descent = _elapsed * Math.Min(3.2, 2.45 + _wave * .055);
        foreach (var e in _enemies)
        {
            e.X = 24 + e.Lane * (_width - 48) + drift;
            e.Y = 49 + e.Row * 29 + descent + Math.Sin(_elapsed * 2 + e.Lane * 6) * 3;
        }
    }

    private void OfferModules()
    {
        _phase = Phase.Upgrade;
        bool strong = _wave % 3 == 0;
        if (_adaptive ? strong && _wave % 5 <= 2 : _boss != null)
        {
            if (_shield < 3) _choices.Add((Module.Shield, _shield + 1));
            if (_shards < 3) _choices.Add((Module.Shards, _shards + 1));
            if (_beam < 3) _choices.Add((Module.Beam, _beam + 1));
            if (!_progressive)
            {
                if (_choices.Count < 3 && _salvo < 5) _choices.Add((Module.Salvo, 1));
                if (_choices.Count < 3) _choices.Add((Module.Power, 1));
                return;
            }
        }
        if (_choices.Count == 3) return;
        var pool = new List<(Module Id, int Amount)>();
        void Add(Module id, int amount, int room = int.MaxValue)
        {
            if (room > 0) pool.Add((id, Math.Min(amount, room)));
        }
        int offensive = 0;
        int tier = Math.Min(5, 1 + (_wave - 1) / 5);
        if (_adaptive)
        {
            if (strong)
            {
                Add(Module.Salvo, 1, Math.Min(4, 2 + _wave / 12) - _salvo);
                Add(Module.Power, 1, Math.Min(7, 2 + _wave / 6) - _power);
                if (_interval >= .56) Add(Module.Rapid, 6 + tier);
                if (_wave > 3)
                {
                    Add(Module.Critical, 3 + tier, 30 - _critical);
                    Add(Module.Siege, 1, 4 - _siege);
                    Add(Module.Pierce, 1, 1 - _pierce);
                    Add(Module.Plating, 1, 9 - _maxHull);
                    Add(Module.Recycle, 10 + tier * 2, 45 - _recycleMs);
                }
                if (pool.Count + _choices.Count < 3)
                {
                    Add(Module.Primed, 5);
                    Add(Module.Bounty, tier * 3);
                    Add(Module.Repair, 3, _maxHull - _hull);
                }
            }
            else
            {
                Add(Module.Drive, 4 + tier, 60 - (int)Math.Round((_speed - 260) / 2.6));
                Add(Module.Velocity, 5 + tier, 65 - (int)Math.Round((_boltSpeed - 360) / 3.6));
                if (_hull <= 2) _choices.Add((Module.Repair, 1));
                else Add(Module.Repair, 1, _maxHull - _hull);
                Add(Module.Grace, 50 + 10 * tier, 400 - _graceMs);
                Add(Module.Combo, 100 + 50 * tier, 2000 - _comboMs);
                Add(Module.Multiplier, 1, 12 - _multiplier);
                Add(Module.Caliber, 1, 5 - _caliber);
                Add(Module.Stasis, 1 + (tier + 1) / 2, 18 - _stasis);
                Add(Module.Primed, 2 + tier / 3);
                Add(Module.Bounty, tier);
            }
        }
        else if (_progressive)
        {
            int boost = (tier + 1) / 2;
            Add(Module.Salvo, boost, Math.Min(7, 3 + _wave / 6) - _salvo);
            Add(Module.Power, boost, 2 + _wave / 6 - _power);
            if (_interval > .32) Add(Module.Rapid, 4 + 2 * tier);
            Add(Module.Critical, 3 + 2 * tier, 50 - _critical);
            Add(Module.Siege, boost, 10 - _siege);
            Add(Module.Pierce, boost, 3 - _pierce);
            offensive = _wave == 1 ? 2 : pool.Count;
            Add(Module.Drive, 4 + 2 * tier, 100 - (int)Math.Round((_speed - 260) / 2.6));
            Add(Module.Velocity, 5 + tier * 3, 100 - (int)Math.Round((_boltSpeed - 360) / 3.6));
            Add(Module.Repair, tier, _maxHull - _hull);
            Add(Module.Plating, boost, 12 - _maxHull);
            Add(Module.Grace, 100 + 50 * tier, 1200 - _graceMs);
            Add(Module.Combo, 200 + 100 * tier, 3000 - _comboMs);
            Add(Module.Multiplier, boost, 12 - _multiplier);
            Add(Module.Caliber, tier, 10 - _caliber);
            Add(Module.Stasis, 3 + tier, 35 - _stasis);
            Add(Module.Recycle, 20 + tier * 10, 160 - _recycleMs);
            Add(Module.Primed, 4 + tier * 2);
            Add(Module.Bounty, 2 * tier);
        }
        else
        {
            if (_interval > .5) Add(Module.Rapid, 5);
            if (_speed < 390) Add(Module.Drive, 5);
            if (_boltSpeed < 540) Add(Module.Velocity, 5);
            if (_hull < 5) Add(Module.Repair, 1);
            if (pool.Count < 3) Add(Module.Primed, 1);
        }
        while (_choices.Count < 3 && pool.Count > 0)
        {
            int count = _choices.Count == 0 && offensive > 0 ? offensive : pool.Count;
            int i = (int)(Random() * count);
            _choices.Add(pool[i]);
            pool.RemoveAt(i);
        }
    }

    private void Select((Module Id, int Amount) choice)
    {
        var (module, amount) = choice;
        _fastSalvos = 0;
        switch (module)
        {
            case Module.Shield: _charges = ++_shield; break;
            case Module.Shards: _shards++; break;
            case Module.Beam: _beam++; _beamTimer = 0; break;
            case Module.Rapid: _interval *= 1 - amount / 100d; break;
            case Module.Drive: _speed += 2.6 * amount; break;
            case Module.Velocity: _boltSpeed += 3.6 * amount; break;
            case Module.Repair: _hull += amount; break;
            case Module.Salvo: _salvo += amount; break;
            case Module.Power: _power += amount; break;
            case Module.Plating: _maxHull += amount; _hull += amount; break;
            case Module.Grace: _graceMs += amount; break;
            case Module.Combo: _comboMs += amount; break;
            case Module.Multiplier: _multiplier += amount; break;
            case Module.Caliber: _caliber += amount; break;
            case Module.Stasis: _stasis += amount; break;
            case Module.Critical: _critical += amount; break;
            case Module.Siege: _siege += amount; break;
            case Module.Recycle: _recycleMs += amount; break;
            case Module.Pierce: _pierce += amount; break;
            case Module.Bounty: _bounty += amount; break;
            case Module.Primed: _fastSalvos = amount; break;
        }
        _wave++;
        StartWave();
        if (module == Module.Primed) _cooldown = 0;
    }

    private double ShieldDelay => (_adaptive ? 20 : 16) - _shield * 2;

    private void Damage()
    {
        if (_invincible > 0) return;
        _invincible = 1.05 + _graceMs / 1000d;
        if (_charges > 0)
        {
            if (_charges == _shield) _shieldTimer = ShieldDelay;
            _charges--;
            return;
        }
        _chain = 0; _chainTime = 0;
        if (--_hull == 0) _phase = Phase.Over;
    }

    private double HalfWidth(Enemy e) =>
        (e == _boss ? (e.Kind is Kind.Dreadnought or Kind.Nova ? 17 : 11.5) : 6) * Scale;

    private void Hit(Enemy e, int damage)
    {
        e.Hp -= damage;
        if (e.Hp > 0) return;
        if (_adaptive && e == _boss && !_core && _waveTicks < 900)
        {
            _core = true;
            e.Hp = e.MaxHp = (int)Math.Ceiling(e.MaxHp * (1020 - _waveTicks) / Math.Max(120, Math.Round(_elapsed * 60)));
            _enemyTimer = .35;
            return;
        }
        _chain = Math.Min(_chain + 1, _multiplier);
        _chainTime = 2.6 + _comboMs / 1000d;
        _score += (e == _boss ? 50 * _wave : 10) * _chain + _bounty;
        if (_recycleMs > 0) _cooldown = Math.Max(0, _cooldown - _recycleMs / 1000d);
        _enemies.Remove(e);
    }

    private void Split(Enemy e)
    {
        double Distance(Enemy target) => double.Hypot(target.X - e.X, target.Y - e.Y);
        var nearby = _enemies.Where(t => t != e && Distance(t) < 190).OrderBy(Distance).ToArray();
        int count = _adaptive ? _shards + 1 : 2 * _shards;
        for (int i = 0; i < count; i++)
        {
            double aim = i < nearby.Length ? Math.Atan2(nearby[i].Y - e.Y, nearby[i].X - e.X) : -Math.PI * (i + .5) / count;
            _bolts.Add(new(e.X, e.Y, Math.Cos(aim) * 240, Math.Sin(aim) * 240, e));
        }
    }

    private void FirePlayer()
    {
        _cooldown -= Dt;
        if (_cooldown <= 0)
        {
            if (_fastSalvos > 0) _fastSalvos--;
            _cooldown += _fastSalvos > 0 ? _interval / 2 : _interval;
            for (int i = 0; i < _salvo; i++)
            {
                double offset = i - (_salvo - 1) / 2d;
                _bolts.Add(new(_x + offset * 4, ShipY - 15, offset * (_progressive ? 18 : 25), -_boltSpeed));
            }
        }
        if (_beam > 0 && (_beamTimer -= Dt) <= 0)
        {
            for (int i = 0; i < _enemies.Count;)
            {
                var e = _enemies[i];
                if (Math.Abs(e.X - _x) <= HalfWidth(e) + 2)
                {
                    _beamTimer = (_adaptive ? 8 : 7) - _beam;
                    Hit(e, 1 + (_adaptive ? 1 : 2) * _beam);
                    if (e.Hp <= 0) continue;
                }
                i++;
            }
        }
        for (int i = _bolts.Count - 1; i >= 0; i--)
        {
            var b = _bolts[i];
            b.X += b.Vx * Dt; b.Y += b.Vy * Dt;
            Enemy? hit = null;
            for (int j = _enemies.Count - 1; j >= 0; j--)
            {
                var e = _enemies[j];
                if (e != b.Origin && b.Pierced?.Contains(e) != true &&
                    Math.Abs(e.X - b.X) < HalfWidth(e) + (b.Origin == null ? _caliber : 0) &&
                    Math.Abs(e.Y - b.Y) < (e == _boss ? 6 : 4) * Scale + 3) { hit = e; break; }
            }
            if (hit != null)
            {
                int damage = b.Origin == null ? _power + (hit == _boss ? _siege : 0) : 1;
                if (b.Origin == null && _critical > 0 && Random() * 100 < _critical) damage *= 2;
                Hit(hit, damage);
                if (_adaptive && b.Origin == null && b.Pierced == null && _shards > 0 && _boss == null) Split(hit);
                if (b.Origin == null && (b.Pierced?.Count ?? 0) < _pierce)
                    (b.Pierced ??= []).Add(hit);
                else _bolts.RemoveAt(i);
                if (!_adaptive && b.Origin == null && _shards > 0) Split(hit);
            }
            else if (b.Y < -10 || b.Y > 400 || b.X < -10 || b.X > _width + 10) _bolts.RemoveAt(i);
        }
    }

    private void Volley(Enemy e, int count, double spread, double speed)
    {
        speed *= 1 - _stasis / 100d;
        double aim = Math.Atan2(ShipY - e.Y, _x - e.X);
        for (int i = 0; i < count; i++)
        {
            double a = Math.Clamp(aim + (i - (count - 1) / 2d) * spread, .14, Math.PI - .14);
            _hostile.Add(new(e.X, e.Y + 9, Math.Cos(a) * speed, Math.Sin(a) * speed));
        }
    }

    private void Missile(Enemy shooter, double offset = 0) =>
        _hostile.Add(new(shooter.X + offset, shooter.Y + 10, offset * 3, 142 * (1 - _stasis / 100d), hazard: Hazard.Missile));

    private void Meteor(int offset = 0)
    {
        double target = Math.Clamp(_x + offset, 12, _width - 12);
        double x = target < _width / 2d ? Math.Min(_width - 12, target + 106) : Math.Max(12, target - 106);
        double vy = 218 * (1 - _stasis / 100d);
        _hostile.Add(new(x, -10, (target - x) * vy / (ShipY + 10), vy, hazard: Hazard.Meteor));
    }

    private void BossAttack(Enemy boss)
    {
        bool enraged = _core || boss.Hp <= boss.MaxHp / 2d;
        bool final = _wave % 15 == 0;
        bool even = _attack % 2 == 0;
        if (boss.Kind == Kind.Hive)
        {
            Missile(boss, -18);
            Missile(boss, 18);
        }
        else if (boss.Kind == Kind.Tempest || (boss.Kind == Kind.Nova && !even))
        {
            Meteor();
            Meteor(_attack % 4 < 2 ? 68 : -68);
        }
        else if (even && boss.Kind != Kind.Carrier)
        {
            _strikes.Add(new(_x));
            if (final && enraged) { _strikes.Add(new(_x - 60)); _strikes.Add(new(_x + 60)); }
        }
        if ((boss.Kind == Kind.Carrier && even) || (boss.Kind == Kind.Nova && enraged)) Missile(boss);
        int count = boss.Kind is Kind.Lancer or Kind.Hive ? 1 : (final ? 5 : 3) + (enraged ? 2 : 0);
        Volley(boss, count, .18, enraged ? 190 : 165);
        _enemyTimer = (final ? 1.15 : 1.48) * (enraged ? .8 : 1);
    }

    private void FireEnemies()
    {
        _enemyTimer -= Dt;
        if (_enemyTimer <= 0 && _enemies.Count > 0)
        {
            if (_adaptive) _attack++;
            if (_adaptive && _boss != null) BossAttack(_boss);
            else if (_boss != null)
            {
                bool enraged = _boss.Hp <= _boss.MaxHp / 2d, final = _boss.Kind == Kind.Dreadnought;
                if (++_attack % 2 == 0 && _boss.Kind != Kind.Carrier)
                {
                    _strikes.Add(new(_x));
                    if (final && enraged) { _strikes.Add(new(_x - 60)); _strikes.Add(new(_x + 60)); }
                }
                Volley(_boss, _boss.Kind == Kind.Lancer ? 1 : (final ? 5 : 3) + (enraged ? 2 : 0), .18, enraged ? 180 : 155);
                _enemyTimer = (final ? 1.15 : 1.65) * (enraged ? .8 : 1);
            }
            else
            {
                var e = _enemies[(int)(Random() * _enemies.Count)];
                double speed = _adaptive ? Math.Min(205, 119 + _wave * 4) : Math.Min(192, 117 + _wave * 3);
                if (e.Kind == Kind.Seeker) Missile(e);
                else if (e.Kind == Kind.Prism) _strikes.Add(new(_x));
                else if (e.Kind == Kind.Comet) Meteor();
                else if (e.Kind == Kind.Scout) _hostile.Add(new(e.X, e.Y + 9, 0, speed * (1 - _stasis / 100d)));
                else Volley(e, e.Kind == Kind.Guard ? 2 : 1, .2, speed);
                if (_adaptive && _wave >= 8 && _attack % 4 == 0) Meteor(_attack % 8 != 0 ? 48 : -48);
                double delay = _adaptive ? Math.Max(.54, 1.5 - _wave * .042 - _pressure * .045) : Math.Max(.65, 1.6 - _wave * .045);
                _enemyTimer = delay * (.85 + Random() * .3);
            }
        }
        for (int i = _strikes.Count - 1; i >= 0; i--)
        {
            var s = _strikes[i];
            if (s.Warning > 0) s.Warning -= Dt;
            else
            {
                if (Math.Abs(s.X - _x) < 17) Damage();
                s.Life -= Dt;
                if (s.Life <= 0) _strikes.RemoveAt(i);
            }
        }
        for (int i = _hostile.Count - 1; i >= 0; i--)
        {
            var b = _hostile[i];
            if (b.Type == Hazard.Missile && b.Y < ShipY - 78)
            {
                double desired = Math.Clamp((_x - b.X) * 2.8, -156, 156);
                b.Vx += Math.Clamp(desired - b.Vx, -300 * Dt, 300 * Dt);
            }
            b.X += b.Vx * Dt; b.Y += b.Vy * Dt;
            int radius = b.Type == Hazard.Meteor ? 16 : b.Type == Hazard.Missile ? 12 : 10;
            if (Math.Abs(b.X - _x) < radius && Math.Abs(b.Y - ShipY) < radius) { _hostile.RemoveAt(i); Damage(); }
            else if (b.Y > 400 || b.X < -5 || b.X > _width + 5) _hostile.RemoveAt(i);
        }
    }

    private void Tick(int control)
    {
        _waveTicks++;
        _elapsed += Dt;
        _invincible = Math.Max(0, _invincible - Dt);
        _chainTime = Math.Max(0, _chainTime - Dt);
        if (_chainTime == 0) _chain = 0;
        if (_charges < _shield && (_shieldTimer -= Dt) <= 0) { _charges++; _shieldTimer = ShieldDelay; }
        double travel = _speed * Dt;
        double delta = control <= 2 ? (control - 1) * travel : Math.Clamp((control - 3) / 1023d * _width - _x, -travel, travel);
        _x = Math.Clamp(_x + delta, 13, _width - 13);
        PositionEnemies();
        FirePlayer();
        FireEnemies();
        foreach (var e in _enemies) if (e.Y >= ShipY - 12) { _phase = Phase.Over; break; }
        if (_phase == Phase.Playing && _enemies.Count == 0)
        {
            if (_adaptive) FinishSquad();
            else if (_wave % 5 == 0 && _boss == null) SummonBoss();
            else { _score += 50 * _wave; OfferModules(); }
        }
    }
}
