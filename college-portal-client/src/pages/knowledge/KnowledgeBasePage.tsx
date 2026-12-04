import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { knowledgeApi } from '../../services/api';
import { holdAppUpdate } from '../../services/appVersion';
import { formatFileSize } from '../../utils/file';
import { formatMoscowDate } from '../../utils/datetime';
import { notifyFailure, notifySuccess, extractErrorMessage } from '../../utils/notify';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import type {
  KnowledgeFileCategory,
  KnowledgeFileDto,
  KnowledgeFolderDto,
  KnowledgeOverviewDto,
  KnowledgeQuotaDto,
} from '../../types';

const CATEGORY_LABELS: Record<KnowledgeFileCategory, string> = {
  Practical: 'Практическая',
  Report: 'Отчёт',
  Other: 'Другое',
};

const CATEGORY_FILTERS: Array<{ value: 'all' | KnowledgeFileCategory; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'Practical', label: 'Практические' },
  { value: 'Report', label: 'Отчёты' },
  { value: 'Other', label: 'Другое' },
];

const MAX_FILE_BYTES = 512 * 1024 * 1024;
const MAX_DESCRIPTION_LENGTH = 500;
const PAGE_SIZE = 24;
const EMPTY_GROUPS: KnowledgeOverviewDto['groups'] = [];

/** Human-friendly tab name: "ОБЩЕЕ" reads better as "Общее". */
function groupLabel(key: string | null | undefined): string {
  if (!key) return '';
  return key === 'ОБЩЕЕ' ? 'Общее' : key;
}

/** Small colored badge that names the file's section. */
function CategoryBadge({ category }: { category: KnowledgeFileCategory }) {
  const variant =
    category === 'Practical' ? 'primary' : category === 'Report' ? 'info' : 'default';
  return (
    <Badge variant={variant} size="sm">
      {CATEGORY_LABELS[category]}
    </Badge>
  );
}

/** Rough icon by extension, purely decorative. */
function fileIcon(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext)) return '📝';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return '📊';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📽️';
  if (['pdf'].includes(ext)) return '📕';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return '🗜️';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return '🖼️';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) return '🎬';
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) return '🎧';
  if (['py', 'js', 'ts', 'tsx', 'java', 'cs', 'cpp', 'html', 'css', 'sql', 'json'].includes(ext)) return '💻';
  return '📄';
}

function QuotaBar({ quota }: { quota: KnowledgeQuotaDto }) {
  const usedPercent = quota.limitBytes > 0
    ? Math.min(100, Math.round((quota.usedBytes / quota.limitBytes) * 100))
    : 0;
  const danger = usedPercent >= 90;

  return (
    <div className="rounded-xl border border-dark-border bg-dark-bg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-dark-textMuted">Дневной лимит загрузок</span>
        <span className={danger ? 'font-medium text-red-400' : 'font-medium text-dark-text'}>
          {formatFileSize(quota.usedBytes)} / {formatFileSize(quota.limitBytes)}
        </span>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-dark-border"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usedPercent}
        aria-label="Использование дневного лимита загрузок"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            danger ? 'bg-red-500' : 'bg-primary-500'
          }`}
          style={{ width: `${usedPercent}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-dark-textMuted">
        Осталось {formatFileSize(quota.remainingBytes)} · обновится{' '}
        {formatMoscowDate(quota.resetsAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
}

function FileRow({
  file,
  onDownload,
  onDelete,
  deleting,
}: {
  file: KnowledgeFileDto;
  onDownload: (file: KnowledgeFileDto) => void;
  onDelete: (file: KnowledgeFileDto) => void;
  deleting: boolean;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-dark-border bg-dark-bg p-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 text-2xl leading-none" aria-hidden="true">
          {fileIcon(file.fileName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium text-dark-text" title={file.fileName}>
            {file.fileName}
          </p>
          {file.description && (
            <p
              className="mt-0.5 line-clamp-2 break-words text-sm text-dark-textMuted"
              title={file.description}
            >
              {file.description}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-dark-textMuted">
            <CategoryBadge category={file.category} />
            {file.folderName && (
              <span className="inline-flex max-w-[180px] items-center gap-1 rounded-full border border-dark-border px-2 py-0.5">
                <span aria-hidden="true">📁</span>
                <span className="truncate" title={file.folderName}>{file.folderName}</span>
              </span>
            )}
            <span>{formatFileSize(file.sizeBytes)}</span>
            <span aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-1">
              <Avatar src={file.uploaderAvatarDataUrl || undefined} name={file.uploaderName} size="xs" />
              {file.uploaderName}
            </span>
            <span aria-hidden="true">•</span>
            <span>
              {formatMoscowDate(file.createdAt, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
        <Button variant="secondary" size="sm" onClick={() => onDownload(file)}>
          Скачать
        </Button>
        {file.canDelete && (
          <Button
            variant="ghost"
            size="sm"
            className="text-red-400 hover:bg-red-500/10"
            onClick={() => onDelete(file)}
            loading={deleting}
          >
            Удалить
          </Button>
        )}
      </div>
    </li>
  );
}

export function KnowledgeBasePage() {
  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['knowledge', 'overview'],
    queryFn: async () => (await knowledgeApi.overview()).data as KnowledgeOverviewDto,
  });

  const overview = overviewQuery.data;
  const groups = overview?.groups ?? EMPTY_GROUPS;

  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [category, setCategory] = useState<'all' | KnowledgeFileCategory>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [uploadCategory, setUploadCategory] = useState<KnowledgeFileCategory>('Practical');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderDescription, setFolderDescription] = useState('');
  const [folderError, setFolderError] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The tab is derived during render: an explicit choice wins, otherwise the
  // student's own specialty, then the first available group. No effect needed,
  // so switching groups never flashes an empty list.
  const preferredGroupKey = overview?.currentGroupKey;
  const effectiveGroup =
    activeGroup && groups.some(g => g.key === activeGroup)
      ? activeGroup
      : preferredGroupKey && groups.some(g => g.key === preferredGroupKey)
        ? preferredGroupKey
        : groups[0]?.key ?? null;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const foldersQuery = useQuery({
    queryKey: ['knowledge', 'folders', effectiveGroup],
    queryFn: async () => (await knowledgeApi.folders(effectiveGroup ?? undefined)).data,
    enabled: Boolean(effectiveGroup),
  });
  const folders = foldersQuery.data?.items ?? [];

  const filesQuery = useInfiniteQuery({
    queryKey: ['knowledge', 'files', effectiveGroup, activeFolder, category, debouncedSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) =>
      (
        await knowledgeApi.files({
          group: effectiveGroup ?? undefined,
          folderId: activeFolder ?? undefined,
          category: category === 'all' ? undefined : category,
          search: debouncedSearch || undefined,
          page: pageParam,
          pageSize: PAGE_SIZE,
        })
      ).data,
    getNextPageParam: last =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
    enabled: Boolean(effectiveGroup),
  });

  const files = filesQuery.data?.pages.flatMap(p => p.items) ?? [];
  const total = filesQuery.data?.pages[0]?.total ?? 0;
  const quota = overview?.quota;

  const activeGroupStat = useMemo(
    () => groups.find(g => g.key === effectiveGroup) ?? null,
    [groups, effectiveGroup],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['knowledge', 'overview'] });
    void queryClient.invalidateQueries({ queryKey: ['knowledge', 'files'] });
    void queryClient.invalidateQueries({ queryKey: ['knowledge', 'folders'] });
  };

  const handleDownload = (file: KnowledgeFileDto) => {
    window.location.assign(knowledgeApi.downloadUrl(file.id));
  };

  const handleDelete = async (file: KnowledgeFileDto) => {
    if (!confirm(`Удалить «${file.fileName}» из базы знаний?`)) return;
    setDeletingId(file.id);
    try {
      await knowledgeApi.remove(file.id);
      notifySuccess('Файл удалён');
      invalidate();
    } catch (err) {
      notifyFailure(err, 'Не удалось удалить файл');
    } finally {
      setDeletingId(null);
    }
  };

  const openFolderDialog = () => {
    if (!effectiveGroup) {
      notifyFailure(null, 'Сначала выберите раздел');
      return;
    }
    setFolderName('');
    setFolderDescription('');
    setFolderError('');
    setFolderDialogOpen(true);
  };

  const handleCreateFolder = async () => {
    if (!effectiveGroup) return;
    const name = folderName.trim();
    if (!name) {
      setFolderError('Введите название папки');
      return;
    }
    setCreatingFolder(true);
    setFolderError('');
    try {
      const { data } = await knowledgeApi.createFolder({
        groupKey: effectiveGroup,
        name,
        description: folderDescription.trim() || undefined,
      });
      if (!data.success) {
        setFolderError(data.error || 'Не удалось создать папку');
        return;
      }
      notifySuccess(`Папка «${name}» создана`);
      setFolderDialogOpen(false);
      invalidate();
    } catch (err) {
      setFolderError(extractErrorMessage(err, 'Не удалось создать папку'));
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleDeleteFolder = async (folder: KnowledgeFolderDto) => {
    if (!confirm(`Удалить папку «${folder.name}»? Файлы останутся в разделе.`)) return;
    setDeletingFolderId(folder.id);
    try {
      await knowledgeApi.removeFolder(folder.id);
      notifySuccess('Папка удалена');
      if (activeFolder === folder.id) setActiveFolder(null);
      invalidate();
    } catch (err) {
      notifyFailure(err, 'Не удалось удалить папку');
    } finally {
      setDeletingFolderId(null);
    }
  };

  const uploadFile = async (file: File) => {
    if (!effectiveGroup) {
      notifyFailure(null, 'Сначала выберите раздел');
      return;
    }
    if (file.size === 0) {
      notifyFailure(null, 'Файл пустой');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      notifyFailure(null, `Файл больше ${formatFileSize(MAX_FILE_BYTES)}`);
      return;
    }
    if (quota && file.size > quota.remainingBytes) {
      notifyFailure(
        null,
        `Не хватает дневного лимита. Осталось ${formatFileSize(quota.remainingBytes)}`,
      );
      return;
    }

    // Фоновое обновление приложения не должно прервать большую загрузку,
    // даже если пользователь уйдёт на другую вкладку.
    const releaseUpdate = holdAppUpdate();
    setUploading(true);
    setUploadProgress(0);
    try {
      await knowledgeApi.upload(
        file,
        {
          group: effectiveGroup,
          category: uploadCategory,
          fileName: file.name,
          description: uploadDescription.trim() || undefined,
          folderId: activeFolder ?? undefined,
        },
        percent => setUploadProgress(percent),
      );
      notifySuccess(`«${file.name}» загружен`);
      setUploadDescription('');
      invalidate();
    } catch (err) {
      notifyFailure(err, extractErrorMessage(err, 'Не удалось загрузить файл'));
    } finally {
      releaseUpdate();
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void uploadFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadFile(file);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">База знаний</h1>
          <p className="text-dark-textMuted">
            Практические работы, отчёты и файлы по отделениям — делятся все студенты
          </p>
        </div>
        <Badge variant="info">Лимит 3 ГБ в день</Badge>
      </div>

      {overviewQuery.isLoading ? (
        <Card>
          <CardContent>
            <p className="py-10 text-center text-dark-textMuted">Загрузка базы знаний…</p>
          </CardContent>
        </Card>
      ) : overviewQuery.isError ? (
        <Card>
          <CardContent>
            <div className="py-8 text-center">
              <p className="text-dark-textMuted">Не удалось загрузить базу знаний.</p>
              <Button
                variant="secondary"
                className="mt-3"
                onClick={() => void overviewQuery.refetch()}
              >
                Повторить
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
              {/* Search + category filter */}
              <Card padding="sm">
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-dark-textMuted">{groupLabel(effectiveGroup)} / {folders.find(folder => folder.id === activeFolder)?.name ?? "Все файлы"}</p>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dark-textMuted" aria-hidden="true">
                      🔎
                    </span>
                    <input
                      type="search"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Поиск по названию или описанию"
                      aria-label="Поиск по названию или описанию"
                      className="input pl-9"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Раздел файлов">
                    {CATEGORY_FILTERS.map(filter => {
                      const isActive = category === filter.value;
                      return (
                        <button
                          key={filter.value}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setCategory(filter.value)}
                          className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                            isActive
                              ? 'border-primary-500/40 bg-primary-500/20 text-primary-400'
                              : 'border-dark-border bg-dark-bg text-dark-textMuted hover:text-dark-text'
                          }`}
                        >
                          {filter.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </Card>
          {/* Department tabs */}
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Отделения">
            {groups.map(group => {
              const isActive = group.key === effectiveGroup;
              return (
                <button
                  key={group.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveGroup(group.key);
                    setActiveFolder(null);
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? 'border-primary-500/40 bg-primary-500/20 text-primary-400'
                      : 'border-dark-border bg-dark-card text-dark-textMuted hover:bg-dark-border hover:text-dark-text'
                  }`}
                >
                  {groupLabel(group.key)}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                      isActive ? 'bg-primary-500/30 text-primary-300' : 'bg-dark-border text-dark-textMuted'
                    }`}
                  >
                    {group.fileCount}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-4">
              {/* Папки выбранного отделения: «Все файлы» + созданные папки */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveFolder(null)}
                  aria-pressed={activeFolder === null}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                    activeFolder === null
                      ? 'border-primary-500/40 bg-primary-500/20 text-primary-400'
                      : 'border-dark-border bg-dark-card text-dark-textMuted hover:text-dark-text'
                  }`}
                >
                  <span aria-hidden="true">🗂️</span>
                  Все файлы
                </button>
                {folders.map(folder => {
                  const isActive = activeFolder === folder.id;
                  return (
                    <span
                      key={folder.id}
                      className={`inline-flex items-center gap-1 rounded-lg border pl-3 text-sm font-medium transition-colors ${
                        isActive
                          ? 'border-primary-500/40 bg-primary-500/20 text-primary-400'
                          : 'border-dark-border bg-dark-card text-dark-textMuted hover:text-dark-text'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveFolder(folder.id)}
                        aria-pressed={isActive}
                        className="inline-flex items-center gap-1.5 py-1.5"
                        title={folder.description || folder.name}
                      >
                        <span aria-hidden="true">📁</span>
                        <span className="max-w-[160px] truncate">{folder.name}</span>
                        <span className="rounded-full bg-dark-border px-1.5 py-0.5 text-[10px] leading-none">
                          {folder.fileCount}
                        </span>
                      </button>
                      {folder.canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteFolder(folder)}
                          disabled={deletingFolderId === folder.id}
                          className="rounded-md px-1.5 py-1 text-dark-textMuted transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:opacity-50"
                          aria-label={`Удалить папку ${folder.name}`}
                          title="Удалить папку"
                        >
                          ✕
                        </button>
                      )}
                    </span>
                  );
                })}
                <Button variant="ghost" size="sm" onClick={openFolderDialog}>
                  + Папка
                </Button>
              </div>



              {filesQuery.isLoading ? (
                <Card>
                  <CardContent>
                    <p className="py-10 text-center text-dark-textMuted">Загрузка файлов…</p>
                  </CardContent>
                </Card>
              ) : filesQuery.isError ? (
                <Card>
                  <CardContent>
                    <div className="py-8 text-center">
                      <p className="text-dark-textMuted">Не удалось загрузить файлы.</p>
                      <Button variant="secondary" className="mt-3" onClick={() => void filesQuery.refetch()}>
                        Повторить
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : files.length === 0 ? (
                <Card>
                  <CardContent>
                    <div className="py-12 text-center">
                      <p className="text-4xl" aria-hidden="true">📚</p>
                      <p className="mt-3 font-medium text-dark-text">
                        {debouncedSearch ? 'Ничего не найдено' : 'Здесь пока пусто'}
                      </p>
                      <p className="mt-1 text-sm text-dark-textMuted">
                        {debouncedSearch
                          ? 'Попробуйте изменить запрос или раздел.'
                          : activeFolder
                            ? 'В этой папке пока нет файлов — загрузите первый.'
                            : `Загрузите первый файл в раздел ${groupLabel(effectiveGroup)}.`}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card padding="sm">
                  <ul className="space-y-2">
                    {files.map(file => (
                      <FileRow
                        key={file.id}
                        file={file}
                        onDownload={handleDownload}
                        onDelete={handleDelete}
                        deleting={deletingId === file.id}
                      />
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-dark-textMuted">
                      Показано {files.length} из {total}
                    </p>
                    {files.length < total && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={filesQuery.isFetchingNextPage}
                        onClick={() => void filesQuery.fetchNextPage()}
                      >
                        Показать ещё
                      </Button>
                    )}
                  </div>
                </Card>
              )}
            </div>

            {/* Upload + quota panel */}
            <div className="space-y-4">
              <Card padding="sm">
                <CardHeader>
                  <CardTitle className="text-base">
                    Загрузка в{' '}
                    {activeFolder
                      ? folders.find(f => f.id === activeFolder)?.name || 'раздел'
                      : groupLabel(effectiveGroup) || 'раздел'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <label className="block text-sm font-medium text-dark-text" htmlFor="knowledge-category">
                    Раздел
                  </label>
                  <select
                    id="knowledge-category"
                    className="input"
                    value={uploadCategory}
                    onChange={e => setUploadCategory(e.target.value as KnowledgeFileCategory)}
                    disabled={uploading}
                  >
                    {(Object.keys(CATEGORY_LABELS) as KnowledgeFileCategory[]).map(key => (
                      <option key={key} value={key}>{CATEGORY_LABELS[key]}</option>
                    ))}
                  </select>

                  <label className="block text-sm font-medium text-dark-text" htmlFor="knowledge-description">
                    Описание <span className="font-normal text-dark-textMuted">(необязательно)</span>
                  </label>
                  <textarea
                    id="knowledge-description"
                    className="input min-h-[72px] resize-y"
                    value={uploadDescription}
                    onChange={e => setUploadDescription(e.target.value)}
                    maxLength={MAX_DESCRIPTION_LENGTH}
                    placeholder="Например: практическая работа №3, вариант 2"
                    disabled={uploading}
                  />
                  <p className="-mt-1 text-right text-xs text-dark-textMuted">
                    {uploadDescription.length}/{MAX_DESCRIPTION_LENGTH}
                  </p>

                  <div
                    onDragOver={e => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={handleDrop}
                    className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                      dragging
                        ? 'border-primary-500 bg-primary-500/10'
                        : 'border-dark-border bg-dark-bg'
                    }`}
                  >
                    <p className="text-2xl" aria-hidden="true">📤</p>
                    <p className="mt-2 text-sm text-dark-text">
                      Перетащите файл сюда
                    </p>
                    <p className="mt-1 text-xs text-dark-textMuted">
                      или выберите на устройстве · до {formatFileSize(MAX_FILE_BYTES)}
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="sr-only"
                      onChange={handleInputChange}
                      disabled={uploading}
                      aria-label="Выбрать файл для загрузки"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      onClick={() => fileInputRef.current?.click()}
                      loading={uploading}
                    >
                      Выбрать файл
                    </Button>
                  </div>

                  {uploading && (
                    <div>
                      <div className="flex items-center justify-between text-xs text-dark-textMuted">
                        <span>Загрузка…</span>
                        <span>{uploadProgress ?? 0}%</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-dark-border">
                        <div
                          className="h-full rounded-full bg-primary-500 transition-all duration-150"
                          style={{ width: `${uploadProgress ?? 0}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {activeGroupStat && (
                    <p className="text-xs text-dark-textMuted">
                      В группе {activeGroupStat.key}: {activeGroupStat.fileCount} файлов ·{' '}
                      {formatFileSize(activeGroupStat.totalBytes)}
                    </p>
                  )}
                </CardContent>
              </Card>

              {quota && (
                <Card padding="sm">
                  <QuotaBar quota={quota} />
                </Card>
              )}
            </div>
          </div>
        </>
      )}

      {folderDialogOpen && (
        <Modal title="Новая папка" onClose={() => setFolderDialogOpen(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-dark-text" htmlFor="knowledge-folder-name">
                Название
              </label>
              <input
                id="knowledge-folder-name"
                className="input"
                value={folderName}
                onChange={e => setFolderName(e.target.value)}
                maxLength={80}
                placeholder="Например: Лабораторные работы"
                autoFocus
                disabled={creatingFolder}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-dark-text" htmlFor="knowledge-folder-description">
                Описание <span className="font-normal text-dark-textMuted">(необязательно)</span>
              </label>
              <textarea
                id="knowledge-folder-description"
                className="input min-h-[72px] resize-y"
                value={folderDescription}
                onChange={e => setFolderDescription(e.target.value)}
                maxLength={MAX_DESCRIPTION_LENGTH}
                placeholder="Что лежит в этой папке"
                disabled={creatingFolder}
              />
              <p className="mt-1 text-right text-xs text-dark-textMuted">
                {folderDescription.length}/{MAX_DESCRIPTION_LENGTH}
              </p>
            </div>

            {folderError && (
              <p className="text-sm text-red-400" role="alert">{folderError}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setFolderDialogOpen(false)}
                disabled={creatingFolder}
              >
                Отмена
              </Button>
              <Button onClick={() => void handleCreateFolder()} loading={creatingFolder}>
                Создать
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
