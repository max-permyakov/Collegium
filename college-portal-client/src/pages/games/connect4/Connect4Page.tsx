import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { connect4Api, chatsApi, avatarUrl } from '../../../services/api';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Avatar } from '../../../components/ui/Avatar';
import { Nickname } from '../../../components/profile/Nickname';
import { notifyFailure, notifySuccess } from '../../../utils/notify';
import { shortName } from '../../../utils/names';
import type {
  ChatListItemDto,
  Connect4GameStateDto,
  Connect4LobbyDto,
  Connect4MoveDto,
  Connect4PlayerDto,
} from '../../../types';

const COLS = 7;
const ROWS = 6;

const cellIndex = (row: number, column: number) => row * COLS + column;

const modeLabel: Record<Connect4GameStateDto['mode'], string> = {
  bot: 'Против бота',
  random: 'Случайный соперник',
  friend: 'Вызов друга',
  link: 'Игра по ссылке',
};

// ─── Small building blocks ─────────────────────────────────────

function OnlineBadge({ count }: { count: number }) {
  return (
    <div className="c4-online" title="Студенты, активные за последние 5 минут">
      <span className="c4-online__dot" aria-hidden="true" />
      <span>
        <span className="c4-online__count">{count}</span> в кепке
      </span>
    </div>
  );
}

function PlayerPanel({
  player,
  seat,
  active,
  isMe,
}: {
  player: Connect4PlayerDto | null;
  seat: 1 | 2;
  active: boolean;
  isMe: boolean;
}) {
  const name = player ? shortName(player.displayName) : 'Ожидаем соперника';

  return (
    <div className={`c4-player ${active ? 'c4-player--active' : ''}`}>
      {player ? (
        <Avatar
          size="md"
          name={player.displayName}
          src={player.hasAvatar && player.userId ? avatarUrl.user(player.userId) : undefined}
          alt={player.displayName}
        />
      ) : (
        <div className="c4-player__empty" aria-hidden="true">?</div>
      )}
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <span className={`c4-seat c4-seat--${seat}`} aria-hidden="true" />
          {player ? (
            player.isBot ? (
              <span className="truncate">Бот Кепка</span>
            ) : (
              <Nickname color={player.nicknameColor} className="truncate">
                {name}
              </Nickname>
            )
          ) : (
            <span className="truncate text-dark-textMuted">{name}</span>
          )}
          {isMe && <span className="c4-you">вы</span>}
        </div>
        <div className="text-xs text-dark-textMuted">
          {active ? 'Ходит сейчас' : seat === 1 ? 'Золотые КепкаCoins' : 'Красные КепкаCoins'}
        </div>
      </div>
    </div>
  );
}

function Coin({
  player,
  row,
  order,
  winning,
}: {
  player: 1 | 2;
  row: number;
  order: number;
  winning: boolean;
}) {
  return (
    <span
      className={[
        'c4-coin',
        player === 2 ? 'c4-coin--p2' : '',
        order >= 0 ? 'c4-coin--falling' : '',
        winning ? 'c4-coin--win' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--drop-distance': `${(ROWS - row) * 100}%`,
          '--move-order': Math.max(0, order),
        } as CSSProperties
      }
    >
      <span className="c4-coin__rim" aria-hidden="true" />
      <span className="c4-coin__k" aria-hidden="true">К</span>
    </span>
  );
}

function Board({
  game,
  falling,
  disabled,
  onDrop,
}: {
  game: Connect4GameStateDto;
  falling: number[];
  disabled: boolean;
  onDrop: (column: number) => void;
}) {
  const moveByCell = useMemo(() => {
    const map = new Map<number, Connect4MoveDto>();
    for (const move of game.moves) map.set(cellIndex(move.row, move.column), move);
    return map;
  }, [game.moves]);

  const fallingOrder = useMemo(() => {
    const map = new Map<number, number>();
    falling.forEach((number, index) => map.set(number, index));
    return map;
  }, [falling]);

  const winning = useMemo(() => new Set(game.winningCells), [game.winningCells]);

  const cells = useMemo(() => {
    const list: Array<{ row: number; column: number }> = [];
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      for (let column = 0; column < COLS; column += 1) {
        list.push({ row, column });
      }
    }
    return list;
  }, []);

  return (
    <div className={`c4-board ${disabled ? 'c4-board--locked' : ''}`}>
      {cells.map(({ row, column }) => {
        const index = cellIndex(row, column);
        const value = game.board[index];
        const player = value === '1' ? 1 : value === '2' ? 2 : 0;
        const move = moveByCell.get(index);
        const order = move ? (fallingOrder.get(move.number) ?? -1) : -1;
        const isWinning = winning.has(index);
        const filled = player !== 0;

        return (
          <button
            key={index}
            type="button"
            className={`c4-cell ${isWinning ? 'c4-cell--win' : ''}`}
            onClick={() => onDrop(column)}
            disabled={disabled}
            aria-label={`Столбец ${column + 1}, ряд ${ROWS - row}${filled ? ', занято' : ', свободно'}`}
          >
            {filled && move && (
              <Coin
                player={player as 1 | 2}
                row={row}
                order={order}
                winning={isWinning}
              />
            )}
            {!filled && <span className="c4-hole" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

// ─── Friend picker ─────────────────────────────────────────────

function FriendPicker({
  open,
  loading,
  friends,
  onClose,
  onPick,
}: {
  open: boolean;
  loading: boolean;
  friends: ChatListItemDto[];
  onClose: () => void;
  onPick: (friendId: string) => void;
}) {
  if (!open) return null;

  return (
    <div
      className="c4-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Выбрать друга для игры"
      onClick={onClose}
    >
      <div className="c4-modal__panel" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Вызвать друга</h2>
            <p className="mt-1 text-sm text-dark-textMuted">
              Друг получит уведомление со ссылкой на игру.
            </p>
          </div>
          <button type="button" className="c4-modal__close" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>

        <div className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
          {loading && (
            <p className="py-8 text-center text-sm text-dark-textMuted">Загружаем чаты…</p>
          )}

          {!loading && friends.length === 0 && (
            <div className="rounded-xl border border-dark-border bg-dark-bg/60 px-4 py-8 text-center text-sm text-dark-textMuted">
              В чатах пока нет собеседников. Напишите кому-нибудь в чате — тогда здесь появится
              друг, которого можно вызвать.
            </div>
          )}

          {!loading &&
            friends.map((chat) => (
              <button
                key={chat.id}
                type="button"
                className="c4-friend"
                onClick={() => onPick(chat.otherUser.id)}
              >
                <Avatar
                  size="md"
                  name={chat.otherUser.displayName}
                  src={
                    chat.otherUser.hasAvatar
                      ? avatarUrl.user(chat.otherUser.id)
                      : undefined
                  }
                  alt={chat.otherUser.displayName}
                />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-semibold">
                    <Nickname color={chat.otherUser.nicknameColor}>
                      {shortName(chat.otherUser.displayName)}
                    </Nickname>
                  </span>
                  <span className="block truncate text-xs text-dark-textMuted">
                    {chat.lastMessage?.text || 'Чат открыт'}
                  </span>
                </span>
                <span className="c4-friend__play" aria-hidden="true">
                  ▶
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────

export default function Connect4Page() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteCode = searchParams.get('invite');

  const [lobby, setLobby] = useState<Connect4LobbyDto | null>(null);
  const [game, setGame] = useState<Connect4GameStateDto | null>(null);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [falling, setFalling] = useState<number[]>([]);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friends, setFriends] = useState<ChatListItemDto[]>([]);

  const gameRef = useRef<Connect4GameStateDto | null>(null);
  const seenRef = useRef<{ gameId: string | null; maxNumber: number }>({
    gameId: null,
    maxNumber: 0,
  });
  const fallingTimer = useRef<number | null>(null);
  /** Guards against double clicks before React commits the loading state. */
  const busyRef = useRef(false);

  const applyGame = useCallback((next: Connect4GameStateDto) => {
    const previous = seenRef.current;

    if (previous.gameId === next.id && next.moves.length > previous.maxNumber) {
      const incoming = next.moves
        .filter((move) => move.number > previous.maxNumber)
        .map((move) => move.number);
      setFalling(incoming);

      if (fallingTimer.current) window.clearTimeout(fallingTimer.current);
      fallingTimer.current = window.setTimeout(() => setFalling([]), 1700);
    } else if (previous.gameId !== next.id) {
      setFalling([]);
    }

    seenRef.current = { gameId: next.id, maxNumber: next.moves.length };
    gameRef.current = next;
    setGame(next);
  }, []);

  useEffect(
    () => () => {
      if (fallingTimer.current) window.clearTimeout(fallingTimer.current);
    },
    [],
  );

  const loadGame = useCallback(
    async (gameId: string, silent = false) => {
      if (!silent) setLoading(true);
      try {
        const response = await connect4Api.get(gameId);
        if (response.data) {
          applyGame(response.data);
          setError('');
        }
      } catch (caught) {
        if (!silent) {
          setError('Не удалось открыть игру');
          notifyFailure(caught, 'Не удалось открыть игру');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [applyGame],
  );

  // Invite links and notifications land here: open the game, then clean the URL.
  useEffect(() => {
    if (!inviteCode) return;

    let cancelled = false;
    setLoading(true);
    setError('');

    (async () => {
      try {
        const response = await connect4Api.join(inviteCode);
        if (!cancelled && response.data) {
          applyGame(response.data);
          notifySuccess('Вы присоединились к игре');
        }
      } catch (caught) {
        if (!cancelled) notifyFailure(caught, 'Не удалось принять приглашение');
      } finally {
        if (!cancelled) {
          setLoading(false);
          navigate('/games/connect4', { replace: true });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [inviteCode, applyGame, navigate]);

  // Lobby, online counter and heartbeat keep the "в кепке" number alive.
  useEffect(() => {
    let cancelled = false;

    const refreshLobby = async () => {
      try {
        const response = await connect4Api.lobby();
        if (cancelled || !response.data) return;
        setLobby(response.data);
        if (!gameRef.current && response.data.searching) {
          // Restore the search after a page reload: the queue entry is still
          // on the server, so the polling effect starts again.
          setSearching(true);
        }
        if (!gameRef.current && response.data.queueGameId) {
          setSearching(false);
          void loadGame(response.data.queueGameId);
        }
      } catch {
        // The lobby is best-effort; the board keeps working without it.
      }
    };

    void refreshLobby();
    const timer = window.setInterval(refreshLobby, 8000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadGame]);

  useEffect(() => {
    const ping = () => {
      void connect4Api.heartbeat().catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 20000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll the board while a match is open. Finished games are polled too so the
  // opponent's rematch appears without a manual refresh.
  useEffect(() => {
    const gameId = game?.id;
    if (!gameId) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const response = await connect4Api.get(gameId);
        if (!cancelled && response.data) applyGame(response.data);
      } catch {
        // Transient failures are ignored; the next poll recovers.
      }
    };

    const timer = window.setInterval(poll, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [game?.id, applyGame]);

  // Random queue polling.
  useEffect(() => {
    if (!searching) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const response = await connect4Api.queue();
        if (cancelled || !response.data) return;

        if (response.data.gameId) {
          setSearching(false);
          await loadGame(response.data.gameId);
        } else if (!response.data.searching) {
          setSearching(false);
        }
      } catch {
        // Keep searching; the queue endpoint is polled again.
      }
    };

    const timer = window.setInterval(poll, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [searching, loadGame]);

  // Load chat friends when the picker opens.
  useEffect(() => {
    if (!friendsOpen) return;

    let cancelled = false;
    setFriendsLoading(true);

    chatsApi
      .list()
      .then((response) => {
        if (cancelled) return;
        setFriends((response.data ?? []).filter((chat) => chat.kind === 'Direct'));
      })
      .catch((caught) => {
        if (!cancelled) notifyFailure(caught, 'Не удалось загрузить чаты');
      })
      .finally(() => {
        if (!cancelled) setFriendsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [friendsOpen]);

  const runAction = useCallback(
    async (key: string, action: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setActionLoading(key);
      setError('');
      try {
        await action();
      } catch (caught) {
        notifyFailure(caught, 'Не удалось выполнить действие');
      } finally {
        busyRef.current = false;
        setActionLoading(null);
      }
    },
    [],
  );

  const startBot = () =>
    runAction('bot', async () => {
      const response = await connect4Api.bot();
      if (response.data) {
        applyGame(response.data);
        notifySuccess('Игра с ботом началась');
      }
    });

  const createLink = () =>
    runAction('link', async () => {
      const response = await connect4Api.link();
      if (response.data) {
        applyGame(response.data);
        notifySuccess('Ссылка-приглашение готова');
      }
    });

  const openFriends = () => {
    setFriendsOpen(true);
  };

  const inviteFriend = (friendId: string) =>
    runAction('friend', async () => {
      const response = await connect4Api.friend(friendId);
      if (response.data) {
        setFriendsOpen(false);
        applyGame(response.data);
        notifySuccess('Приглашение отправлено другу');
      }
    });

  const startQueue = () =>
    runAction('queue', async () => {
      const response = await connect4Api.joinQueue();
      if (response.data?.gameId) {
        await loadGame(response.data.gameId);
      } else {
        setSearching(true);
        notifySuccess('Ищем соперника…');
      }
    });

  const stopQueue = () =>
    runAction('queue', async () => {
      await connect4Api.leaveQueue();
      setSearching(false);
    });

  const playAgain = () => {
    const current = game;
    if (!current) return;

    return runAction('rematch', async () => {
      const response = await connect4Api.rematch(current.id);
      if (response.data) {
        applyGame(response.data);
        notifySuccess('Новый матч начался!');
      }
    });
  };

  const cancelWaiting = () => {
    const current = game;
    if (!current) return;

    return runAction('cancel', async () => {
      await connect4Api.cancel(current.id);
      gameRef.current = null;
      setGame(null);
      setSearching(false);
      notifySuccess('Игра отменена');
    });
  };

  const backToLobby = () => {
    gameRef.current = null;
    setGame(null);
    setSearching(false);
    setError('');
  };

  const playColumn = useCallback(
    async (column: number) => {
      const current = gameRef.current;
      if (!current || busyRef.current) return;
      if (current.status !== 'active' || current.mySeat !== current.currentTurn) return;

      busyRef.current = true;
      setActionLoading('move');
      try {
        const response = await connect4Api.move(current.id, column);
        if (response.data) applyGame(response.data);
      } catch (caught) {
        notifyFailure(caught, 'Не удалось сделать ход');
      } finally {
        busyRef.current = false;
        setActionLoading(null);
      }
    },
    [applyGame],
  );

  const inviteLink = useMemo(() => {
    if (!game?.inviteCode) return '';
    return `${window.location.origin}/games/connect4?invite=${game.inviteCode}`;
  }, [game?.inviteCode]);

  const copyInvite = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      notifySuccess('Ссылка скопирована');
    } catch {
      notifyFailure(undefined, 'Не удалось скопировать ссылку');
    }
  };

  const won =
    game?.status === 'finished' && !game.isDraw && game.winner === game.mySeat;
  const lost =
    game?.status === 'finished' &&
    !game.isDraw &&
    game.winner !== 0 &&
    game.winner !== game.mySeat;
  const myTurn =
    game?.status === 'active' && game.mySeat === game.currentTurn && game.mySeat !== 0;
  const boardDisabled = !game || game.status !== 'active' || !myTurn || actionLoading !== null;
  const busy = actionLoading !== null;

  const onlineCount = lobby?.onlineCount ?? 0;
  const searchingCount = lobby?.searchingCount ?? 0;
  const resumeId = !game ? lobby?.activeGameId ?? null : null;

  // ─── Render: game / waiting room ─────────────────────────────

  if (game) {
    const waiting = game.status === 'waiting';
    const cancelled = game.status === 'cancelled';

    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={backToLobby}>
              ← В лобби
            </button>
            <span className="c4-mode-badge">{modeLabel[game.mode]}</span>
          </div>
          <OnlineBadge count={onlineCount} />
        </div>

        {loading && (
          <p className="text-center text-sm text-dark-textMuted">Загружаем игру…</p>
        )}

        {cancelled ? (
          <Card className="text-center">
            <CardContent className="space-y-4 py-10">
              <div className="text-5xl" aria-hidden="true">🫥</div>
              <div>
                <h2 className="text-2xl font-semibold">Игра отменена</h2>
                <p className="mt-1 text-sm text-dark-textMuted">
                  Приглашение больше не действует. Можно создать новую игру.
                </p>
              </div>
              <Button onClick={backToLobby}>Вернуться в лобби</Button>
            </CardContent>
          </Card>
        ) : waiting ? (
          <Card className="c4-waiting">
            <CardContent className="space-y-6 py-8">
              <div className="flex flex-wrap items-center justify-center gap-4">
                <PlayerPanel player={game.player1} seat={1} active isMe={game.mySeat === 1} />
                <div className="c4-vs" aria-hidden="true">VS</div>
                <PlayerPanel player={game.player2} seat={2} active={false} isMe={false} />
              </div>

              <div className="text-center">
                <div className="c4-waiting__spinner" aria-hidden="true" />
                <h2 className="mt-3 text-2xl font-semibold">Ожидаем соперника</h2>
                <p className="mt-1 text-sm text-dark-textMuted">
                  {game.mode === 'friend'
                    ? 'Приглашение отправлено другу уведомлением. Как только он откроет игру, партия начнётся.'
                    : 'Отправьте ссылку другу или одногруппнику — игра начнётся сразу после перехода.'}
                </p>
              </div>

              {inviteLink && (
                <div className="c4-invite">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-dark-textMuted">Код приглашения</p>
                      <p className="font-mono text-2xl font-bold tracking-[0.25em] text-primary-300">
                        {game.inviteCode}
                      </p>
                    </div>
                    <Button size="sm" onClick={copyInvite}>
                      Скопировать ссылку
                    </Button>
                  </div>
                  <input
                    readOnly
                    value={inviteLink}
                    onFocus={(event) => event.currentTarget.select()}
                    className="mt-3 w-full rounded-lg border border-dark-border bg-dark-bg px-3 py-2 text-xs text-dark-textMuted"
                    aria-label="Ссылка-приглашение"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button variant="secondary" onClick={backToLobby}>
                  Свернуть
                </Button>
                <Button variant="danger" loading={actionLoading === 'cancel'} onClick={cancelWaiting}>
                  Отменить игру
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className={`c4-shell ${lost ? 'c4-shell--lost' : ''} ${won ? 'c4-shell--won' : ''}`}>
            <div className="c4-players">
              <PlayerPanel
                player={game.player1}
                seat={1}
                active={game.status === 'active' && game.currentTurn === 1}
                isMe={game.mySeat === 1}
              />
              <div className="c4-turn" aria-hidden="true">
                <span className={`c4-turn__coin c4-turn__coin--${game.currentTurn === 2 ? 2 : 1}`}>
                  К
                </span>
              </div>
              <PlayerPanel
                player={game.player2}
                seat={2}
                active={game.status === 'active' && game.currentTurn === 2}
                isMe={game.mySeat === 2}
              />
            </div>

            <div className="relative">
              <Board
                game={game}
                falling={falling}
                disabled={boardDisabled}
                onDrop={playColumn}
              />

              {game.status === 'finished' && (
                <div className="c4-result">
                  <div
                    className={[
                      'c4-result__card',
                      won ? 'c4-result__card--win' : '',
                      lost ? 'c4-result__card--lose' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className="c4-result__emoji" aria-hidden="true">
                      {won ? '🏆' : lost ? '💔' : '🤝'}
                    </div>
                    <h2 className="c4-result__title">
                      {won ? 'Победа!' : lost ? 'Поражение' : 'Ничья'}
                    </h2>
                    <p className="c4-result__text">
                      {won
                        ? 'Четыре КепкаCoin в ряд — красиво!'
                        : lost
                          ? 'Соперник собрал линию первым. Реванш?'
                          : 'Поле заполнено, но линия так и не собралась.'}
                    </p>

                    {game.rematchGameId && (
                      <button
                        type="button"
                        className="c4-rematch-hint"
                        onClick={() => void loadGame(game.rematchGameId as string)}
                      >
                        Соперник уже начал новый матч — присоединиться →
                      </button>
                    )}

                    <div className="c4-result__actions">
                      <Button
                        loading={actionLoading === 'rematch'}
                        onClick={() => void playAgain()}
                      >
                        Сыграть ещё
                      </Button>
                      <Button variant="secondary" onClick={backToLobby}>
                        В лобби
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="c4-status">
              {game.status === 'active' ? (
                myTurn ? (
                  <span className="text-emerald-300">Ваш ход — выберите столбец</span>
                ) : (
                  <span className="text-dark-textMuted">Ход соперника…</span>
                )
              ) : (
                <span className="text-dark-textMuted">Партия завершена</span>
              )}
              {actionLoading === 'move' && (
                <span className="ml-2 text-xs text-dark-textMuted">бросаем монетку…</span>
              )}
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </p>
        )}
      </div>
    );
  }

  // ─── Render: lobby ───────────────────────────────────────────

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/games" className="text-sm text-dark-textMuted transition hover:text-dark-text">
            ← Все игры
          </Link>
          <h1 className="mt-1 text-3xl font-bold">4 в ряд</h1>
          <p className="mt-1 max-w-xl text-sm text-dark-textMuted">
            Классическая игра, но вместо фишек — КепкаCoins. Соберите четыре монетки в ряд
            раньше соперника.
          </p>
        </div>
        <OnlineBadge count={onlineCount} />
      </div>

      {resumeId && (
        <Card className="border-primary-500/40 bg-primary-500/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="font-semibold">У вас есть незавершённая игра</p>
              <p className="text-sm text-dark-textMuted">
                Вернитесь за стол и продолжите партию.
              </p>
            </div>
            <Button onClick={() => void loadGame(resumeId)}>Продолжить</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          className="c4-mode"
          onClick={() => void startBot()}
          disabled={busy}
        >
          <span className="c4-mode__icon" aria-hidden="true">🤖</span>
          <span className="min-w-0">
            <span className="c4-mode__title">Против бота</span>
            <span className="c4-mode__text">Мгновенная партия без ожидания. Бот умеет блокировать.</span>
          </span>
          <span className="c4-mode__arrow" aria-hidden="true">→</span>
        </button>

        <button
          type="button"
          className={`c4-mode ${searching ? 'c4-mode--active' : ''}`}
          onClick={() => void (searching ? stopQueue() : startQueue())}
          disabled={busy}
        >
          <span className="c4-mode__icon" aria-hidden="true">🎲</span>
          <span className="min-w-0">
            <span className="c4-mode__title">
              {searching ? 'Ищем соперника…' : 'Случайный соперник'}
            </span>
            <span className="c4-mode__text">
              {searching
                ? 'Нажмите, чтобы отменить поиск.'
                : `Сейчас ищут: ${searchingCount}. Матч начнётся автоматически.`}
            </span>
          </span>
          <span className="c4-mode__arrow" aria-hidden="true">
            {searching ? '×' : '→'}
          </span>
        </button>

        <button
          type="button"
          className="c4-mode"
          onClick={openFriends}
          disabled={busy}
        >
          <span className="c4-mode__icon" aria-hidden="true">👥</span>
          <span className="min-w-0">
            <span className="c4-mode__title">Вызвать друга</span>
            <span className="c4-mode__text">Выберите собеседника из чатов — он получит уведомление.</span>
          </span>
          <span className="c4-mode__arrow" aria-hidden="true">→</span>
        </button>

        <button
          type="button"
          className="c4-mode"
          onClick={() => void createLink()}
          disabled={busy}
        >
          <span className="c4-mode__icon" aria-hidden="true">🔗</span>
          <span className="min-w-0">
            <span className="c4-mode__title">Пригласить по ссылке</span>
            <span className="c4-mode__text">Создайте ссылку и отправьте её кому угодно.</span>
          </span>
          <span className="c4-mode__arrow" aria-hidden="true">→</span>
        </button>
      </div>

      {searching && (
        <Card className="border-primary-500/30 bg-primary-500/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-3">
              <span className="c4-waiting__spinner" aria-hidden="true" />
              <div>
                <p className="font-semibold">Ищем соперника…</p>
                <p className="text-sm text-dark-textMuted">
                  {onlineCount} человек в кепке · {searchingCount} в очереди
                </p>
              </div>
            </div>
            <Button variant="secondary" loading={actionLoading === 'queue'} onClick={() => void stopQueue()}>
              Отменить поиск
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Как играть</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-dark-textMuted">
          <p>• Монетки падают в выбранный столбец и занимают нижнюю свободную клетку.</p>
          <p>• Соберите четыре КепкаCoin в ряд: по горизонтали, вертикали или диагонали.</p>
          <p>• В случайной игре соперник подбирается автоматически среди тех, кто тоже ищет партию.</p>
          <p>• Приглашение другу приходит уведомлением, а ссылку можно отправить в любом чате.</p>
        </CardContent>
      </Card>

      {error && (
        <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      <FriendPicker
        open={friendsOpen}
        loading={friendsLoading}
        friends={friends}
        onClose={() => setFriendsOpen(false)}
        onPick={(friendId) => void inviteFriend(friendId)}
      />
    </div>
  );
}
