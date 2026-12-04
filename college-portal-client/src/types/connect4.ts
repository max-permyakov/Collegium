// ─── 4 в ряд (Connect Four) ────────────────────────────────────

export type Connect4Mode = 'bot' | 'random' | 'friend' | 'link';

export type Connect4Status = 'waiting' | 'active' | 'finished' | 'cancelled';

/** Seat number used by the server: 1 — player one, 2 — player two. */
export type Connect4Seat = 1 | 2;

export interface Connect4PlayerDto {
  userId: string | null;
  displayName: string;
  hasAvatar: boolean;
  isBot: boolean;
  nicknameColor?: string | null;
}

export interface Connect4MoveDto {
  number: number;
  player: Connect4Seat;
  /** Column 0-6, left to right. */
  column: number;
  /** Landing row 0-5, bottom to top. */
  row: number;
}

export interface Connect4GameStateDto {
  id: string;
  mode: Connect4Mode;
  status: Connect4Status;
  /** 42 characters: '0' empty, '1' seat one, '2' seat two. Row 0 is the bottom. */
  board: string;
  currentTurn: number;
  /** Winning seat (1/2) or 0. */
  winner: number;
  isDraw: boolean;
  /** The caller's seat; 0 while an invited friend has not joined yet. */
  mySeat: number;
  player1: Connect4PlayerDto;
  player2: Connect4PlayerDto | null;
  moves: Connect4MoveDto[];
  /** Cell indexes (row * 7 + column) of the winning line. */
  winningCells: number[];
  inviteCode: string | null;
  /** New match started from this one, if the opponent pressed "play again". */
  rematchGameId: string | null;
  canPlayAgain: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Connect4LobbyDto {
  onlineCount: number;
  searchingCount: number;
  activeGamesCount: number;
  searching: boolean;
  queueGameId: string | null;
  queueSince: string | null;
  activeGameId: string | null;
}

export interface Connect4QueueStateDto {
  searching: boolean;
  gameId: string | null;
  since: string | null;
}
