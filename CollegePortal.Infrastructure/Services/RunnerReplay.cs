namespace CollegePortal.Infrastructure.Services;

// One character per 60 Hz simulation tick. Bits encode jump, crouch and fast descent.
//
// The course must match EscapeGamePage.tsx exactly: both sides draw the same
// spec and the same box from the same random sequence, otherwise an honest run
// would be rejected. Keep the spec lists and obstacleBox() there in sync.
public static class RunnerReplay
{
    private const int GlyphHeight = 34;
    private const int BadgeHeight = 40;
    private const int WaveWidth = 96;
    private const int WaveHeight = 16;
    private const int ImageFallbackHeight = 56;
    private const int WordWidthMin = 48;
    private const int WordWidthPad = 24;
    private const int WordCharWidth = 8;

    private sealed record Spec(string Style, string? Text = null, int? ImageWidth = null, int? ImageHeight = null);

    // Same order as gameModes.ts: badges first, then image-backed items.
    private static readonly Spec[] PhysicsGround =
    {
        new("badge", "E = mc²"), new("badge", "F = ma"), new("badge", "λν = c"),
        new("badge", "s = ½at²"), new("badge", "pV = νRT"), new("badge", "∮ B·dℓ = μI"),
        new("glyph", null, 64, 64), new("glyph", null, 64, 64),
        new("glyph", null, 64, 64), new("glyph", null, 64, 64),
    };

    private static readonly Spec[] PhysicsFlying =
    {
        new("wave"), new("wave"), new("wave"), new("wave"), new("wave"),
    };

    private static readonly Spec[] OneCGround =
    {
        new("badge", "1С", 56, 56),
        new("badge", "Форма №1", 80, 56), new("badge", "Отчёт", 80, 56),
        new("badge", "Презентация", 80, 56), new("badge", "Рапортичка", 80, 56),
        new("badge", "Отбор", 80, 56),
        new("glyph", null, 56, 56), new("glyph", null, 56, 56),
    };

    private static readonly Spec[] OneCFlying =
    {
        new("badge", "«Не сочиняй!»"), new("badge", "«Я не так диктовала»"),
        new("glyph", "2"), new("badge", "«Эльфы вперёд»"),
    };

    public static int? Score(int seed, string inputs, string mode = "physics")
    {
        uint state = (uint)seed;
        double Random() { state = unchecked(state * 1664525u + 1013904223u); return state / 4294967296d; }
        double distance = 0, gap = 416, travelled = 0, altitude = 0, velocity = 0;
        var obstacles = new List<(double X, int W, int H, bool Flying)>();
        var (ground, flying) = Specs(mode);
        for (int tick = 0; tick < inputs.Length; tick++)
        {
            int keys = inputs[tick] - '0';
            if (keys is < 0 or > 7) return null;
            if ((keys & 1) != 0 && altitude == 0) velocity = -12.4;
            if ((keys & 4) != 0 && (altitude > 0 || velocity < 0)) velocity = Math.Max(7, velocity);
            if (altitude > 0 || velocity != 0)
            {
                velocity += 0.5;
                altitude = Math.Max(0, altitude - velocity);
                if (altitude == 0) velocity = 0;
            }
            bool crouching = altitude == 0 && (keys & 2) != 0;
            double speed = Math.Min(100.5, 5.2 + distance * 0.0001);
            distance += speed;
            travelled += speed;
            if (travelled >= gap)
            {
                bool isFlying = Random() < 0.3;
                var specs = isFlying ? flying : ground;
                var spec = specs[(int)(Random() * specs.Length)];
                var (w, h) = Box(spec, isFlying);
                obstacles.Add((930, w, h, isFlying));
                gap = 260 + speed * 30 + Random() * 220;
                travelled = 0;
            }
            for (int i = obstacles.Count - 1; i >= 0; i--)
            {
                var (x, w, h, isFlying) = obstacles[i];
                x -= speed;
                obstacles[i] = (x, w, h, isFlying);
                if (x < -100) { obstacles.RemoveAt(i); continue; }
                double bottom = isFlying ? 210 : 250;
                if (157 < x + w - 7 && 150 + (crouching ? 56 : 46) - 7 > x + 7 &&
                    250 - altitude - (crouching ? 34 : 66) + 7 < bottom - 7 &&
                    250 - altitude - 7 > bottom - h + 7)
                    return tick == inputs.Length - 1 ? (int)(distance / 8) : null;
            }
        }
        return inputs.Length == 18000 ? (int)(distance / 8) : null;
    }

    private static (int W, int H) Box(Spec spec, bool useFlying)
    {
        if (spec.ImageWidth.HasValue || spec.ImageHeight.HasValue)
        {
            int h = spec.ImageHeight ?? (useFlying ? 40 : ImageFallbackHeight);
            int w = spec.ImageWidth ?? (h * 14) / 10;
            return (w, h);
        }
        if (spec.Style == "glyph")
        {
            int h = GlyphHeight;
            return (spec.Text is { Length: > 2 } ? (h * 14) / 10 : h, h);
        }
        if (spec.Style == "wave") return (WaveWidth, WaveHeight);
        return (BadgeWidthFor(spec.Text ?? string.Empty), BadgeHeight);
    }

    // Test hook: badge width must keep following the label. The browser draws
    // the same box and the two geometries have to agree.
    internal static int BadgeWidthFor(string text) => Math.Min(400, Math.Max(WordWidthMin, text.Length * WordCharWidth + WordWidthPad));

    private static (Spec[] Ground, Spec[] Flying) Specs(string mode) =>
        string.Equals(mode, "1c", StringComparison.OrdinalIgnoreCase)
            ? (OneCGround, OneCFlying)
            : (PhysicsGround, PhysicsFlying);
}
