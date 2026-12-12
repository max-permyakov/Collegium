using CollegePortal.Infrastructure.Services;

namespace CollegePortal.Tests;

public class SpaceCombatReplayTests
{
    // Recorded by the TypeScript combat engine with a fixed seed.
    [Theory]
    [InlineData("w500,922:1", 20)]
    [InlineData("w500,200:515,w450,1:1,144:515,358:819,282:210", 50)]
    public void ReconstructsBrowserScore(string controls, int expected)
        => Assert.Equal(expected, SpaceCombatReplay.Score(41, controls, 3000));

    [Theory]
    [InlineData("w500,921:1", 1000)]
    [InlineData("w500,923:1", 1000)]
    [InlineData("w500,922:1", 921)]
    [InlineData("w500,u2", 1000)]
    [InlineData("w500,3:1027", 1000)]
    public void RejectsIncompleteOrImpossibleFlights(string controls, int ticks)
        => Assert.Null(SpaceCombatReplay.Score(41, controls, ticks));
}
