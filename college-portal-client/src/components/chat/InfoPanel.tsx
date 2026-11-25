import type { ReactNode } from 'react';
import { KebabMenu, type KebabMenuItem } from '../ui/KebabMenu';
import { useLongPressMenu } from '../../hooks/useLongPressMenu';
import { formatMoscowDateTime } from '../../utils/datetime';

export type InfoTabId = 'profile' | 'media' | 'files' | 'audio' | 'links';

export interface InfoTab {
  id: InfoTabId;
  label: string;
}

export const CHAT_INFO_TABS: InfoTab[] = [
  { id: 'profile', label: 'Профиль' },
  { id: 'media', label: 'Медиа' },
  { id: 'files', label: 'Файлы' },
  { id: 'audio', label: 'Аудио' },
  { id: 'links', label: 'Ссылки' },
];

export const CLUB_INFO_TABS: InfoTab[] = [
  { id: 'profile', label: 'О группе' },
  { id: 'links', label: 'Ссылки' },
];

export type InfoItemKind = 'image' | 'video' | 'audio' | 'file' | 'link';

/** Одна строка вкладки «Медиа / Файлы / Аудио / Ссылки». */
export interface InfoItem {
  /** Уникальный ключ строки (у одной ссылки в тексте может быть несколько). */
  key: string;
  /** id сообщения на сервере — цель перехода «Показать в чате». */
  messageId: string;
  kind: InfoItemKind;
  url?: string | null;
  title?: string | null;
  subtitle?: string | null;
  meta?: string | null;
  createdAt: string;
  text?: string | null;
}

export interface InfoItemActions {
  onOpen?: (item: InfoItem) => void;
  onDownload?: (item: InfoItem) => void;
  onForward?: (item: InfoItem) => void;
  onJump: (item: InfoItem) => void;
  onCopyLink?: (item: InfoItem) => void;
}

const formatWhen = (value: string) =>
  formatMoscowDateTime(value, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const buildMenuItems = (item: InfoItem, actions: InfoItemActions): KebabMenuItem[] => {
  const items: KebabMenuItem[] = [];

  if (item.kind === 'link') {
    if (item.url) {
      items.push({
        label: 'Открыть ссылку',
        onClick: () => window.open(item.url!, '_blank', 'noopener,noreferrer'),
      });
    }
    if (item.url && actions.onCopyLink) {
      items.push({ label: 'Скопировать ссылку', onClick: () => actions.onCopyLink?.(item) });
    }
  } else {
    if (actions.onOpen) items.push({ label: 'Открыть', onClick: () => actions.onOpen?.(item) });
    if (actions.onDownload) items.push({ label: 'Скачать', onClick: () => actions.onDownload?.(item) });
  }

  if (actions.onForward) items.push({ label: 'Переслать', onClick: () => actions.onForward?.(item) });
  items.push({ label: 'Показать в чате', onClick: () => actions.onJump(item) });

  return items;
};

/** Строка с долгим нажатием/правым кликом и «⋮» на десктопе. */
function InfoRow({
  item,
  actions,
  className,
  children,
}: {
  item: InfoItem;
  actions: InfoItemActions;
  className: string;
  children: ReactNode;
}) {
  const { menuRef, longPressHandlers } = useLongPressMenu();

  return (
    <div {...longPressHandlers} className={`relative group ${className}`}>
      {children}
      <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <KebabMenu
          ref={menuRef}
          align="end"
          ariaLabel="Действия с вложением"
          triggerClassName="bg-black/45 text-white hover:bg-black/65"
          items={buildMenuItems(item, actions)}
        />
      </div>
    </div>
  );
}

export function InfoEmpty({ text }: { text: string }) {
  return <p className="text-sm text-dark-textMuted text-center py-8 px-3">{text}</p>;
}

export function InfoLoading() {
  return <p className="text-sm text-dark-textMuted text-center py-8 px-3">Загрузка…</p>;
}

export function InfoMediaGrid({ items, actions }: { items: InfoItem[]; actions: InfoItemActions }) {
  if (items.length === 0) return <InfoEmpty text="Медиа пока нет" />;

  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
      {items.map((item) => (
        <InfoRow
          key={item.key}
          item={item}
          actions={actions}
          className="aspect-square rounded-xl overflow-hidden bg-dark-border/60"
        >
          <button
            type="button"
            onClick={() => actions.onOpen?.(item)}
            className="block w-full h-full text-left"
            aria-label={item.title ?? 'Открыть медиа'}
            title={item.title ?? undefined}
          >
            {item.kind === 'image' && item.url ? (
              <img
                src={item.url}
                alt={item.title ?? 'Изображение'}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            ) : item.url ? (
              <span className="relative block w-full h-full">
                <video
                  src={item.url}
                  preload="metadata"
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white">
                  <svg viewBox="0 0 24 24" className="w-7 h-7 drop-shadow" fill="currentColor" aria-hidden="true">
                    <path d="M8 5l11 7-11 7z" />
                  </svg>
                </span>
                {item.meta && (
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/60 text-[10px] text-white">
                    {item.meta}
                  </span>
                )}
              </span>
            ) : (
              <span className="flex w-full h-full items-center justify-center text-dark-textMuted text-xs">
                Нет превью
              </span>
            )}
          </button>
        </InfoRow>
      ))}
    </div>
  );
}

export function InfoFileList({ items, actions }: { items: InfoItem[]; actions: InfoItemActions }) {
  if (items.length === 0) return <InfoEmpty text="Файлов пока нет" />;

  return (
    <div className="space-y-1.5">
      {items.map((item) => (
        <InfoRow
          key={item.key}
          item={item}
          actions={actions}
          className="flex items-center gap-2 p-2.5 pr-9 rounded-xl border border-dark-border bg-dark-card/60 hover:bg-dark-border/40 transition-colors"
        >
          <button
            type="button"
            onClick={() => actions.onDownload?.(item)}
            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
          >
            <span className="flex-shrink-0 w-9 h-9 rounded-lg bg-primary-500/15 text-primary-400 flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-sm text-dark-text truncate">{item.title ?? 'Файл'}</span>
              <span className="block text-xs text-dark-textMuted truncate">
                {[item.meta, formatWhen(item.createdAt)].filter(Boolean).join(' · ')}
              </span>
            </span>
          </button>
        </InfoRow>
      ))}
    </div>
  );
}

export function InfoAudioList({ items, actions }: { items: InfoItem[]; actions: InfoItemActions }) {
  if (items.length === 0) return <InfoEmpty text="Аудиосообщений пока нет" />;

  return (
    <div className="space-y-1.5">
      {items.map((item) => (
        <InfoRow
          key={item.key}
          item={item}
          actions={actions}
          className="p-2.5 pr-9 rounded-xl border border-dark-border bg-dark-card/60"
        >
          <div className="flex items-center gap-2 mb-1">
            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary-500/15 text-primary-400 flex items-center justify-center">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 5l11 7-11 7z" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-dark-text truncate">{item.title ?? 'Аудиосообщение'}</p>
              <p className="text-xs text-dark-textMuted truncate">
                {[item.meta, formatWhen(item.createdAt)].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          {item.url && (
            <audio controls preload="metadata" src={item.url} className="w-full h-8">
              Ваш браузер не поддерживает аудио.
            </audio>
          )}
        </InfoRow>
      ))}
    </div>
  );
}

export function InfoLinkList({ items, actions }: { items: InfoItem[]; actions: InfoItemActions }) {
  if (items.length === 0) return <InfoEmpty text="Ссылок пока нет" />;

  return (
    <div className="space-y-1.5">
      {items.map((item) => (
        <InfoRow
          key={item.key}
          item={item}
          actions={actions}
          className="p-2.5 pr-9 rounded-xl border border-dark-border bg-dark-card/60 hover:bg-dark-border/40 transition-colors"
        >
          <button
            type="button"
            onClick={() => item.url && window.open(item.url, '_blank', 'noopener,noreferrer')}
            className="block w-full text-left"
          >
            <span className="block text-sm text-primary-400 break-all line-clamp-2">{item.url}</span>
            {item.text && item.text !== item.url && (
              <span className="block text-xs text-dark-textMuted line-clamp-2 mt-0.5">{item.text}</span>
            )}
            <span className="block text-[11px] text-dark-textMuted mt-1">
              {[item.title, formatWhen(item.createdAt)].filter(Boolean).join(' · ')}
            </span>
          </button>
        </InfoRow>
      ))}
    </div>
  );
}

export function InfoTabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: InfoTab[];
  active: InfoTabId;
  onChange: (id: InfoTabId) => void;
}) {
  return (
    <div
      className="flex gap-1 overflow-x-auto border-b border-dark-border px-1 pb-2 -mx-1"
      role="tablist"
      aria-label="Разделы информации"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          onClick={() => onChange(tab.id)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
            active === tab.id
              ? 'bg-primary-500/15 text-primary-400'
              : 'text-dark-textMuted hover:text-dark-text hover:bg-dark-border/60'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
