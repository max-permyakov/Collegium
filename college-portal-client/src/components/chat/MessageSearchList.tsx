import { formatMoscowDateTime } from '../../utils/datetime';

/** Одно найденное сообщение для панели поиска внутри открытого чата. */
export interface MessageSearchHit {
  /** Уникальный ключ строки (id сообщения). */
  key: string;
  /** Автор сообщения (для чатов и кружков подпись разная). */
  author?: string | null;
  text: string | null;
  createdAt: string;
}

const formatWhen = (value: string) =>
  formatMoscowDateTime(value, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Подсвечивает все вхождения запроса, сохраняя исходный регистр текста. */
function HighlightedText({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;

  const lowered = needle.toLowerCase();
  const parts = text.split(new RegExp(`(${escapeRegExp(needle)})`, 'gi'));

  return (
    <>
      {parts.map((part, index) =>
        part.toLowerCase() === lowered ? (
          <mark key={index} className="rounded bg-amber-400/30 px-0.5 text-dark-text">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

/**
 * Список результатов поиска по открытому чату/кружку. Используется и в
 * личных чатах, и в кружках: различается только подпись автора.
 */
export function MessageSearchList({
  hits,
  query,
  loading,
  onPick,
  emptyText = 'Ничего не найдено',
}: {
  hits: MessageSearchHit[];
  query: string;
  loading?: boolean;
  onPick: (hit: MessageSearchHit) => void;
  emptyText?: string;
}) {
  if (!query.trim()) {
    return <p className="px-3 py-6 text-center text-sm text-dark-textMuted">Введите текст для поиска</p>;
  }

  if (loading && hits.length === 0) {
    return <p className="px-3 py-6 text-center text-sm text-dark-textMuted">Поиск…</p>;
  }

  if (hits.length === 0) {
    return <p className="px-3 py-6 text-center text-sm text-dark-textMuted">{emptyText}</p>;
  }

  return (
    <div>
      <p className="px-3 pb-1 text-xs text-dark-textMuted">Найдено: {hits.length}</p>
      <div className="space-y-0.5">
        {hits.map((hit) => (
          <button
            key={hit.key}
            type="button"
            onClick={() => onPick(hit)}
            className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-dark-border/60 focus-visible:bg-dark-border/60 focus-visible:outline-none"
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-medium text-dark-text">
                {hit.author ?? 'Сообщение'}
              </span>
              <span className="shrink-0 text-[11px] text-dark-textMuted">{formatWhen(hit.createdAt)}</span>
            </span>
            <span className="line-clamp-2 break-words text-sm text-dark-textMuted">
              <HighlightedText text={hit.text ?? ''} query={query} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
