export type GameModeId = 'physics' | '1c';

export interface GameLeaderboardEntry {
  userId: string;
  displayName: string;
  score: number;
  rank: number;
  isCurrentUser: boolean;
  achievedAt: string;
  nicknameColor?: string | null;
}

export interface GameLeaderboard {
  gameId: string;
  mode: GameModeId | 'survival';
  entries: GameLeaderboardEntry[];
  currentUserRank: number | null;
  currentUserBest: number | null;
  totalPlayers: number;
}

export interface GameScoreSubmission {
  score: number;
  personalBest: number;
  isPersonalBest: boolean;
  rank: number | null;
}

// ─── 404: Word Not Found ───────────────────────────────────────

export type Word404Length = 4 | 5 | 6;
export type Word404LengthFilter = Word404Length | 0;

export type Word404Status = 'playing' | 'solved' | 'failed' | 'empty';
export type Word404LetterMark = 'correct' | 'present' | 'absent';

export interface Word404GuessDto {
  guess: string;
  marks: Word404LetterMark[];
}

export interface Word404StateDto {
  roundId: string | null;
  length: number;
  maxAttempts: number;
  attemptsUsed: number;
  status: Word404Status;
  guesses: Word404GuessDto[];
  answer: string | null;
  hasWordsAvailable: boolean;
}

export interface Word404GuessResultDto {
  success: boolean;
  error?: string | null;
  state: Word404StateDto | null;
}

export interface Word404LeaderboardEntryDto {
  userId: string;
  displayName: string;
  solved: number;
  rank: number;
  isCurrentUser: boolean;
  lastSolvedAt: string | null;
  nicknameColor?: string | null;
}

export interface Word404LeaderboardDto {
  length: number;
  entries: Word404LeaderboardEntryDto[];
  currentUserRank: number | null;
  currentUserSolved: number;
  totalWords: number;
}

export interface Word404WordDto {
  id: string;
  word: string;
  length: number;
  isActive: boolean;
  createdAt: string;
  totalRounds: number;
  solvedRounds: number;
}

export interface CreateWord404WordDto {
  word: string;
  isActive: boolean;
}

export interface UpdateWord404WordDto {
  word?: string | null;
  isActive?: boolean | null;
}

export interface Word404AdminStatsDto {
  totalWords: number;
  activeWords: number;
  wordsPerLength: Record<number, number>;
  activePerLength: Record<number, number>;
}
