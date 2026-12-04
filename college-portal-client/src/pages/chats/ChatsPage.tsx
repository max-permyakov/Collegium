import { useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { matchPath } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avatarUrl, chatsApi, clubsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input, Textarea } from '../../components/ui/Input';
import { Avatar } from '../../components/ui/Avatar';
import { KebabMenu } from '../../components/ui/KebabMenu';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { itemTime, messagePreview } from '../../utils/chatPreview';
import { notifySuccess } from '../../utils/notify';
import { shortName } from '../../utils/names';
import type { ChatKind, ChatListItemDto, ChatUserDto } from '../../types/chats';
import { FunLoader } from '../../components/ambient/FunLoader';
import { CHATS } from '../../components/ambient/loadPhrases';
import { Nickname } from '../../components/profile/Nickname';
import type { ClubListDto, CreateClubDto } from '../../types';

const LIST_POLL_MS = 5000;
const CLUBS_POLL_MS = 20000;
const MAX_CLUB_NAME_LENGTH = 20;
const MAX_CLUB_DESCRIPTION_LENGTH = 200;
// Вкладка восстанавливается после переходов на /clubs/:id и обратно.
const TAB_STORAGE_KEY = 'chats-page:tab';

const emptyClubForm: CreateClubDto = {
  name: '',
  description: '',
  avatarDataUrl: null,
  isPrivate: false,
  joinByLink: false,
};

const SPECIAL_HINTS: Record<Exclude<ChatKind, 'Direct'>, string> = {
  Saved: 'Заметки и файлы только для вас',
  Support: 'Опишите проблему — мы поможем',
};

const SPECIAL_LABELS: Record<Exclude<ChatKind, 'Direct'>, string> = {
  Saved: 'Избранное',
  Support: 'Поддержка',
};

const SavedIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-4-7 4V5z" />
  </svg>
);

const SupportIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="9" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="3.5" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5l4 4M19 5l-4 4M5 19l4-4M19 19l-4-4" />
  </svg>
);

export function ChatsPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const [tab, setTabState] = useState<'chats' | 'clubs'>(() =>
    sessionStorage.getItem(TAB_STORAGE_KEY) === 'clubs' ? 'clubs' : 'chats',
  );
  const [showClubCreate, setShowClubCreate] = useState(false);
  const [clubForm, setClubForm] = useState<CreateClubDto>(emptyClubForm);
  const [clubError, setClubError] = useState('');

  // Открытый кружок в правой панели (роут /chats/club/:clubId).
  const clubChatMatch = matchPath({ path: '/chats/club/:clubId' }, location.pathname);
  const openClubId = clubChatMatch?.params.clubId ?? null;
  const agentOpen = Boolean(matchPath('/chats/agent', location.pathname));
  const paneOpened = Boolean(chatId) || Boolean(openClubId) || agentOpen;

  const setTab = (next: 'chats' | 'clubs') => {
    setTabState(next);
    sessionStorage.setItem(TAB_STORAGE_KEY, next);
    setSearchOpen(false);
    setQuery('');
    setShowClubCreate(false);
    setClubError('');
  };

  const listQuery = useQuery<ChatListItemDto[]>({
    queryKey: ['chats'],
    queryFn: async () => (await chatsApi.list()).data,
    refetchInterval: tab === 'chats' ? (paneOpened ? 20_000 : LIST_POLL_MS) : false,
  });

  const clubsQuery = useQuery<ClubListDto[]>({
    queryKey: ['clubs'],
    queryFn: async () => (await clubsApi.getClubs()).data,
    refetchInterval: tab === 'clubs' ? CLUBS_POLL_MS : false,
  });

  const searchQuery = useQuery({
    queryKey: ['chats', 'search', debouncedQuery],
    queryFn: async () => (await chatsApi.search(debouncedQuery)).data,
    enabled: searchOpen && tab === 'chats' && debouncedQuery.length > 0,
  });

  const clubSearchQuery = useQuery({
    queryKey: ['clubs', 'search', debouncedQuery],
    queryFn: async () => (await clubsApi.search(debouncedQuery)).data,
    enabled: searchOpen && tab === 'clubs' && debouncedQuery.length > 0,
  });

  const startChatMutation = useMutation({
    mutationFn: (otherUserId: string) => chatsApi.findOrCreate(otherUserId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      setSearchOpen(false);
      setQuery('');
      navigate(`/chats/${res.data.id}`);
    },
  });

  const openSpecialMutation = useMutation({
    mutationFn: (kind: Exclude<ChatKind, 'Direct'>) =>
      kind === 'Saved' ? chatsApi.openSaved() : chatsApi.openSupport(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      setSearchOpen(false);
      setQuery('');
      navigate(`/chats/${res.data.id}`);
    },
  });

  const pinMutation = useMutation({
    mutationFn: (payload: { id: string; pinned: boolean }) => chatsApi.pin(payload.id, payload.pinned),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chats'] }),
    onError: (err) => {
      const e = err as { response?: { data?: { message?: string } } };
      // Список подтянется к серверу при следующем опросе даже при ошибке.
      console.warn('Не удалось закрепить чат:', e.response?.data?.message ?? err);
      queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });

  const deleteChatMutation = useMutation({
    mutationFn: (id: string) => chatsApi.remove(id),
    onSuccess: (_d, id) => {
      queryClient.setQueryData<ChatListItemDto[]>(['chats'], (old) =>
        old ? old.filter((c) => c.id !== id) : old,
      );
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      if (chatId === id) navigate('/chats');
    },
    onError: (err) => {
      const e = err as { response?: { data?: { message?: string } } };
      console.warn('Не удалось удалить чат:', e.response?.data?.message ?? err);
      queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });

  const handlePin = (chat: ChatListItemDto) => pinMutation.mutate({ id: chat.id, pinned: !chat.isPinned });
  const handleDeleteChat = (chat: ChatListItemDto) => {
    if (confirm(`Удалить чат с «${chat.otherUser.displayName}» из вашего списка?`)) {
      deleteChatMutation.mutate(chat.id);
    }
  };

  const clubs = useMemo(() => {
    const list = clubsQuery.data ?? [];
    // Закреплённые сверху, остальные по алфавиту — как в списке чатов.
    return [...list].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.name.localeCompare(b.name, 'ru');
    });
  }, [clubsQuery.data]);

  const createClubMutation = useMutation({
    mutationFn: (data: CreateClubDto) => clubsApi.create(data),
    onSuccess: (res) => {
      notifySuccess('Группа создана');
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
      setShowClubCreate(false);
      setClubForm(emptyClubForm);
      navigate(`/chats/club/${res.data.id}`);
    },
    onError: (err) => {
      const e = err as { response?: { data?: { message?: string } } };
      setClubError(e.response?.data?.message || 'Не удалось создать группу');
    },
  });

  const handleCreateClub = (e: React.FormEvent) => {
    e.preventDefault();
    setClubError('');
    const name = clubForm.name.trim();
    if (!name) {
      setClubError('Введите название группы');
      return;
    }
    if (name.length > MAX_CLUB_NAME_LENGTH) {
      setClubError(`Название группы — не более ${MAX_CLUB_NAME_LENGTH} символов`);
      return;
    }
    if ((clubForm.description ?? '').trim().length > MAX_CLUB_DESCRIPTION_LENGTH) {
      setClubError(`Описание группы — не более ${MAX_CLUB_DESCRIPTION_LENGTH} символов`);
      return;
    }
    createClubMutation.mutate(clubForm);
  };

  const openClubCreate = () => {
    setClubForm(emptyClubForm);
    setClubError('');
    setShowClubCreate((open) => !open);
  };

  const chats = useMemo(() => listQuery.data ?? [], [listQuery.data]);
  const savedChat = chats.find((c) => c.kind === 'Saved');
  const supportChat = chats.find((c) => c.kind === 'Support');
  const directChats = chats.filter((c) => c.kind === 'Direct');
  const search = searchQuery.data;
  const clubSearch = clubSearchQuery.data;
  const hasQuery = debouncedQuery.length > 0;

  const openChat = (id: string) => {
    setSearchOpen(false);
    setQuery('');
    navigate(`/chats/${id}`);
  };

  /** Открывает чат и просит страницу прокрутить к найденному сообщению. */
  const openChatAtMessage = (id: string, messageId: number) => {
    setSearchOpen(false);
    setQuery('');
    navigate(`/chats/${id}?message=${messageId}`);
  };

  const openClub = (id: string) => {
    sessionStorage.setItem(TAB_STORAGE_KEY, 'clubs');
    setSearchOpen(false);
    setQuery('');
    navigate(`/chats/club/${id}`);
  };

  const openClubAtMessage = (id: string, messageId: string) => {
    sessionStorage.setItem(TAB_STORAGE_KEY, 'clubs');
    setSearchOpen(false);
    setQuery('');
    navigate(`/chats/club/${id}?message=${messageId}`);
  };

  const openSpecial = (kind: Exclude<ChatKind, 'Direct'>) => {
    const existing = kind === 'Saved' ? savedChat : supportChat;
    if (existing) openChat(existing.id);
    else openSpecialMutation.mutate(kind);
  };

  const toggleSearch = () => {
    setSearchOpen((open) => !open);
    setQuery('');
  };

  const renderSpecialRow = (kind: Exclude<ChatKind, 'Direct'>, chat: ChatListItemDto | undefined) => {
    const active = chat?.id === chatId;
    const preview = chat?.lastMessage ? messagePreview(chat.lastMessage, user?.id) : SPECIAL_HINTS[kind];
    const creating = openSpecialMutation.isPending && openSpecialMutation.variables === kind;

    return (
      <button
        key={kind}
        type="button"
        onClick={() => openSpecial(kind)}
        className={`w-full flex items-center gap-3 p-3 rounded-xl transition-colors text-left ${
          active ? 'bg-primary-500/15 border border-primary-500/30' : 'border border-transparent hover:bg-dark-border/60'
        }`}
      >
        <span
          className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${
            kind === 'Saved' ? 'bg-amber-500/15 text-amber-400' : 'bg-sky-500/15 text-sky-400'
          }`}
        >
          {kind === 'Saved' ? <SavedIcon className="w-5 h-5" /> : <SupportIcon className="w-5 h-5" />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-dark-text truncate">{SPECIAL_LABELS[kind]}</p>
          <p className="text-sm text-dark-textMuted truncate">{creating ? 'Открываем...' : preview}</p>
        </div>
      </button>
    );
  };

  // Левая панель — список чатов (на телефоне на всю ширину и высоту экрана).
  const chatList = (
    <div
      className={`flex flex-col min-w-0 min-h-0 overflow-hidden bg-dark-card -mx-4 sm:-mx-6 -mt-4 h-[calc(100dvh_-_3.5rem_-_env(safe-area-inset-bottom))] rounded-none border-0 lg:mx-0 lg:mb-0 lg:mt-0 lg:h-full lg:rounded-2xl lg:border lg:border-dark-border ${
        paneOpened ? 'hidden lg:flex' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-dark-border lg:pt-3">
        <div className="flex items-center gap-0.5 rounded-xl bg-dark-border/50 p-1" role="tablist" aria-label="Раздел чатов">
          {(['chats', 'clubs'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                tab === value
                  ? 'bg-dark-card text-dark-text shadow-sm'
                  : 'text-dark-textMuted hover:text-dark-text'
              }`}
            >
              {value === 'chats' ? 'Чаты' : 'Кружки'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleSearch}
            aria-label={searchOpen ? 'Закрыть поиск' : 'Поиск по сообщениям'}
            title="Поиск"
            className="p-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              {searchOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              )}
            </svg>
          </Button>
          {tab === 'clubs' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={openClubCreate}
              aria-label={showClubCreate ? 'Отменить создание группы' : 'Создать группу'}
              title="Создать группу"
              className="p-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                {showClubCreate ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v14M5 12h14" />
                )}
              </svg>
            </Button>
          )}
        </div>
      </div>

      {tab === 'chats' && searchOpen && (
        <div className="px-3 py-3 border-b border-dark-border space-y-3 max-h-[50%] overflow-y-auto overscroll-contain">
          <Input
            autoFocus
            label="Поиск"
            value={query}
            maxLength={200}
            placeholder="Имя или сообщение..."
            onChange={(e) => setQuery(e.target.value)}
          />
          {startChatMutation.isPending && <p className="text-sm text-dark-textMuted">Открываем чат...</p>}
          {startChatMutation.isError && <p className="text-sm text-red-400">Не удалось создать чат</p>}
          {hasQuery && searchQuery.isFetching && <p className="text-sm text-dark-textMuted">Поиск...</p>}
          {hasQuery && !searchQuery.isFetching && (
            <>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-dark-textMuted">Чаты</p>
                {search && search.chats.length > 0 ? (
                  search.chats.map((chat) => (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => openChat(chat.id)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-dark-border/60 transition-colors text-left"
                    >
                      <Avatar src={chat.otherUser.hasAvatar ? avatarUrl.user(chat.otherUser.id) : undefined} name={chat.otherUser.displayName} size="md" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm truncate">
                          <Nickname color={chat.otherUser.nicknameColor}>{chat.otherUser.displayName}</Nickname>
                        </p>
                        {chat.otherUser.studyGroupName && (
                          <p className="text-xs text-dark-textMuted truncate">{chat.otherUser.studyGroupName}</p>
                        )}
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-dark-textMuted">Ничего не найдено</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-dark-textMuted">Сообщения</p>
                {search && search.messages.length > 0 ? (
                  search.messages.map((hit) => (
                    <button
                      key={`${hit.chatId}:${hit.message.id}`}
                      type="button"
                      onClick={() => openChatAtMessage(hit.chatId, hit.message.id)}
                      className="w-full flex items-start gap-3 p-2 rounded-xl hover:bg-dark-border/60 transition-colors text-left"
                    >
                      {hit.chatKind === 'Saved' ? (
                        <span className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-amber-500/15 text-amber-400">
                          <SavedIcon className="w-4 h-4" />
                        </span>
                      ) : hit.chatKind === 'Support' ? (
                        <span className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-sky-500/15 text-sky-400">
                          <SupportIcon className="w-4 h-4" />
                        </span>
                      ) : (
                        <Avatar
                          src={hit.otherUser.hasAvatar ? avatarUrl.user(hit.otherUser.id) : undefined}
                          name={hit.otherUser.displayName}
                          size="sm"
                        />
                      )}
                      <span className="flex-1 min-w-0">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-dark-text truncate">
                            {hit.chatKind === 'Saved'
                              ? 'Избранное'
                              : hit.chatKind === 'Support'
                                ? 'Поддержка'
                                : hit.otherUser.displayName}
                          </span>
                          <span className="text-[11px] text-dark-textMuted shrink-0">{itemTime(hit.message.createdAt)}</span>
                        </span>
                        <span className="block text-sm text-dark-textMuted line-clamp-2 break-words">
                          {hit.message.text || hit.message.fileName || 'Вложение'}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-dark-textMuted">Ничего не найдено</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-dark-textMuted">Пользователи</p>
                {search && search.users.length > 0 ? (
                  search.users.reduce<ChatUserDto[]>((acc, u) => {
                    if (!acc.some((existing) => existing.id === u.id)) acc.push(u);
                    return acc;
                  }, []).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => startChatMutation.mutate(u.id)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-dark-border/60 transition-colors text-left"
                    >
                      <Avatar src={u.hasAvatar ? avatarUrl.user(u.id) : undefined} name={u.displayName} size="md" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm truncate">
                          <Nickname color={u.nicknameColor}>{u.displayName}</Nickname>
                        </p>
                        {u.studyGroupName && (
                          <p className="text-xs text-dark-textMuted truncate">{u.studyGroupName}</p>
                        )}
                      </div>
                      <span className="text-xs text-primary-400 shrink-0">Написать</span>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-dark-textMuted">Ничего не найдено</p>
                )}
              </div>
            </>
          )}
          {!hasQuery && (
            <p className="text-sm text-dark-textMuted">Введите имя пользователя или текст сообщения</p>
          )}
        </div>
      )}

      {tab === 'clubs' && searchOpen && (
        <div className="px-3 py-3 border-b border-dark-border space-y-3 max-h-[50%] overflow-y-auto overscroll-contain">
          <Input
            autoFocus
            label="Поиск"
            value={query}
            maxLength={200}
            placeholder="Название или сообщение..."
            onChange={(e) => setQuery(e.target.value)}
          />
          {hasQuery && clubSearchQuery.isFetching && <p className="text-sm text-dark-textMuted">Поиск...</p>}
          {hasQuery && !clubSearchQuery.isFetching && (
            <>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-dark-textMuted">Кружки</p>
                {clubSearch && clubSearch.clubs.length > 0 ? (
                  clubSearch.clubs.map((club) => (
                    <button
                      key={club.id}
                      type="button"
                      onClick={() => openClub(club.id)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-dark-border/60 transition-colors text-left"
                    >
                      <Avatar
                        src={club.hasAvatar ? avatarUrl.club(club.id) : undefined}
                        name={club.name}
                        size="md"
                        className="rounded-2xl"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-dark-text truncate">{club.name}</p>
                        {club.description && (
                          <p className="text-xs text-dark-textMuted line-clamp-1">{club.description}</p>
                        )}
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-dark-textMuted">Ничего не найдено</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-dark-textMuted">Сообщения</p>
                {clubSearch && clubSearch.messages.length > 0 ? (
                  clubSearch.messages.map((hit) => (
                    <button
                      key={`${hit.clubId}:${hit.message.id}`}
                      type="button"
                      onClick={() => openClubAtMessage(hit.clubId, hit.message.id)}
                      className="w-full flex items-start gap-3 p-2 rounded-xl hover:bg-dark-border/60 transition-colors text-left"
                    >
                      <Avatar
                        src={hit.hasAvatar ? avatarUrl.club(hit.clubId) : undefined}
                        name={hit.clubName}
                        size="sm"
                        className="rounded-2xl"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-dark-text truncate">{hit.clubName}</span>
                          <span className="text-[11px] text-dark-textMuted shrink-0">{itemTime(hit.message.createdAt)}</span>
                        </span>
                        <span className="block text-xs text-dark-textMuted truncate">{hit.message.userName}</span>
                        <span className="block text-sm text-dark-textMuted line-clamp-2 break-words">{hit.message.text}</span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-dark-textMuted">Ничего не найдено</p>
                )}
              </div>
            </>
          )}
          {!hasQuery && (
            <p className="text-sm text-dark-textMuted">Введите название кружка или текст сообщения</p>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1">
        {tab === 'chats' && (
          <>
            {listQuery.isLoading && <FunLoader compact pool={CHATS} label="Загрузка чатов" />}

            {!listQuery.isLoading && (
              <div className="space-y-1">
                {renderSpecialRow('Saved', savedChat)}
                {renderSpecialRow('Support', supportChat)}
                <Link to="/chats/agent" aria-current={agentOpen ? 'page' : undefined}
                  className={`flex items-center gap-3 p-3 rounded-xl hover:bg-dark-border/60 ${agentOpen ? 'bg-dark-border/60' : ''}`}>
                  <span aria-hidden="true" className="grid place-items-center w-10 h-10 rounded-full bg-primary-500/15">🧢</span>
                  <span><span className="block font-medium">Агент в кепке</span>
                    <span className="block text-xs text-dark-textMuted">Локальный ИИ-помощник</span></span>
                </Link>
              </div>
            )}

            {!listQuery.isLoading && directChats.length === 0 && !searchOpen && (
              <p className="text-sm text-dark-textMuted text-center py-6 px-3">
                Личных чатов пока нет. Найдите пользователя через поиск и напишите ему!
              </p>
            )}

            {directChats.map((chat: ChatListItemDto) => {
              const last = chat.lastMessage;
              const unread = chat.unreadCount;
              const active = chat.id === chatId;
              return (
                <div
                  key={chat.id}
                  className={`flex items-center gap-1 p-3 pr-1 rounded-xl transition-colors ${
                    active ? 'bg-primary-500/15 border border-primary-500/30' : 'border border-transparent hover:bg-dark-border/60'
                  }`}
                >
                  <Link
                    to={`/chats/${chat.id}`}
                    className="flex items-center gap-3 flex-1 min-w-0"
                  >
                    <Avatar src={chat.otherUser.hasAvatar ? avatarUrl.user(chat.otherUser.id) : undefined} name={chat.otherUser.displayName} size="md" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className={`text-sm truncate ${unread > 0 ? 'font-semibold' : 'font-medium'}`}>
                          <Nickname color={chat.otherUser.nicknameColor}>{chat.otherUser.displayName}</Nickname>
                        </p>
                        {last && <span className="text-xs text-dark-textMuted shrink-0">{itemTime(last.createdAt)}</span>}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-sm truncate ${unread > 0 ? 'text-dark-text font-medium' : 'text-dark-textMuted'}`}>
                          {messagePreview(last, user?.id) || 'Нет сообщений'}
                        </p>
                        {unread > 0 && (
                          <span className="flex-shrink-0 min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-primary-500 text-white text-[11px] font-semibold">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </div>
                    </div>
                    {chat.isPinned && (
                      <svg className="w-4 h-4 shrink-0 text-dark-textMuted mr-1" fill="currentColor" viewBox="0 0 24 24" aria-label="Закреплённый чат">
                        <title>Закреплён</title>
                        <path d="M16 3l5 5-2.5 1L15 12l-1 6-2-2-4.5 4.5L6 19l4.5-4.5-2-2 6-1L18 8z" />
                      </svg>
                    )}
                  </Link>
                  <KebabMenu
                    ariaLabel="Действия с чатом"
                    items={[
                      { label: chat.isPinned ? 'Открепить' : 'Закрепить', onClick: () => handlePin(chat) },
                      { label: 'Удалить чат', danger: true, onClick: () => handleDeleteChat(chat) },
                    ]}
                  />
                </div>
              );
            })}
          </>
        )}

        {tab === 'clubs' && (
          <>
            {showClubCreate && (
              <form
                onSubmit={handleCreateClub}
                className="mx-1 mt-1 p-4 rounded-xl border border-dark-border bg-dark-card/60 space-y-3"
              >
                <p className="text-sm font-semibold text-dark-text">Новая группа</p>
                <Input
                  autoFocus
                  label="Название"
                  value={clubForm.name}
                  maxLength={MAX_CLUB_NAME_LENGTH}
                  placeholder="Мастеры дота ту"
                  onChange={(e) => setClubForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
                <Textarea
                  label="Описание"
                  value={clubForm.description ?? ''}
                  maxLength={MAX_CLUB_DESCRIPTION_LENGTH}
                  rows={2}
                  placeholder="О группе"
                  onChange={(e) => setClubForm((f) => ({ ...f, description: e.target.value }))}
                />
                <div className="flex flex-col gap-1.5 text-sm text-dark-text">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={clubForm.isPrivate}
                      onChange={(e) => setClubForm((f) => ({ ...f, isPrivate: e.target.checked }))}
                    />
                    Приватная группа (видна только участникам)
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={clubForm.joinByLink}
                      onChange={(e) => setClubForm((f) => ({ ...f, joinByLink: e.target.checked }))}
                    />
                    Вступление по ссылке-приглашению
                  </label>
                </div>
                {clubError && <p className="text-sm text-red-400">{clubError}</p>}
                <div className="flex gap-2">
                  <Button type="submit" className="flex-1" loading={createClubMutation.isPending}>
                    Создать
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowClubCreate(false);
                      setClubForm(emptyClubForm);
                      setClubError('');
                    }}
                  >
                    Отмена
                  </Button>
                </div>
              </form>
            )}

            { clubsQuery.isLoading && <FunLoader compact pool={CHATS} label="Загрузка кружков" />}

            {!clubsQuery.isLoading && clubs.length === 0 && !showClubCreate && (
              <p className="text-sm text-dark-textMuted text-center py-6 px-3">
                Кружков пока нет. Нажмите «+» и создайте первый!
              </p>
            )}

            {clubs.map((club) => (
              <Link
                key={club.id}
                to={`/chats/club/${club.id}`}
                onClick={() => sessionStorage.setItem(TAB_STORAGE_KEY, 'clubs')}
                className={`flex items-center gap-3 p-3 rounded-xl transition-colors ${
                  openClubId === club.id
                    ? 'bg-primary-500/15 border border-primary-500/30'
                    : 'border border-transparent hover:bg-dark-border/60'
                }`}
              >
                <Avatar src={club.hasAvatar ? avatarUrl.club(club.id) : undefined} name={club.name} size="md" className="rounded-2xl" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-dark-text truncate">{club.name}</p>
                    {club.isPinned && (
                      <svg className="w-3.5 h-3.5 shrink-0 text-dark-textMuted" fill="currentColor" viewBox="0 0 24 24" aria-label="Закреплённый кружок">
                        <title>Закреплён</title>
                        <path d="M16 3l5 5-2.5 1L15 12l-1 6-2-2-4.5 4.5L6 19l4.5-4.5-2-2 6-1L18 8z" />
                      </svg>
                    )}
                  </div>
                  {club.description && (
                    <p className="text-xs text-dark-textMuted line-clamp-2 mt-0.5">{club.description}</p>
                  )}
                  <p className="text-xs text-dark-textMuted truncate mt-0.5">
                    Глава: {shortName(club.ownerName)} · {club.memberCount} участн.
                  </p>
                </div>
                {club.isMember && (
                  <span
                    className="w-2 h-2 rounded-full bg-primary-500 shrink-0"
                    title={club.isLeader ? 'Вы глава кружка' : 'Вы участник'}
                    aria-label={club.isLeader ? 'Вы глава кружка' : 'Вы участник'}
                  />
                )}
              </Link>
            ))}
          </>
        )}
      </div>
    </div>
  );

  // Правая панель — открытый чат (2/3 ширины) или подсказка «Открыть чат».
  // На телефоне переписка занимает весь экран (без «окна» с полями и рамкой).
  const chatPane = (
    <div
      className={`min-w-0 min-h-0 overflow-hidden bg-dark-card lg:col-span-2 lg:rounded-2xl lg:border lg:border-dark-border lg:bg-dark-card/40 ${
        paneOpened
          ? 'fixed inset-0 z-40 flex h-[100dvh] w-full flex-col lg:static lg:z-auto lg:h-full'
          : 'hidden lg:flex lg:h-full'
      }`}
    >
      {paneOpened ? (
        <Outlet />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6 py-10 m-3 rounded-xl border border-dashed border-dark-border">
          <svg className="w-10 h-10 text-dark-textMuted/50" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          <p className="text-dark-textMuted font-medium">{tab === 'clubs' ? 'Открыть кружок' : 'Открыть чат'}</p>
          <p className="text-xs text-dark-textMuted/70">
            {tab === 'clubs'
              ? 'Выберите кружок слева — откроется его чат'
              : 'Выберите чат слева или найдите пользователя через поиск'}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-3 lg:gap-4 lg:h-[calc(100dvh-2rem)]">
      {chatList}
      {chatPane}
    </div>
  );
}
