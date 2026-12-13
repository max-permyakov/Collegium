import { Nickname } from '../../../components/profile/Nickname';
import { formatMoscowDate } from '../../../utils/datetime';
import type { GameLeaderboard, GameLeaderboardEntry } from '../../../types/games';

type Props = {
  refreshing: boolean;
  board?: GameLeaderboard;
  localBest: number;
  localFlight: boolean;
  failed: boolean;
  refresh: () => void;
};

const medals = ['🥇', '🥈', '🥉'];

function Row({ entry }: { entry: GameLeaderboardEntry }) {
  return <tr className={'border-b border-dark-border/40 align-middle ' + (entry.isCurrentUser ? 'bg-primary-500/15 font-semibold' : '')}>
    <td className="py-2 pl-2 font-mono tabular-nums">
      <span aria-hidden="true">{medals[entry.rank - 1] ?? entry.rank}</span>
      <span className="sr-only">{entry.rank}-е место</span>
    </td>
    <td className="min-w-0 py-2 pr-2 [overflow-wrap:anywhere]">
      <Nickname color={entry.nicknameColor}>{entry.displayName}</Nickname>
      {entry.isCurrentUser && <span className="ml-1 text-primary-300">(вы)</span>}
    </td>
    <td className="whitespace-nowrap py-2 text-right font-mono tabular-nums">{entry.score.toLocaleString('ru-RU')}</td>
    <td className="sc-rank-date whitespace-nowrap py-2 pr-2 text-right text-dark-textMuted">
      {formatMoscowDate(entry.achievedAt)}
    </td>
  </tr>;
}

export function FlightLeaderboard({ board, localBest, localFlight, failed, refresh, refreshing }: Props) {
  const entries = board?.entries ?? [];
  const gap = entries.length > 20 && entries.some(e => e.isCurrentUser);
  return <section className="card sc-board" aria-labelledby="sc-ranking">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="sc-ranking" tabIndex={-1} className="text-lg font-semibold">Рейтинг игроков</h2>
      <button onClick={refresh} disabled={refreshing} className="text-sm underline disabled:opacity-50">
        {refreshing ? 'Загрузка…' : 'Обновить'}
      </button>
    </div>
    <p className="mt-1 text-sm text-dark-textMuted">Топ-20 по очкам{board?.totalPlayers != null && ` · Участников ${board.totalPlayers}`}</p>
    {board?.currentUserRank != null && <p className="mt-3 text-sm font-semibold">Ваше место — {board.currentUserRank} · {board.currentUserBest?.toLocaleString('ru-RU')} очк.</p>}
    {localBest > (board?.currentUserBest ?? 0) && <div className="sc-local-best">
      <strong>На устройстве · {localBest.toLocaleString('ru-RU')} очк.</strong>
      <p>В общий зачёт идут только полёты, которые сервер проверил после завершения.</p>
    </div>}
    {localFlight && <p className="mt-3 text-sm" role="status">Не удалось подключиться к рейтингу. Этот полёт сохранится только на устройстве.</p>}
    {failed && <p className="mt-3 text-sm" role="status">Не удалось обновить рейтинг. Проверьте соединение и повторите загрузку.</p>}
    {board == null && !failed && <div className="mt-3 space-y-2" role="status" aria-label="Загружаем результаты">
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton h-8" />)}
    </div>}
    {board && <table className="mt-3 w-full border-collapse text-left text-sm">
      <caption className="sr-only">Лучшие завершённые полёты игроков</caption>
      <thead className="text-dark-textMuted">
        <tr className="border-b border-dark-border">
          <th scope="col" className="py-2 pl-2 font-medium">Место</th>
          <th scope="col" className="py-2 font-medium">Игрок</th>
          <th scope="col" className="py-2 text-right font-medium">Очки</th>
          <th scope="col" className="sc-rank-date py-2 pr-2 text-right font-medium">Дата</th>
        </tr>
      </thead>
      <tbody>
        {entries.length === 0 && <tr><td colSpan={4} className="py-4 text-dark-textMuted">
          Пока нет подтверждённых полётов. Наберите очки и завершите полёт, чтобы занять первое место.
        </td></tr>}
        {entries.map(e => <Row key={e.userId} entry={e} />)}
      </tbody>
    </table>}
    {gap && <p className="mt-1 text-xs text-dark-textMuted">Показаны лидеры и ваша строка.</p>}
  </section>;
}
