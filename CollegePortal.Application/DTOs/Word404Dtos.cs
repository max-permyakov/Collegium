using CollegePortal.Domain.Entities;

namespace CollegePortal.Application.DTOs;

// ─── Game state (player) ───────────────────────────────────────

public record Word404GuessDto(string Guess, string[] Marks);

public record Word404StateDto(
    Guid? RoundId,
    int Length,
    int MaxAttempts,
    int AttemptsUsed,
    string Status, // "playing" | "solved" | "failed" | "empty"
    Word404GuessDto[] Guesses,
    string? Answer,
    bool HasWordsAvailable
);

// ─── Guess submission ───────────────────────────────────────────

public record Word404GuessRequestDto(string Guess);

public record Word404GuessResultDto(
    bool Success,
    string? Error,
    Word404StateDto? State
);

// ─── Leaderboard ────────────────────────────────────────────────

public record Word404LeaderboardEntryDto(
    Guid UserId,
    string DisplayName,
    int Solved,
    int Rank,
    bool IsCurrentUser,
    DateTime? LastSolvedAt,
    string? NicknameColor
);

public record Word404LeaderboardDto(
    int Length, // 0 = all
    Word404LeaderboardEntryDto[] Entries,
    int? CurrentUserRank,
    int CurrentUserSolved,
    int TotalWords
);

// ─── Admin word management ──────────────────────────────────────

public record Word404WordDto(
    Guid Id,
    string Word,
    int Length,
    bool IsActive,
    DateTime CreatedAt,
    int TotalRounds,
    int SolvedRounds
);

public record CreateWord404WordDto(string Word, bool IsActive);

public record UpdateWord404WordDto(string? Word, bool? IsActive);

public record Word404AdminStatsDto(
    int TotalWords,
    int ActiveWords,
    IReadOnlyDictionary<int, int> WordsPerLength,
    IReadOnlyDictionary<int, int> ActivePerLength
);