import { Nickname } from '../../../components/profile/Nickname';
import { formatMoscowDate } from '../../../utils/datetime';
import type { GameLeaderboard, GameLeaderboardEntry } from '../../../types/games';

type Props = {
  canView: boolean;
  board?: GameLeaderboard;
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
    <td className="min-w-0 break-words py-2 pr-2">
      <Nickname color={entry.nicknameColor}>{entry.displayName}</Nickname>
      {entry.isCurrentUser && <span className="ml-1 text-primary-300">(вы)</span>}
    </td>
    <td className="whitespace-nowrap py-2 text-right font-mono tabular-nums">{entry.score.toLocaleString('ru-RU')}</td>
    <td className="hidden whitespace-nowrap py-2 pr-2 text-right text-dark-textMuted sm:table-cell">
      {formatMoscowDate(entry.achievedAt)}
    </td>
  </tr>;
}

export function FlightLeaderboard({ canView, board, failed, refresh }: Props) {
  const entries = board?.entries ?? [];
  const mine = entries.find(e => e.isCurrentUser);
  // The server appends your own row when you are outside the top 20, so the
  // table can hold a visible gap before it.
  const gap = mine != null && entries.some(e => !e.isCurrentUser && e.rank < mine.rank - 1);
  return <section className="card mt-5" aria-labelledby="sc-ranking">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="sc-ranking" className="text-xl font-semibold">Рейтинг студентов</h2>
      {board != null && board.totalPlayers > 0 &&
        <p className="text-xs text-dark-textMuted">Участников: {board.totalPlayers}</p>}
    </div>
    {!canView ? <p className="mt-2 text-sm text-dark-textMuted">
      Рейтинг ведётся среди студентов колледжа. Войдите под студенческим аккаунтом — и ваш полёт появится в таблице.
    </p> : <>
      <p className="mt-1 text-sm text-dark-textMuted">
        Топ-20 по лучшему завершённому полёту. При равенстве очков выше тот, кто установил рекорд раньше.
      </p>
      {failed && <p className="mt-3 text-sm" role="status">Не удалось обновить рейтинг. <button className="underline" onClick={refresh}>Повторить</button></p>}
      {board == null && !failed && <div className="mt-3 space-y-2" role="status" aria-label="Загружаем результаты">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton h-8" />)}
      </div>}
      {board != null && entries.length === 0 && <p className="mt-3 text-sm">
        Пока нет завершённых полётов. Станьте первым.
      </p>}
      {entries.length > 0 && <table className="mt-3 w-full border-collapse text-left text-sm">
        <caption className="sr-only">Лучшие завершённые полёты студентов</caption>
        <thead className="text-dark-textMuted">
          <tr className="border-b border-dark-border">
            <th scope="col" className="py-2 pl-2 font-medium">Место</th>
            <th scope="col" className="py-2 font-medium">Студент</th>
            <th scope="col" className="py-2 text-right font-medium">Очки</th>
            <th scope="col" className="hidden py-2 pr-2 text-right font-medium sm:table-cell">Дата</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(e => <Row key={e.userId} entry={e} />)}
        </tbody>
      </table>}
      {mine == null && board?.currentUserRank != null && <p className="mt-3 text-sm">
        Ваше место — {board.currentUserRank}. Личный рекорд — {board.currentUserBest?.toLocaleString('ru-RU')} очк.
      </p>}
      {board?.currentUserBest != null && mine != null && <p className="mt-3 text-sm text-dark-textMuted">
        Личный рекорд — {board.currentUserBest.toLocaleString('ru-RU')} очк.
      </p>}
      {gap && <p className="mt-1 text-xs text-dark-textMuted">Показаны лидеры и ваша строка.</p>}
    </>}
  </section>;
}
