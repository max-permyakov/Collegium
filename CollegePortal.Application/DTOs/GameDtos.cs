namespace CollegePortal.Application.DTOs;

public record RunnerStartDto(int Seed, string Ticket);
public record GameScoreSubmissionRequestDto(string Mode, string Ticket, string Inputs);

public record GameScoreSubmissionDto(
    int Score,
    int PersonalBest,
    bool IsPersonalBest,
    int? Rank
);

public record GameLeaderboardEntryDto(
    Guid UserId,
    string DisplayName,
    int Score,
    int Rank,
    bool IsCurrentUser,
    DateTime AchievedAt,
    string? NicknameColor = null
);

public record GameLeaderboardDto(
    string GameId,
    string Mode,
    GameLeaderboardEntryDto[] Entries,
    int? CurrentUserRank,
    int? CurrentUserBest,
    int TotalPlayers = 0
);
