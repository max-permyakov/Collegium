using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace CollegePortal.Tests;

public class Word404RoundSelectionTests : IAsyncLifetime
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly CollegePortalDbContext _db = new(new DbContextOptionsBuilder<CollegePortalDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Guid _user = Guid.NewGuid();

    public async Task InitializeAsync()
    {
        _db.Users.Add(new ApplicationUser { Id = _user, DisplayName = "Игрок" });
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();
    }

    public Task DisposeAsync() => _db.DisposeAsync().AsTask();

    private Word404Word AddWord(string word)
    {
        var entity = new Word404Word
        {
            Id = Guid.NewGuid(),
            Word = word,
            Length = word.Length,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
        };
        _db.Word404Words.Add(entity);
        return entity;
    }

    private Word404Round AddFinishedRound(Word404Word word, bool solved, DateTime completedAt)
    {
        var round = new Word404Round
        {
            Id = Guid.NewGuid(),
            UserId = _user,
            WordId = word.Id,
            Length = word.Length,
            Attempts = 6,
            IsSolved = solved,
            IsFailed = !solved,
            StartedAt = completedAt.AddMinutes(-5),
            CompletedAt = completedAt,
        };
        _db.Word404Rounds.Add(round);
        _db.Word404Guesses.Add(new Word404Guess
        {
            Id = Guid.NewGuid(),
            RoundId = round.Id,
            Number = 6,
            Guess = word.Word,
            Marks = new string('0', word.Length),
            CreatedAt = completedAt,
        });
        return round;
    }

    [Fact]
    public async Task FailedWordsAreSkippedWhileUnplayedWordsRemain()
    {
        var failed = AddWord("КОТЫ");
        var fresh = AddWord("СТОЛ");
        AddFinishedRound(failed, solved: false, DateTime.UtcNow.AddMinutes(-10));
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();

        var service = new Word404Service(_db);
        var state = await service.StartOrResumeAsync(_user, 4, Ct);

        Assert.NotNull(state.RoundId);
        var roundWordId = await _db.Word404Rounds
            .Where(r => r.Id == state.RoundId)
            .Select(r => r.WordId)
            .FirstAsync(Ct);
        Assert.Equal(fresh.Id, roundWordId);
    }

    [Fact]
    public async Task FailedWordIsRetriedWithFreshAttemptsAfterOthersAreDone()
    {
        var failed = AddWord("КОТЫ");
        AddFinishedRound(failed, solved: false, DateTime.UtcNow.AddMinutes(-10));
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();

        var service = new Word404Service(_db);
        var state = await service.StartOrResumeAsync(_user, 4, Ct);

        Assert.NotNull(state.RoundId);
        Assert.Equal("playing", state.Status);
        Assert.Equal(0, state.AttemptsUsed);
        Assert.Empty(state.Guesses);

        var round = await _db.Word404Rounds.FirstAsync(r => r.Id == state.RoundId, Ct);
        Assert.Equal(failed.Id, round.WordId);
        Assert.False(round.IsFailed);
        Assert.False(round.IsSolved);
        Assert.Equal(0, round.Attempts);
        Assert.Null(round.CompletedAt);
        Assert.Empty(await _db.Word404Guesses.Where(g => g.RoundId == round.Id).ToArrayAsync(Ct));
    }

    [Fact]
    public async Task SolvedWordsAreNeverOfferedAgain()
    {
        var solved = AddWord("КОТЫ");
        AddFinishedRound(solved, solved: true, DateTime.UtcNow.AddMinutes(-10));
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();

        var service = new Word404Service(_db);
        var state = await service.StartOrResumeAsync(_user, 4, Ct);

        Assert.Null(state.RoundId);
        Assert.Equal("empty", state.Status);
    }
}
