using System.Text.RegularExpressions;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Infrastructure.Services;

public partial class Word404Service : IWord404Service
{
    private const int MaxAttempts = 6;

    private static readonly Regex CyrillicOnly = CyrillicRegex();

    [GeneratedRegex(@"^[А-ЯЁ]+$", RegexOptions.None)]
    private static partial Regex CyrillicRegex();

    private readonly CollegePortalDbContext _db;

    public Word404Service(CollegePortalDbContext db) { _db = db; }

    // ─── Player ─────────────────────────────────────────────────

    public async Task<Word404StateDto> StartOrResumeAsync(Guid userId, int length, CancellationToken ct = default)
    {
        // 1 — Return unfinished round if any.
        var activeRound = await _db.Word404Rounds
            .Include(r => r.Word)
            .FirstOrDefaultAsync(r => r.UserId == userId && r.Length == length && !r.IsSolved && !r.IsFailed, ct);

        if (activeRound != null)
        {
            var guesses = await _db.Word404Guesses
                .AsNoTracking()
                .Where(g => g.RoundId == activeRound.Id)
                .OrderBy(g => g.Number)
                .ToArrayAsync(ct);
            return MapState(activeRound, guesses);
        }

        // 2 — Pick the next active word the user has not solved yet.
        //     Never-played words come first; previously failed words are moved
        //     to the back of the queue (ordered by when they were last completed)
        //     so they can be tried again after the rest.
        var candidateId = await _db.Word404Words
            .Where(w => w.IsActive && w.Length == length &&
                !_db.Word404Rounds.Any(r => r.UserId == userId && r.WordId == w.Id && r.IsSolved))
            .OrderBy(w => _db.Word404Rounds.Any(r => r.UserId == userId && r.WordId == w.Id))
            .ThenBy(w => _db.Word404Rounds
                .Where(r => r.UserId == userId && r.WordId == w.Id)
                .Max(r => (DateTime?)r.CompletedAt) ?? DateTime.MinValue)
            .Select(w => w.Id)
            .FirstOrDefaultAsync(ct);

        if (candidateId == default)
            return EmptyState(length);

        // 3 — A previously failed word is retried: reset its round and guesses
        //     so the player gets a fresh set of attempts.
        var failedRound = await _db.Word404Rounds
            .FirstOrDefaultAsync(r => r.UserId == userId && r.WordId == candidateId && r.IsFailed, ct);

        if (failedRound != null)
        {
            var oldGuesses = await _db.Word404Guesses
                .Where(g => g.RoundId == failedRound.Id)
                .ToArrayAsync(ct);
            _db.Word404Guesses.RemoveRange(oldGuesses);

            failedRound.Attempts = 0;
            failedRound.IsFailed = false;
            failedRound.IsSolved = false;
            failedRound.StartedAt = DateTime.UtcNow;
            failedRound.CompletedAt = null;
            await _db.SaveChangesAsync(ct);

            var retryWord = await _db.Word404Words.AsNoTracking().FirstAsync(w => w.Id == candidateId, ct);
            return MapState(failedRound, [], retryWord);
        }

        var round = new Word404Round
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            WordId = candidateId,
            Length = length,
            StartedAt = DateTime.UtcNow,
        };
        _db.Word404Rounds.Add(round);
        await _db.SaveChangesAsync(ct);

        var word = await _db.Word404Words.AsNoTracking().FirstAsync(w => w.Id == candidateId, ct);
        return MapState(round, [], word);
    }

    public async Task<Word404GuessResultDto> SubmitGuessAsync(Guid userId, Guid roundId, string guess, CancellationToken ct = default)
    {
        // Load round with its answer word (no-tracking to avoid EF conflicts).
        var roundData = await _db.Word404Rounds
            .AsNoTracking()
            .Where(r => r.Id == roundId)
            .Select(r => new
            {
                r.Id,
                r.UserId,
                r.Length,
                r.IsSolved,
                r.IsFailed,
                r.Attempts,
                Answer = r.Word.Word,
            })
            .FirstOrDefaultAsync(ct);

        if (roundData == null)
            return new Word404GuessResultDto(false, "round_not_found", EmptyState(0));

        if (roundData.UserId != userId)
            return new Word404GuessResultDto(false, "not_your_round", EmptyState(0));

        var normalized = NormalizeWord(guess);

        if (normalized.Length != roundData.Length)
            return new Word404GuessResultDto(false, "wrong_length", EmptyState(roundData.Length));

        if (!CyrillicOnly.IsMatch(normalized))
            return new Word404GuessResultDto(false, "invalid_chars", EmptyState(roundData.Length));

        if (roundData.IsSolved || roundData.IsFailed)
        {
            var existingState = await BuildStateFromIdsAsync(roundId, roundData.Length, roundData.Attempts, roundData.IsSolved, roundData.IsFailed, ct);
            return new Word404GuessResultDto(false, "round_finished", existingState);
        }

        var answer = roundData.Answer;
        var marks = Evaluate(answer, normalized);
        var marksStr = string.Concat(marks.Select(m => m[0] == 'c' ? '2' : m[0] == 'p' ? '1' : '0'));
        var guessNumber = roundData.Attempts + 1;
        var now = DateTime.UtcNow;
        var isSolved = normalized == answer;
        var isFailed = !isSolved && guessNumber >= MaxAttempts;
        var guessId = Guid.NewGuid();

        // Insert the guess and update the round using a single SQL command
        // to avoid EF Core change-tracking conflict with navigation properties.
        await _db.Database.ExecuteSqlInterpolatedAsync($@"
            INSERT INTO public.""Word404Guesses"" (""Id"", ""RoundId"", ""Number"", ""Guess"", ""Marks"", ""CreatedAt"")
            VALUES ({guessId}, {roundId}, {guessNumber}, {normalized}, {marksStr}, {now});

            UPDATE public.""Word404Rounds""
            SET ""Attempts"" = {guessNumber},
                ""IsSolved"" = {isSolved},
                ""IsFailed"" = {isFailed},
                ""CompletedAt"" = {(isSolved || isFailed ? now : (DateTime?)null)}
            WHERE ""Id"" = {roundId};
        ", ct);

        // Update GameScore for achievement if solved (best-effort).
        if (isSolved)
        {
            try
            {
                var solvedCount = await _db.Word404Rounds
                    .CountAsync(r => r.UserId == userId && r.IsSolved && r.Length == roundData.Length, ct);

                var existingScore = await _db.GameScores
                    .FirstOrDefaultAsync(s => s.GameId == "word404" && s.Mode == $"len{roundData.Length}" && s.UserId == userId, ct);

                if (existingScore == null)
                {
                    _db.GameScores.Add(new GameScore
                    {
                        Id = Guid.NewGuid(),
                        UserId = userId,
                        GameId = "word404",
                        Mode = $"len{roundData.Length}",
                        Score = solvedCount,
                        BestAt = DateTime.UtcNow,
                    });
                }
                else if (solvedCount > existingScore.Score)
                {
                    existingScore.Score = solvedCount;
                    existingScore.BestAt = DateTime.UtcNow;
                }

                await _db.SaveChangesAsync(ct);
            }
            catch
            {
                // GameScore is non-critical; ignore failures.
            }
        }

        var state = await BuildStateFromIdsAsync(roundId, roundData.Length, guessNumber, isSolved, isFailed, ct);
        return new Word404GuessResultDto(true, null, state);
    }

    public async Task<Word404LeaderboardDto> GetLeaderboardAsync(Guid userId, int length = 0, CancellationToken ct = default)
    {
        var query = _db.Word404Rounds.AsNoTracking().Where(r => r.IsSolved);
        if (length > 0)
            query = query.Where(r => r.Length == length);

        var grouped = await query
            .GroupBy(r => r.UserId)
            .Select(g => new
            {
                UserId = g.Key,
                Solved = g.Count(),
                LastSolvedAt = g.Max(r => r.CompletedAt),
            })
            .ToListAsync(ct);

        var ordered = grouped
            .OrderByDescending(x => x.Solved)
            .ThenBy(x => x.LastSolvedAt ?? DateTime.MaxValue)
            .ToList();

        var top = ordered.Take(20).ToList();
        var topIds = top.Select(x => x.UserId).ToHashSet();

        var users = await _db.Users.AsNoTracking()
            .Where(u => topIds.Contains(u.Id))
            .Select(u => new { u.Id, u.DisplayName, u.NicknameColor })
            .ToListAsync(ct);

        var userMap = users.ToDictionary(u => u.Id);

        var currentUser = ordered.FirstOrDefault(x => x.UserId == userId);
        var currentRank = currentUser != null
            ? ordered.Count(x => x.Solved > currentUser.Solved) + 1
            : (int?)null;

        var entries = top.Select((x, i) =>
        {
            var u = userMap.GetValueOrDefault(x.UserId);
            return new Word404LeaderboardEntryDto(
                x.UserId,
                u?.DisplayName ?? "Студент",
                x.Solved,
                i + 1,
                x.UserId == userId,
                x.LastSolvedAt,
                u?.NicknameColor);
        }).ToArray();

        var totalWords = await _db.Word404Words.AsNoTracking()
            .Where(w => length > 0 ? w.Length == length : true)
            .CountAsync(ct);

        return new Word404LeaderboardDto(
            length,
            entries,
            currentRank,
            currentUser?.Solved ?? 0,
            totalWords);
    }

    // ─── Admin ──────────────────────────────────────────────────

    public async Task<Word404WordDto[]> ListWordsAsync(int? length = null, CancellationToken ct = default)
    {
        var query = _db.Word404Words.AsQueryable();
        if (length.HasValue)
            query = query.Where(w => w.Length == length.Value);

        return await query
            .OrderBy(w => w.Length)
            .ThenBy(w => w.Word)
            .Select(w => new Word404WordDto(
                w.Id,
                w.Word,
                w.Length,
                w.IsActive,
                w.CreatedAt,
                _db.Word404Rounds.Count(r => r.WordId == w.Id),
                _db.Word404Rounds.Count(r => r.WordId == w.Id && r.IsSolved)))
            .ToArrayAsync(ct);
    }

    public async Task<Word404WordDto?> CreateWordAsync(Guid adminUserId, CreateWord404WordDto dto, CancellationToken ct = default)
    {
        var normalized = NormalizeWord(dto.Word);
        if (normalized.Length < 4 || normalized.Length > 6)
            throw new ArgumentException("Слово должно быть длиной 4, 5 или 6 букв");

        if (!CyrillicOnly.IsMatch(normalized))
            throw new ArgumentException("Слово должно содержать только русские буквы");

        var exists = await _db.Word404Words.AnyAsync(w => w.Word == normalized, ct);
        if (exists)
            throw new ArgumentException("Такое слово уже есть");

        var entity = new Word404Word
        {
            Id = Guid.NewGuid(),
            Word = normalized,
            Length = normalized.Length,
            IsActive = dto.IsActive,
            CreatedByUserId = adminUserId,
            CreatedAt = DateTime.UtcNow,
        };
        _db.Word404Words.Add(entity);
        await _db.SaveChangesAsync(ct);

        return new Word404WordDto(entity.Id, entity.Word, entity.Length, entity.IsActive, entity.CreatedAt, 0, 0);
    }

    public async Task<Word404WordDto?> UpdateWordAsync(Guid id, UpdateWord404WordDto dto, CancellationToken ct = default)
    {
        var entity = await _db.Word404Words.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (entity == null) return null;

        if (dto.Word != null)
        {
            var normalized = NormalizeWord(dto.Word);
            if (normalized.Length < 4 || normalized.Length > 6)
                throw new ArgumentException("Слово должно быть длиной 4, 5 или 6 букв");
            if (!CyrillicOnly.IsMatch(normalized))
                throw new ArgumentException("Слово должно содержать только русские буквы");

            var hasRounds = await _db.Word404Rounds.AnyAsync(r => r.WordId == id, ct);
            if (hasRounds && normalized != entity.Word)
                throw new ArgumentException("Нельзя изменить слово, по которому уже играли");

            var duplicate = await _db.Word404Words.AnyAsync(w => w.Word == normalized && w.Id != id, ct);
            if (duplicate)
                throw new ArgumentException("Такое слово уже есть");

            entity.Word = normalized;
            entity.Length = normalized.Length;
        }

        if (dto.IsActive.HasValue)
            entity.IsActive = dto.IsActive.Value;

        await _db.SaveChangesAsync(ct);

        return await _db.Word404Words
            .Where(w => w.Id == id)
            .Select(w => new Word404WordDto(
                w.Id, w.Word, w.Length, w.IsActive, w.CreatedAt,
                _db.Word404Rounds.Count(r => r.WordId == w.Id),
                _db.Word404Rounds.Count(r => r.WordId == w.Id && r.IsSolved)))
            .FirstOrDefaultAsync(ct);
    }

    public async Task<bool> DeleteWordAsync(Guid id, CancellationToken ct = default)
    {
        var entity = await _db.Word404Words.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (entity == null) return false;

        var hasRounds = await _db.Word404Rounds.AnyAsync(r => r.WordId == id, ct);
        if (hasRounds)
        {
            entity.IsActive = false;
            await _db.SaveChangesAsync(ct);
            return true;
        }

        _db.Word404Words.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<Word404AdminStatsDto> GetStatsAsync(CancellationToken ct = default)
    {
        var all = await _db.Word404Words.ToListAsync(ct);
        return new Word404AdminStatsDto(
            all.Count,
            all.Count(w => w.IsActive),
            all.GroupBy(w => w.Length).ToDictionary(g => g.Key, g => g.Count()),
            all.Where(w => w.IsActive).GroupBy(w => w.Length).ToDictionary(g => g.Key, g => g.Count()));
    }

    // ─── Helpers ────────────────────────────────────────────────

    private async Task<Word404StateDto> GetRoundStateAsync(Word404Round round, CancellationToken ct)
    {
        var guesses = await _db.Word404Guesses
            .AsNoTracking()
            .Where(g => g.RoundId == round.Id)
            .OrderBy(g => g.Number)
            .ToArrayAsync(ct);

        var word = await _db.Word404Words
            .AsNoTracking()
            .FirstAsync(w => w.Id == round.WordId, ct);

        return MapState(round, guesses, word);
    }

    private async Task<Word404StateDto> BuildStateFromIdsAsync(Guid roundId, int length, int attempts, bool isSolved, bool isFailed, CancellationToken ct)
    {
        var guesses = await _db.Word404Guesses
            .AsNoTracking()
            .Where(g => g.RoundId == roundId)
            .OrderBy(g => g.Number)
            .ToArrayAsync(ct);

        var word = await _db.Word404Rounds
            .AsNoTracking()
            .Where(r => r.Id == roundId)
            .Select(r => r.Word.Word)
            .FirstAsync(ct);

        var status = isSolved ? "solved" : isFailed ? "failed" : "playing";
        var isFinished = isSolved || isFailed;

        var guessDtos = guesses
            .Select(g => new Word404GuessDto(g.Guess, MarksArray(g.Marks, length)))
            .ToArray();

        return new Word404StateDto(
            roundId,
            length,
            MaxAttempts,
            attempts,
            status,
            guessDtos,
            isSolved ? word : null,  // show answer only on success
            true);
    }

    private static Word404StateDto EmptyState(int length) =>
        new(null, length, MaxAttempts, 0, "empty", [], null, false);

    private static Word404StateDto MapState(Word404Round round, Word404Guess[] guesses, Word404Word? word = null)
    {
        var guessDtos = guesses
            .Select(g => new Word404GuessDto(g.Guess, MarksArray(g.Marks, round.Length)))
            .ToArray();

        var status = round.IsSolved ? "solved" : round.IsFailed ? "failed" : "playing";

        return new Word404StateDto(
            round.Id,
            round.Length,
            MaxAttempts,
            round.Attempts,
            status,
            guessDtos,
            round.IsSolved ? (word?.Word ?? round.Word?.Word) : null,
            true);
    }

    private static string[] MarksArray(string marks, int length)
    {
        var result = new string[length];
        for (var i = 0; i < length && i < marks.Length; i++)
        {
            result[i] = marks[i] == '2' ? "correct" : marks[i] == '1' ? "present" : "absent";
        }
        return result;
    }

    public static string NormalizeWord(string word) =>
        word.Trim().ToUpperInvariant().Replace('Ё', 'Е');

    public static string[] Evaluate(string answer, string guess)
    {
        var len = answer.Length;
        var result = new string[len];
        var counts = new Dictionary<char, int>();

        for (var i = 0; i < len; i++) result[i] = "absent";

        for (var i = 0; i < len; i++)
            if (answer[i] == guess[i])
                result[i] = "correct";
            else
                counts[answer[i]] = counts.GetValueOrDefault(answer[i]) + 1;

        for (var i = 0; i < len; i++)
        {
            if (result[i] == "correct") continue;
            if (counts.TryGetValue(guess[i], out var c) && c > 0)
            {
                result[i] = "present";
                counts[guess[i]] = c - 1;
            }
        }

        return result;
    }
}