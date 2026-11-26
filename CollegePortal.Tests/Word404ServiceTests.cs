using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Xunit;

namespace CollegePortal.Tests;

public class Word404ServiceTests
{
    // ─── Word normalization ────────────────────────────────────

    [Theory]
    [InlineData("кот", "КОТ")]
    [InlineData("ёлка", "ЕЛКА")]
    [InlineData("  машина  ", "МАШИНА")]
    [InlineData("Ёж", "ЕЖ")]
    [InlineData("ПРИВЕТ", "ПРИВЕТ")]
    [InlineData("", "")]
    [InlineData("   ", "")]
    public void NormalizeWord_Works(string input, string expected)
    {
        Word404Service.NormalizeWord(input).Should().Be(expected);
    }

    // ─── Evaluation ────────────────────────────────────────────

    [Fact]
    public void Evaluate_AllCorrect()
    {
        var result = Word404Service.Evaluate("МАМА", "МАМА");
        result.Should().AllBe("correct");
    }

    [Fact]
    public void Evaluate_AllAbsent()
    {
        var result = Word404Service.Evaluate("КНИГА", "СТОЛБ");
        result.Should().AllBe("absent");
    }

    [Fact]
    public void Evaluate_Mixed()
    {
        var result = Word404Service.Evaluate("КОТЫ", "КРУТ");
        result.Should().BeEquivalentTo(
            new[] { "correct", "absent", "absent", "present" },
            opts => opts.WithStrictOrdering());
    }

    [Fact]
    public void Evaluate_DuplicateLetters_OnlyCountMatched()
    {
        var result = Word404Service.Evaluate("АЛЛО", "ЛАПА");
        result.Should().BeEquivalentTo(
            new[] { "present", "present", "absent", "absent" },
            opts => opts.WithStrictOrdering());
    }

    [Fact]
    public void Evaluate_ExactMatchFirst()
    {
        var result = Word404Service.Evaluate("МАТЬ", "МАМА");
        result[0].Should().Be("correct");
        result[1].Should().Be("correct");
        result[2].Should().Be("absent");
        result[3].Should().Be("absent");
    }
}