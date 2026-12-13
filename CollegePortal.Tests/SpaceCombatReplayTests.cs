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
    [InlineData(2, "v2,w500,345:515,358:823,358:206,u0,246:168")] // Damage
    [InlineData(6, "v2,w500,345:515,358:823,358:206,u0,334:168")] // Extra projectile
    public void ReplaysProgressiveUpgradeFromTheFirstWave(int seed, string controls)
        => Assert.Equal(140, SpaceCombatReplay.Score(seed, controls, 3000));

    [Fact]
    public void ReplaysAdaptiveReinforcementsAndFirstBoss()
    {
        // Recorded with the v3 client, through defeat on wave six.
        const string flight =
            "v3,w500,48:515,84:547,156:515,24:823,72:790,108:823,36:749,36:823,24:855,36:782,12:855,72:823," +
            "108:206,84:174,48:206,36:280,60:206,24:280,12:206,40:239,u0,8:239,12:206,132:239,48:206,60:515," +
            "120:482,12:408,24:441,96:515,48:547,84:855,72:823,24:749,12:823,132:790,24:823,4:749,u0,8:749," +
            "144:855,84:823,108:790,48:482,84:515,144:547,24:515,24:206,24:280,12:206,156:174,24:206,36:280," +
            "24:206,24:239,36:313,54:239,u0,6:239,144:200,36:168,24:241,12:168,12:135,144:366,24:399,36:630," +
            "168:663,36:630,24:861,132:829,24:755,36:861,24:788,12:515,156:547,8:441,u2,4:441,144:547,24:515," +
            "36:206,108:174,36:247,12:790,60:823,108:855,60:664,60:783,60:840,60:819,60:654,36:585,24:512," +
            "60:427,36:362,24:288,12:204,36:277,u0,1265:1";
        Assert.Equal(1590, SpaceCombatReplay.Score(629, flight, 10000));
        Assert.Null(SpaceCombatReplay.Score(629, flight.Replace(",u2,", ",u3,"), 10000));
    }

    [Theory]
    [InlineData("w500,921:1", 1000)]
    [InlineData("w500,923:1", 1000)]
    [InlineData("w500,922:1", 921)]
    [InlineData("w500,u2", 1000)]
    [InlineData("w500,3:1027", 1000)]
    [InlineData("v3,w500,877:1", 876)]
    [InlineData("v3,w500,878:1", 1000)]
    [InlineData("v4,w500,877:1", 1000)]
    public void RejectsIncompleteOrImpossibleFlights(string controls, int ticks)
        => Assert.Null(SpaceCombatReplay.Score(41, controls, ticks));

    [Fact]
    public void RejectsAnUpgradeOutsideTheOfferedCards()
        => Assert.Null(SpaceCombatReplay.Score(2, "v2,w500,345:515,358:823,358:206,u3,246:168", 3000));
}
