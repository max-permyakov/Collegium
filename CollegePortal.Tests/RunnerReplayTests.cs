using CollegePortal.Infrastructure.Services;

namespace CollegePortal.Tests;

public class RunnerReplayTests
{
    [Fact]
    public void StandingPlayerFinishesOnlyAtFirstCollision()
    {
        const int seed = 41;
        var frames = Enumerable.Range(1, 350).First(n => RunnerReplay.Score(seed, new string('0', n)).HasValue);
        Assert.Equal(221, frames); // Browser replay of this seeded course, with no input.
        Assert.Null(RunnerReplay.Score(seed, new string('0', frames + 1)));
        Assert.Null(RunnerReplay.Score(seed, new string('0', frames - 1)));
        Assert.Null(RunnerReplay.Score(seed, "8"));
    }

    [Fact]
    public void BadgeBoxStretchesWithItsLabel()
    {
        // Long phrases from the 1C course must be wider than one short formula.
        var shortFormula = RunnerReplay.BadgeWidthFor("F = ma");
        var longPhrase = RunnerReplay.BadgeWidthFor("«Я не так диктовала»");
        var longestFormula = RunnerReplay.BadgeWidthFor("∮ B·dℓ = μI");

        Assert.Equal(72, shortFormula);
        Assert.Equal(184, longPhrase);
        Assert.True(longPhrase > longestFormula);
        Assert.True(longestFormula > shortFormula);
        Assert.True(RunnerReplay.BadgeWidthFor("A") >= 48);
        Assert.True(RunnerReplay.BadgeWidthFor(new string('x', 500)) <= 400);
    }
}
