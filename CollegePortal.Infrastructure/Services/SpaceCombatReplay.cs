using System.Globalization;

namespace CollegePortal.Infrastructure.Services;

// Replays the fixed 60 Hz simulation in games/space-combat/combat.ts.
// Only controls, viewport resizes and upgrade choices come from the browser.
internal sealed class SpaceCombatReplay
{
    private const double Dt = 1d / 60;
    private const double ShipY = 366;
    internal const int MaxFrames = 2 * 60 * 60 * 60;
    private enum Phase { Playing, Upgrade, Over }
    private enum Kind { Scout, Wing, Guard, Carrier, Lancer, Dreadnought }
    private enum Module { Shield, Shards, Beam, Rapid, Drive, Velocity, Repair, Primed, Salvo, Power }

    private sealed class Enemy(Kind kind, int hp, double lane, int row)
    {
        public readonly Kind Kind = kind;
        public readonly int MaxHp = hp, Row = row;
        public readonly double Lane = lane;
        public int Hp = hp;
        public double X, Y;
    }
    private sealed class Shot(double x, double y, double vx, double vy, Enemy? origin = null)
    {
        public double X = x, Y = y;
        public readonly double Vx = vx, Vy = vy;
        public readonly Enemy? Origin = origin;
    }
    private sealed class Strike(double x)
    {
        public double X = x, Warning = .95, Life = .38;
    }

    private uint _seed;
    private Phase _phase;
    private readonly List<Enemy> _enemies = [];
    private readonly List<Shot> _bolts = [], _hostile = [];
    private readonly List<Strike> _strikes = [];
    private readonly List<Module> _choices = [];
    private Enemy? _boss;
    private int _width, _wave = 1, _score, _hull = 5, _salvo = 1, _power = 1, _chain, _attack;
    private int _shield, _shards, _beam, _charges;
    private double _x, _speed = 260, _boltSpeed = 360, _interval = 1, _cooldown, _elapsed;
    private double _invincible, _chainTime, _enemyTimer, _shieldTimer, _beamTimer;
    private double Scale => Math.Clamp(_width / 235d, 2, 3.25);

    private SpaceCombatReplay(int seed, int width)
    {
        _seed = (uint)seed;
        _width = width;
        _x = width / 2d;
        StartWave();
    }

    internal static int? Score(int seed, string inputs, int frameBudget, CancellationToken ct = default)
    {
        var data = inputs.AsSpan();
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
                if (game == null) game = new(seed, width);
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
        int cols = escort ? 3 : Math.Min(6, 3 + _wave / 6 + (_wave % 2 == 0 ? 1 : 0));
        int rows = !escort && _wave % 3 == 0 ? 3 : 2;
        for (int row = 0; row < rows; row++)
        for (int col = 0; col < cols; col++)
        {
            var kind = row == 0 && _wave >= 3 ? Kind.Guard : row % 2 == 1 ? Kind.Scout : Kind.Wing;
            int hp = (kind == Kind.Guard ? 4 : kind == Kind.Wing ? 3 : 2) + (_wave - 1) / 15;
            _enemies.Add(new(kind, hp, (col + .5) / cols, row));
        }
        _phase = Phase.Playing;
        PositionEnemies();
    }

    private void SummonBoss()
    {
        var kind = _wave % 15 == 0 ? Kind.Dreadnought : _wave % 15 == 5 ? Kind.Carrier : Kind.Lancer;
        _boss = new(kind, (kind == Kind.Dreadnought ? 30 : 12) + _wave / 5 * 2, .5, 0)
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
        if (_boss != null)
        {
            if (_shield < 3) _choices.Add(Module.Shield);
            if (_shards < 3) _choices.Add(Module.Shards);
            if (_beam < 3) _choices.Add(Module.Beam);
            if (_choices.Count < 3 && _salvo < 5) _choices.Add(Module.Salvo);
            if (_choices.Count < 3) _choices.Add(Module.Power);
        }
        else
        {
            var pool = new List<Module>();
            if (_interval > .5) pool.Add(Module.Rapid);
            if (_speed < 390) pool.Add(Module.Drive);
            if (_boltSpeed < 540) pool.Add(Module.Velocity);
            if (_hull < 5) pool.Add(Module.Repair);
            if (pool.Count < 3) pool.Add(Module.Primed);
            while (_choices.Count < 3 && pool.Count > 0)
            {
                int i = (int)(Random() * pool.Count);
                _choices.Add(pool[i]); pool.RemoveAt(i);
            }
        }
        _phase = Phase.Upgrade;
    }

    private void Select(Module module)
    {
        switch (module)
        {
            case Module.Shield: _charges = ++_shield; break;
            case Module.Shards: _shards++; break;
            case Module.Beam: _beam++; _beamTimer = 0; break;
            case Module.Rapid: _interval *= .95; break;
            case Module.Drive: _speed += 13; break;
            case Module.Velocity: _boltSpeed += 18; break;
            case Module.Repair: _hull++; break;
            case Module.Salvo: _salvo++; break;
            case Module.Power: _power++; break;
        }
        _wave++;
        StartWave();
        if (module == Module.Primed) _cooldown = 0;
    }

    private void Damage()
    {
        if (_invincible > 0) return;
        _invincible = 1.05;
        if (_charges > 0)
        {
            if (_charges == _shield) _shieldTimer = 16 - _shield * 2;
            _charges--;
            return;
        }
        _chain = 0; _chainTime = 0;
        if (--_hull == 0) _phase = Phase.Over;
    }

    private double HalfWidth(Enemy e) =>
        (e == _boss ? (e.Kind == Kind.Dreadnought ? 17 : 11.5) : 6) * Scale;

    private void Hit(Enemy e, int damage)
    {
        e.Hp -= damage;
        if (e.Hp > 0) return;
        _chain = Math.Min(_chain + 1, 5);
        _chainTime = 2.6;
        _score += (e == _boss ? 50 * _wave : 10) * _chain;
        _enemies.Remove(e);
    }

    private void Split(Enemy e)
    {
        double Distance(Enemy target) => double.Hypot(target.X - e.X, target.Y - e.Y);
        var nearby = _enemies.Where(t => t != e && Distance(t) < 190).OrderBy(Distance).ToArray();
        int count = 2 * _shards;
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
            _cooldown += _interval;
            for (int i = 0; i < _salvo; i++)
            {
                double offset = i - (_salvo - 1) / 2d;
                _bolts.Add(new(_x + offset * 4, ShipY - 15, offset * 25, -_boltSpeed));
            }
        }
        if (_beam > 0 && (_beamTimer -= Dt) <= 0)
        {
            for (int i = 0; i < _enemies.Count;)
            {
                var e = _enemies[i];
                if (Math.Abs(e.X - _x) <= HalfWidth(e) + 2)
                {
                    _beamTimer = 7 - _beam;
                    Hit(e, 1 + 2 * _beam);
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
                if (e != b.Origin && Math.Abs(e.X - b.X) < HalfWidth(e) &&
                    Math.Abs(e.Y - b.Y) < (e == _boss ? 6 : 4) * Scale + 3) { hit = e; break; }
            }
            if (hit != null)
            {
                Hit(hit, b.Origin == null ? _power : 1);
                _bolts.RemoveAt(i);
                if (b.Origin == null && _shards > 0) Split(hit);
            }
            else if (b.Y < -10 || b.Y > 400 || b.X < -10 || b.X > _width + 10) _bolts.RemoveAt(i);
        }
    }

    private void Volley(Enemy e, int count, double spread, double speed)
    {
        double aim = Math.Atan2(ShipY - e.Y, _x - e.X);
        for (int i = 0; i < count; i++)
        {
            double a = Math.Clamp(aim + (i - (count - 1) / 2d) * spread, .14, Math.PI - .14);
            _hostile.Add(new(e.X, e.Y + 9, Math.Cos(a) * speed, Math.Sin(a) * speed));
        }
    }

    private void FireEnemies()
    {
        _enemyTimer -= Dt;
        if (_enemyTimer <= 0 && _enemies.Count > 0)
        {
            if (_boss != null)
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
                double speed = Math.Min(192, 117 + _wave * 3);
                if (e.Kind == Kind.Scout) _hostile.Add(new(e.X, e.Y + 9, 0, speed));
                else Volley(e, e.Kind == Kind.Guard ? 2 : 1, .2, speed);
                _enemyTimer = Math.Max(.65, 1.6 - _wave * .045) * (.85 + Random() * .3);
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
            b.X += b.Vx * Dt; b.Y += b.Vy * Dt;
            if (Math.Abs(b.X - _x) < 10 && Math.Abs(b.Y - ShipY) < 10) { _hostile.RemoveAt(i); Damage(); }
            else if (b.Y > 400 || b.X < -5 || b.X > _width + 5) _hostile.RemoveAt(i);
        }
    }

    private void Tick(int control)
    {
        _elapsed += Dt;
        _invincible = Math.Max(0, _invincible - Dt);
        _chainTime = Math.Max(0, _chainTime - Dt);
        if (_chainTime == 0) _chain = 0;
        if (_charges < _shield && (_shieldTimer -= Dt) <= 0) { _charges++; _shieldTimer = 16 - _shield * 2; }
        double travel = _speed * Dt;
        double delta = control <= 2 ? (control - 1) * travel : Math.Clamp((control - 3) / 1023d * _width - _x, -travel, travel);
        _x = Math.Clamp(_x + delta, 13, _width - 13);
        PositionEnemies();
        FirePlayer();
        FireEnemies();
        foreach (var e in _enemies) if (e.Y >= ShipY - 12) { _phase = Phase.Over; break; }
        if (_phase == Phase.Playing && _enemies.Count == 0)
        {
            if (_wave % 5 == 0 && _boss == null) SummonBoss();
            else { _score += 50 * _wave; OfferModules(); }
        }
    }
}
