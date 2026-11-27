import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { avatarUrl, clubsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Textarea } from '../../components/ui/Input';
import { Avatar } from '../../components/ui/Avatar';
import { KebabMenu } from '../../components/ui/KebabMenu';
import { Modal } from '../../components/ui/Modal';
import { Lightbox } from '../../components/ui/Lightbox';
import {
  CLUB_INFO_TABS,
  InfoLinkList,
  InfoLoading,
  InfoTabBar,
  type InfoItem,
  type InfoItemActions,
  type InfoTabId,
} from '../../components/chat/InfoPanel';
import { MessageSearchList, type MessageSearchHit } from '../../components/chat/MessageSearchList';
import { useLongPressMenu } from '../../hooks/useLongPressMenu';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { formatMoscowDateTime } from '../../utils/datetime';
import { extractLinks } from '../../utils/links';
import { notifyFailure, notifySuccess } from '../../utils/notify';
import { shortName } from '../../utils/names';
import { fileToAvatarDataUrl } from '../../utils/image';
import { useChatBackground } from '../../hooks/useChatBackground';
import { ChatBackground } from '../../components/chat/ChatBackground';
import type { ClubDetailDto, ClubMessageDto, UpdateClubDto } from '../../types';
import { FunLoader } from '../../components/ambient/FunLoader';
import { CHATS } from '../../components/ambient/loadPhrases';
import { Nickname } from '../../components/profile/Nickname';

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
const MAX_CLUB_NAME_LENGTH = 20;
const MAX_CLUB_DESCRIPTION_LENGTH = 200;
const MAX_MESSAGE_LENGTH = 1000;
const MESSAGE_PAGE_SIZE = 100;

const getError = (err: unknown) => {
  const e = err as { response?: { data?: { message?: string } } };
  return e.response?.data?.message || 'Произошла ошибка';
};

const formatDateTime = (value: string) =>
  formatMoscowDateTime(value, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const toForm = (club: ClubDetailDto): UpdateClubDto => ({
  name: club.name,
  description: club.description ?? '',
  avatarDataUrl: club.avatarDataUrl ?? null,
  isPrivate: club.isPrivate,
  joinByLink: club.joinByLink,
});

interface MessageRowProps {
  message: ClubMessageDto;
  /** Avatar resolved from the club member list (messages no longer carry it). */
  avatar?: string;
  canManage: boolean;
  currentUserId?: string;
  /** Подсветка сообщения, к которому перешли из поиска или вкладки «Ссылки». */
  highlighted?: boolean;
  onDelete: (messageId: string) => void;
  onEdit: (messageId: string, text: string) => void;
  onAvatarClick: (src: string) => void;
}

const MessageRow = memo(function MessageRow({
  message,
  avatar,
  canManage,
  currentUserId,
  highlighted,
  onDelete,
  onEdit,
  onAvatarClick,
}: MessageRowProps) {
  const canManageMessage = canManage || message.userId === currentUserId;
  const { menuRef, longPressHandlers } = useLongPressMenu();
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(message.text);

  const startEdit = () => {
    setEditText(message.text);
    setEditing(true);
  };

  const saveEdit = () => {
    const text = editText.trim();
    if (!text || text === message.text) {
      setEditing(false);
      return;
    }
    onEdit(message.id, text);
    setEditing(false);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      notifySuccess('Текст скопирован');
    } catch (err) {
      notifyFailure(err, 'Не удалось скопировать текст');
    }
  };

  return (
    <div
      data-message-id={message.id}
      className={`flex items-start gap-2 group rounded-xl transition-colors ${
        highlighted ? 'bg-amber-400/10 ring-1 ring-amber-400/50 px-2 -mx-2' : ''
      }`}
    >
      <Avatar
        src={avatar}
        name={message.userName}
        size="sm"
        onImageClick={() => avatar && onAvatarClick(avatar)}
      />
      <div className="flex-1 min-w-0" {...(editing ? {} : longPressHandlers)}>
        <div className="flex flex-wrap items-center gap-x-2">
          <Link to={`/users/${message.userId}`} className="text-sm font-medium hover:text-primary-400">
            <Nickname color={message.userNicknameColor}>{shortName(message.userName)}</Nickname>
          </Link>
          <span className="text-xs text-dark-textMuted">
            {formatDateTime(message.createdAt)}{message.updatedAt && ' (изм.)'}
          </span>
          <KebabMenu
            ref={menuRef}
            align="start"
            ariaLabel="Действия с сообщением"
            items={[
              { label: 'Скопировать', onClick: () => void copyText() },
              ...(canManageMessage
                ? [
                    { label: 'Редактировать', onClick: startEdit },
                    { label: 'Удалить', danger: true, onClick: () => { if (confirm('Удалить сообщение?')) onDelete(message.id); } },
                  ]
                : []),
            ]}
          />
        </div>
        {editing ? (
          <div className="mt-1 space-y-2">
            <textarea
              className="input h-20 resize-none text-sm"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              autoFocus
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveEdit} disabled={!editText.trim()}>Сохранить</Button>
              <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>Отмена</Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-dark-text whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
        )}
      </div>
    </div>
  );
});

/**
 * Чат кружка в правой панели вкладки «Кружки» — выглядит как обычный чат:
 * слева список кружков, справа шапка + лента сообщений + композер.
 * Управление группой — через меню в шапке и модальное окно.
 */
export function ClubDetailPage() {
  const { clubId } = useParams<{ clubId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const invite = searchParams.get('invite') ?? undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const chatBg = useChatBackground({ enabled: Boolean(user) });

  const [error, setError] = useState('');
  const [messageText, setMessageText] = useState('');
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<InfoTabId>('profile');
  /** Сообщение, к которому нужно прокрутить ленту после загрузки окна. */
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  /** Поиск по сообщениям открытого кружка (отдельно от глобального поиска). */
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebouncedValue(searchQuery.trim(), 300);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<UpdateClubDto | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [hasOlder, setHasOlder] = useState(true);
  const [olderLoading, setOlderLoading] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const pendingPrependRef = useRef<{ prevHeight: number; prevTop: number } | null>(null);
  const sendingRef = useRef(false);
  const sendQueueRef = useRef<string[]>([]);
  const deleteMessageRef = useRef<(messageId: string) => void>(() => {});
  const editMessageRef = useRef<(messageId: string, text: string) => void>(() => {});

  const { data: club, isLoading, error: loadError } = useQuery<ClubDetailDto>({
    queryKey: ['club', clubId, invite],
    queryFn: async () => (await clubsApi.getClub(clubId!, invite)).data,
    enabled: Boolean(clubId),
    retry: false,
  });

  const canSeeChat = Boolean(club && (club.isMember || club.canManage));

  /** Club messages no longer embed avatars; resolve them from the member list. */
  const memberAvatars = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of club?.members ?? []) {
      if (member.hasAvatar) map.set(member.userId, avatarUrl.user(member.userId));
    }
    return map;
  }, [club?.members]);

  const { data: messages } = useQuery<ClubMessageDto[]>({
    queryKey: ['club-messages', clubId],
    queryFn: async () => {
      const cached = queryClient.getQueryData<ClubMessageDto[]>(['club-messages', clubId]);
      if (!cached || cached.length === 0) {
        const res = await clubsApi.getMessages(clubId!, { latest: MESSAGE_PAGE_SIZE });
        setHasOlder(res.data.length >= MESSAGE_PAGE_SIZE);
        if (!cached) return res.data;
        const ids = new Set(cached.map((m) => m.id));
        return [...cached, ...res.data.filter((m) => !ids.has(m.id))];
      }
      const cursor = cached[cached.length - 1];
      const res = await clubsApi.getMessages(clubId!, { after: cursor.createdAt, limit: MESSAGE_PAGE_SIZE });
      const current = queryClient.getQueryData<ClubMessageDto[]>(['club-messages', clubId]) ?? cached;
      const ids = new Set(current.map((m) => m.id));
      return [...current, ...res.data.filter((m) => !ids.has(m.id))];
    },
    enabled: Boolean(clubId) && canSeeChat,
    refetchInterval: canSeeChat ? 5000 : false,
  });

  const linksQuery = useQuery<ClubMessageDto[]>({
    queryKey: ['club-links', clubId],
    queryFn: async () => (await clubsApi.getLinks(clubId!, 300)).data,
    enabled: infoOpen && infoTab === 'links' && canSeeChat,
    staleTime: 30_000,
  });

  /** Поиск по этому кружку: сервер фильтрует только сообщения открытой группы. */
  const messageSearchQuery = useQuery<ClubMessageDto[]>({
    queryKey: ['club-message-search', clubId, debouncedSearchQuery],
    queryFn: async () => (await clubsApi.searchMessages(clubId!, debouncedSearchQuery)).data,
    enabled: searchOpen && Boolean(clubId) && canSeeChat && debouncedSearchQuery.length > 0,
    staleTime: 15_000,
  });

  const searchHits = useMemo<MessageSearchHit[]>(
    () =>
      (messageSearchQuery.data ?? []).map((message) => ({
        key: message.id,
        author: message.userId === user?.id ? 'Вы' : shortName(message.userName),
        text: message.text,
        createdAt: message.createdAt,
      })),
    [messageSearchQuery.data, user?.id],
  );

  const linkItems = useMemo<InfoItem[]>(
    () =>
      (linksQuery.data ?? []).flatMap((message) =>
        extractLinks(message.text).map((url, index) => ({
          key: `${message.id}:${index}`,
          messageId: message.id,
          kind: 'link' as const,
          url,
          title: shortName(message.userName),
          createdAt: message.createdAt,
          text: message.text,
        })),
      ),
    [linksQuery.data],
  );

  /**
   * Переход к сообщению из поиска или вкладки «Ссылки»: подгружаем окно
   * вокруг него и прокручиваем ленту к нужной строке.
   */
  const jumpToMessage = useCallback(async (messageId: string) => {
    if (!clubId) return;
    setInfoOpen(false);
    setHighlightId(null);
    isAtBottomRef.current = false;

    // Сообщение уже в ленте — достаточно прокрутки, без перезагрузки окна.
    const cached = queryClient.getQueryData<ClubMessageDto[]>(['club-messages', clubId]) ?? [];
    if (cached.some((m) => m.id === messageId)) {
      setPendingJumpId(messageId);
      return;
    }

    setPendingJumpId(messageId);

    try {
      const around = (await clubsApi.getMessages(clubId, { around: messageId, limit: MESSAGE_PAGE_SIZE })).data;
      const anchor = around.find((m) => m.id === messageId);

      // Сообщение могли удалить, пока пользователь шёл из поиска: не затираем
      // загруженную ленту пустым окном.
      if (!anchor) {
        setPendingJumpId(null);
        setError('Сообщение не найдено');
        return;
      }

      const after = (await clubsApi.getMessages(clubId, { after: anchor.createdAt, limit: MESSAGE_PAGE_SIZE })).data;

      queryClient.setQueryData<ClubMessageDto[]>(['club-messages', clubId], () => {
        const map = new Map<string, ClubMessageDto>();
        for (const m of around) map.set(m.id, m);
        for (const m of after) map.set(m.id, m);
        return [...map.values()];
      });
    } catch (err) {
      setPendingJumpId(null);
      setError(getError(err));
    }
  }, [clubId, queryClient]);

  useEffect(() => {
    if (!pendingJumpId) return;
    const container = chatContainerRef.current;
    const target = container?.querySelector<HTMLElement>(`[data-message-id="${pendingJumpId}"]`);
    if (!target) return;

    target.scrollIntoView({ block: 'center' });
    isAtBottomRef.current = false;
    setPendingJumpId(null);
    setHighlightId(pendingJumpId);
  }, [pendingJumpId, messages]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  // Переход из поиска: /chats/club/{id}?message={id}. Параметр убираем из
  // адреса, сохраняя приглашение.
  const jumpedParamRef = useRef<string | null>(null);
  useEffect(() => {
    const raw = searchParams.get('message');
    if (!raw || !clubId || !club) return;
    if (jumpedParamRef.current === raw) return;

    jumpedParamRef.current = raw;
    void jumpToMessage(raw);

    const next = new URLSearchParams(searchParams);
    next.delete('message');
    setSearchParams(next, { replace: true });
  }, [searchParams, clubId, club, jumpToMessage, setSearchParams]);

  const linkActions: InfoItemActions = {
    onJump: (item) => {
      void jumpToMessage(item.messageId);
    },
    onCopyLink: async (item) => {
      if (!item.url) return;
      try {
        await navigator.clipboard.writeText(item.url);
        notifySuccess('Ссылка скопирована');
      } catch (err) {
        notifyFailure(err, 'Не удалось скопировать ссылку');
      }
    },
  };

  const openInfo = (tab: InfoTabId = 'profile') => {
    setInfoTab(tab);
    setInfoOpen(true);
    setSearchOpen(false);
    setSearchQuery('');
  };

  const openSearch = () => {
    setInfoOpen(false);
    setSearchQuery('');
    setSearchOpen(true);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
  };

  const handleSearchPick = (hit: MessageSearchHit) => {
    closeSearch();
    void jumpToMessage(hit.key);
  };

  useEffect(() => {
    if (club) setForm(toForm(club));
  }, [club]);

  // Смена кружка: закрываем поиск, чтобы запрос не утёк в другую группу.
  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setHighlightId(null);
    setPendingJumpId(null);
  }, [clubId]);

  const invalidateClub = () => {
    queryClient.invalidateQueries({ queryKey: ['club', clubId] });
    queryClient.invalidateQueries({ queryKey: ['clubs'] });
  };
  const appendMessage = (message: ClubMessageDto) => {
    queryClient.setQueryData<ClubMessageDto[]>(['club-messages', clubId], (old) => {
      if (!old) return [message];
      if (old.some((m) => m.id === message.id)) return old;
      return [...old, message];
    });
  };

  const removeMessageFromCache = (messageId: string) => {
    queryClient.setQueryData<ClubMessageDto[]>(['club-messages', clubId], (old) =>
      old ? old.filter((m) => m.id !== messageId) : old
    );
  };

  const joinMutation = useMutation({
    mutationFn: () => clubsApi.join(clubId!, invite),
    onSuccess: () => {
      notifySuccess('Вы вступили в группу');
      invalidateClub();
    },
    onError: (err) => setError(getError(err)),
  });

  const leaveMutation = useMutation({
    mutationFn: () => clubsApi.leave(clubId!),
    onSuccess: () => {
      notifySuccess('Вы покинули группу');
      invalidateClub();
      queryClient.invalidateQueries({ queryKey: ['club-messages', clubId] });
    },
    onError: (err) => setError(getError(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (data: UpdateClubDto) => clubsApi.update(clubId!, data),
    onSuccess: () => {
      notifySuccess('Изменения сохранены');
      invalidateClub();
      setEditing(false);
    },
    onError: (err) => setError(getError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => clubsApi.delete(clubId!),
    onSuccess: () => {
      notifySuccess('Группа удалена');
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
      sessionStorage.setItem('chats-page:tab', 'clubs');
      navigate('/chats');
    },
    onError: (err) => setError(getError(err)),
  });

  const leaderMutation = useMutation({
    mutationFn: ({ userId, isLeader }: { userId: string; isLeader: boolean }) => clubsApi.setLeader(clubId!, userId, isLeader),
    onSuccess: () => {
      notifySuccess('Права участника обновлены');
      invalidateClub();
    },
    onError: (err) => setError(getError(err)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => clubsApi.removeMember(clubId!, userId),
    onSuccess: () => {
      notifySuccess('Участник удалён из группы');
      invalidateClub();
    },
    onError: (err) => setError(getError(err)),
  });

  const postMutation = useMutation({
    mutationFn: (text: string) => clubsApi.postMessage(clubId!, text),
    onSuccess: (res) => {
      sendingRef.current = false;
      appendMessage(res.data);
      isAtBottomRef.current = true;
      drainQueue();
    },
    onError: (err) => {
      sendingRef.current = false;
      setError(getError(err));
      drainQueue();
    },
  });

  const deleteMessageMutation = useMutation({
    mutationFn: (messageId: string) => clubsApi.deleteMessage(messageId),
    onSuccess: (_data, messageId) => {
      notifySuccess('Сообщение удалено');
      removeMessageFromCache(messageId);
    },
    onError: (err) => setError(getError(err)),
  });

  const editMessageMutation = useMutation({
    mutationFn: ({ messageId, text }: { messageId: string; text: string }) => clubsApi.updateMessage(messageId, text),
    onSuccess: (res) => {
      notifySuccess('Сообщение изменено');
      queryClient.setQueryData<ClubMessageDto[]>(['club-messages', clubId], (old) =>
        old ? old.map((m) => (m.id === res.data.id ? res.data : m)) : old
      );
    },
    onError: (err) => setError(getError(err)),
  });

  const pinMutation = useMutation({
    mutationFn: (isPinned: boolean) => clubsApi.setPinned(clubId!, isPinned),
    onSuccess: (_data, isPinned) => {
      notifySuccess(isPinned ? 'Группа закреплена' : 'Группа откреплена');
      invalidateClub();
    },
    onError: (err) => setError(getError(err)),
  });

  const drainQueue = () => {
    if (sendingRef.current) return;
    const next = sendQueueRef.current.shift();
    setQueuedCount(sendQueueRef.current.length);
    if (next !== undefined) {
      sendingRef.current = true;
      postMutation.mutate(next);
    }
  };

  const sendText = (text: string) => {
    if (!text) return;
    sendQueueRef.current.push(text);
    setQueuedCount(sendQueueRef.current.length);
    if (!sendingRef.current) drainQueue();
  };

  useEffect(() => {
    deleteMessageRef.current = (messageId: string) => deleteMessageMutation.mutate(messageId);
  }, [deleteMessageMutation]);

  useEffect(() => {
    editMessageRef.current = (messageId: string, text: string) => editMessageMutation.mutate({ messageId, text });
  }, [editMessageMutation]);

  const handleDeleteMessage = useCallback((messageId: string) => deleteMessageRef.current(messageId), []);
  const handleEditMessage = useCallback((messageId: string, text: string) => {
    editMessageRef.current(messageId, text);
  }, []);
  const handleAvatarClick = useCallback((src: string) => setPreviewImage(src), []);

  const loadOlder = async () => {
    if (olderLoading) return;
    const current = queryClient.getQueryData<ClubMessageDto[]>(['club-messages', clubId]);
    if (!current || current.length === 0) return;

    setOlderLoading(true);
    try {
      const oldest = current[0];
      const res = await clubsApi.getMessages(clubId!, { before: oldest.createdAt, limit: MESSAGE_PAGE_SIZE });
      const ids = new Set(current.map((m) => m.id));
      const added = res.data.filter((m) => !ids.has(m.id));
      if (res.data.length < MESSAGE_PAGE_SIZE) setHasOlder(false);
      if (added.length === 0) return;

      const el = chatContainerRef.current;
      pendingPrependRef.current = { prevHeight: el?.scrollHeight ?? 0, prevTop: el?.scrollTop ?? 0 };
      queryClient.setQueryData<ClubMessageDto[]>(['club-messages', clubId], (old) => {
        if (!old) return old;
        const oldIds = new Set(old.map((m) => m.id));
        const toAdd = added.filter((m) => !oldIds.has(m.id));
        return toAdd.length > 0 ? [...toAdd, ...old] : old;
      });
    } catch (err) {
      setError(getError(err));
    } finally {
      setOlderLoading(false);
    }
  };

  useEffect(() => {
    const el = chatContainerRef.current;
    if (el && isAtBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages?.length]);

  useLayoutEffect(() => {
    const pending = pendingPrependRef.current;
    const el = chatContainerRef.current;
    if (!pending || !el) return;
    pendingPrependRef.current = null;
    el.scrollTop = el.scrollHeight - pending.prevHeight + pending.prevTop;
  }, [messages]);

  // Автовысота композера — как в обычном чате: считается прямо в onChange.

  /** Возврат к списку кружков той же вкладки. */
  const goBack = () => {
    sessionStorage.setItem('chats-page:tab', 'clubs');
    navigate('/chats');
  };

  const inviteLink = useMemo(() => {
    if (!club?.inviteToken) return '';
    return `${window.location.origin}/chats/club/${club.id}?invite=${club.inviteToken}`;
  }, [club?.id, club?.inviteToken]);

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      notifySuccess('Ссылка скопирована');
    } catch {
      notifySuccess('Не удалось скопировать ссылку');
    }
  };

  const saveEdits = () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      setError('Введите название группы');
      return;
    }
    if (name.length > MAX_CLUB_NAME_LENGTH) {
      setError(`Название группы — не более ${MAX_CLUB_NAME_LENGTH} символов`);
      return;
    }
    if ((form.description ?? '').trim().length > MAX_CLUB_DESCRIPTION_LENGTH) {
      setError(`Описание группы — не более ${MAX_CLUB_DESCRIPTION_LENGTH} символов`);
      return;
    }
    updateMutation.mutate({ ...form, name });
  };

  if (isLoading) return <FunLoader pool={CHATS} label="Загрузка кружка" />;

  if (loadError || !club) {
    return (
      <div className="flex flex-col h-full space-y-4 p-3 lg:p-0">
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={goBack}
          aria-label="К списку кружков"
        >
          ←
        </Button>
        <div className="p-8 text-center text-dark-textMuted rounded-xl border border-dark-border bg-dark-card">
          Группа не найдена или доступ закрыт
        </div>
      </div>
    );
  }

  const headerSubtitle = [
    `Глава: ${shortName(club.ownerName)}`,
    `${club.memberCount} участн.`,
  ].join(' · ');

  return (
    <div className="flex flex-col h-full min-w-0 min-h-0 overflow-hidden p-0 lg:p-3 xl:p-4 relative">
      {/* Шапка: назад, фото и название группы, меню управления */}
      <div className="flex items-center gap-3 border-b border-dark-border px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:px-0 lg:pt-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={goBack}
          aria-label="К списку кружков"
          className="p-2"
        >
          ←
        </Button>
        {searchOpen ? (
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <input
              autoFocus
              type="search"
              value={searchQuery}
              maxLength={200}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeSearch();
              }}
              placeholder="Поиск в кружке"
              aria-label="Поиск в кружке"
              className="input !px-3 !py-1.5 text-sm"
            />
            <Button
              variant="ghost"
              size="sm"
              className="p-2 shrink-0"
              onClick={closeSearch}
              aria-label="Закрыть поиск"
              title="Закрыть поиск"
            >
              ✕
            </Button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => openInfo()}
              className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-80 transition-opacity text-left"
              aria-label="Информация о группе"
            >
              <Avatar
                src={club.avatarDataUrl || undefined}
                name={club.name}
                size="md"
                className="rounded-2xl"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-sm font-semibold text-dark-text truncate">{club.name}</p>
                  {club.isPinned && (
                    <svg className="w-3.5 h-3.5 shrink-0 text-dark-textMuted" fill="currentColor" viewBox="0 0 24 24" aria-label="Закреплённый кружок">
                      <title>Закреплён</title>
                      <path d="M16 3l5 5-2.5 1L15 12l-1 6-2-2-4.5 4.5L6 19l4.5-4.5-2-2 6-1L18 8z" />
                    </svg>
                  )}
                </div>
                <p className="text-xs text-dark-textMuted truncate">{headerSubtitle}</p>
              </div>
            </button>
            {!club.isMember && club.canJoin && (
              <Button size="sm" variant="secondary" loading={joinMutation.isPending} onClick={() => joinMutation.mutate()}>
                Вступить
              </Button>
            )}
            {canSeeChat && (
              <Button
                variant="ghost"
                size="sm"
                className="p-2 shrink-0"
                onClick={openSearch}
                aria-label="Поиск в кружке"
                title="Поиск в кружке"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </Button>
            )}
            <KebabMenu
              ariaLabel="Меню группы"
              items={[
                { label: 'Информация', onClick: () => openInfo() },
                ...(inviteLink ? [{ label: 'Скопировать ссылку-приглашение', onClick: () => void copyInvite() }] : []),
                ...(club.isMember && club.ownerId !== user?.id
                  ? [{ label: 'Покинуть группу', onClick: () => leaveMutation.mutate() }]
                  : []),
                ...(club.canManage
                  ? [
                      { label: 'Редактировать', onClick: () => { setForm(toForm(club)); setEditing(true); } },
                      { label: club.isPinned ? 'Открепить сверху' : 'Закрепить сверху', onClick: () => pinMutation.mutate(!club.isPinned) },
                    ]
                  : []),
                ...((club.ownerId === user?.id || user?.role === 'Admin')
                  ? [{ label: 'Удалить группу', danger: true, onClick: () => { if (confirm('Удалить группу со всеми сообщениями?')) deleteMutation.mutate(); } }]
                  : []),
              ]}
            />
          </>
        )}
      </div>

      {/* Поиск по сообщениям открытого кружка */}
      {searchOpen && canSeeChat && (
        <div className="max-h-[45%] overflow-y-auto overscroll-contain border-b border-dark-border bg-dark-card/40 px-1 py-2">
          <MessageSearchList
            hits={searchHits}
            query={searchQuery}
            loading={messageSearchQuery.isFetching || debouncedSearchQuery !== searchQuery.trim()}
            onPick={handleSearchPick}
            emptyText="В этом кружке ничего не найдено"
          />
        </div>
      )}

      {/* Неявные ошибки, связанные с чатом (права, сеть) */}
      {error && (
        <div className="mx-3 mt-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between lg:mx-0">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => setError('')}>✕</Button>
        </div>
      )}

      {canSeeChat ? (
        <>
          {/* Лента сообщений на всю высоту панели */}
          <div className="relative flex-1 min-h-0">
            {chatBg.active && (
              <ChatBackground
                effect={chatBg.data?.effect}
                tint={chatBg.data?.tint}
                brightness={chatBg.data?.brightness}
                speed={chatBg.data?.speed}
                opacity={chatBg.data?.opacity}
                imageUrl={chatBg.imageUrl}
              />
            )}
            <div
              ref={chatContainerRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
              }}
              className="absolute inset-0 overflow-y-auto overscroll-contain space-y-3 px-3 pt-3 lg:px-0 lg:pr-1"
            >
              {hasOlder && (messages?.length ?? 0) >= MESSAGE_PAGE_SIZE && (
                <div className="text-center pb-1">
                  <Button variant="ghost" size="sm" loading={olderLoading} onClick={loadOlder}>
                    Показать более ранние сообщения
                  </Button>
                </div>
              )}
              {messages && messages.length > 0 ? (
                messages.map((m) => (
                  <MessageRow
                    key={m.id}
                    message={m}
                    avatar={memberAvatars.get(m.userId)}
                    canManage={club.canManage}
                    currentUserId={user?.id}
                    highlighted={m.id === highlightId}
                    onDelete={handleDeleteMessage}
                    onEdit={handleEditMessage}
                    onAvatarClick={handleAvatarClick}
                  />
                ))
              ) : (
                <p className="text-sm text-dark-textMuted text-center py-10 px-4">
                  Сообщений пока нет. Напишите первым!
                </p>
              )}
            </div>
          </div>

          {/* Композер как в обычном чате */}
          <div className="mt-3 border-t border-dark-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:px-0 lg:pb-0">
            {club.isMember ? (
              <>
                <div className="flex items-end gap-2">
                  <textarea
                    ref={composerTextareaRef}
                    rows={1}
                    value={messageText}
                    className="input min-h-[2.5rem] max-h-32 h-10 py-2 resize-none flex-1 min-w-0"
                    placeholder="Написать сообщение..."
                    maxLength={MAX_MESSAGE_LENGTH}
                    onChange={(e) => {
                      setMessageText(e.target.value);
                      const el = e.target;
                      el.style.height = 'auto';
                      el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        const text = messageText.trim();
                        if (text) {
                          setMessageText('');
                          sendText(text);
                        }
                      }
                    }}
                  />
                  <Button
                    className="shrink-0"
                    loading={postMutation.isPending || queuedCount > 0}
                    disabled={!messageText.trim()}
                    onClick={() => {
                      const text = messageText.trim();
                      if (text) {
                        setMessageText('');
                        sendText(text);
                      }
                    }}
                    aria-label="Отправить"
                  >
                    ➤
                  </Button>
                </div>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <span className="text-xs text-dark-textMuted min-w-0 truncate">
                    {messageText.length}/{MAX_MESSAGE_LENGTH}
                    {queuedCount > 0 && ` · в очереди: ${queuedCount}`}
                   
                  </span>
                  
                </div>
              </>
            ) : (
              <p className="text-xs text-dark-textMuted text-center py-1">
                {club.canJoin
                  ? 'Вступите в группу, чтобы написать сообщение.'
                  : 'Писать могут только участники группы — вступление по приглашению главы.'}
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6 py-10 m-3 rounded-xl border border-dashed border-dark-border">
          <Avatar src={club.avatarDataUrl || undefined} name={club.name} size="xl" className="rounded-2xl" />
          <p className="font-medium text-dark-text">{club.name}</p>
          {club.description && <p className="text-sm text-dark-textMuted max-w-sm">{club.description}</p>}
          {club.canJoin ? (
            <Button loading={joinMutation.isPending} onClick={() => joinMutation.mutate()}>Вступить и читать чат</Button>
          ) : (
            <Badge variant="warning">Чат доступен участникам · вступление по приглашению главы</Badge>
          )}
        </div>
      )}

      {/* Информация, участники и ссылки */}
      {infoOpen && (
        <Modal title="О группе" onClose={() => setInfoOpen(false)} wide>
          <div className="space-y-4">
            <InfoTabBar tabs={CLUB_INFO_TABS} active={infoTab} onChange={setInfoTab} />

            {infoTab === 'links' ? (
              linksQuery.isLoading ? (
                <InfoLoading />
              ) : (
                <InfoLinkList items={linkItems} actions={linkActions} />
              )
            ) : (
              <>
                <div className="flex items-start gap-4">
                  <Avatar
                    src={club.avatarDataUrl || undefined}
                    name={club.name}
                    size="xl"
                    className="rounded-2xl w-20 h-20"
                    onImageClick={() => club.avatarDataUrl && setPreviewImage(club.avatarDataUrl)}
                  />
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-lg font-bold text-dark-text">{club.name}</p>
                      <Badge variant={club.isPrivate ? 'warning' : 'success'}>{club.isPrivate ? 'Приватная' : 'Публичная'}</Badge>
                      {club.joinByLink && <Badge variant="info">По ссылке</Badge>}
                    </div>
                    <p className="text-sm text-dark-textMuted">
                      Глава: <Link to={`/users/${club.ownerId}`} className="text-dark-text hover:text-primary-400">{shortName(club.ownerName)}</Link>
                    </p>
                    {club.description && <p className="text-sm text-dark-text whitespace-pre-wrap break-words">{club.description}</p>}
                  </div>
                </div>

                <div className="border-t border-dark-border pt-3">
                  <p className="text-sm font-semibold text-dark-text mb-2">Участники ({club.memberCount})</p>
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {club.members.map((m) => (
                      <div key={m.userId} className="flex items-center gap-3">
                        <Avatar
                          src={m.hasAvatar ? avatarUrl.user(m.userId) : undefined}
                          name={m.displayName}
                          size="sm"
                          onImageClick={() => m.hasAvatar && setPreviewImage(avatarUrl.user(m.userId))}
                        />
                        <div className="flex-1 min-w-0">
                          <Link to={`/users/${m.userId}`} className="block text-sm truncate hover:text-primary-400">
                            <Nickname color={m.nicknameColor}>{shortName(m.displayName)}</Nickname>
                          </Link>
                          {m.isLeader && <span className="text-xs text-primary-400">Глава</span>}
                        </div>
                        {club.canManage && m.userId !== club.ownerId && (
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={leaderMutation.isPending}
                              onClick={() => leaderMutation.mutate({ userId: m.userId, isLeader: !m.isLeader })}
                            >
                              {m.isLeader ? 'Снять главу' : 'Сделать главой'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-400"
                              onClick={() => removeMemberMutation.mutate(m.userId)}
                            >
                              ✕
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {inviteLink && (
                  <div className="flex gap-2">
                    <Input value={inviteLink} readOnly className="text-xs" aria-label="Ссылка-приглашение" />
                    <Button variant="secondary" className="shrink-0" onClick={() => void copyInvite()}>Копировать</Button>
                  </div>
                )}

                {club.isMember && club.ownerId !== user?.id && (
                  <Button
                    variant="secondary"
                    className="w-full text-red-400"
                    loading={leaveMutation.isPending}
                    onClick={() => {
                      setInfoOpen(false);
                      leaveMutation.mutate();
                    }}
                  >
                    Покинуть группу
                  </Button>
                )}
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Редактирование группы */}
      {editing && form && (
        <Modal title="Редактировать группу" onClose={() => setEditing(false)}>
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-2">
              <Avatar src={form.avatarDataUrl || undefined} name={form.name || '?'} size="xl" className="rounded-2xl" />
              <label className="btn-ghost text-sm cursor-pointer">
                Фото группы
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (!file.type.startsWith('image/')) { alert('Можно загрузить только изображение'); return; }
                    if (file.size > MAX_AVATAR_SIZE) { alert('Файл слишком большой. Максимум 2 МБ'); return; }
                    const dataUrl = await fileToAvatarDataUrl(file);
                    setForm((f) => (f ? { ...f, avatarDataUrl: dataUrl } : f));
                  }}
                />
              </label>
            </div>
            <Input
              label="Название"
              value={form.name}
              maxLength={MAX_CLUB_NAME_LENGTH}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Textarea
              label="Описание"
              value={form.description ?? ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              maxLength={MAX_CLUB_DESCRIPTION_LENGTH}
              rows={3}
            />
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm text-dark-text">
                <input type="checkbox" checked={form.isPrivate} onChange={(e) => setForm({ ...form, isPrivate: e.target.checked })} />
                Приватная группа
              </label>
              <label className="flex items-center gap-2 text-sm text-dark-text">
                <input type="checkbox" checked={form.joinByLink} onChange={(e) => setForm({ ...form, joinByLink: e.target.checked })} />
                Вступление по ссылке
              </label>
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <Button className="w-full" loading={updateMutation.isPending} onClick={saveEdits}>
              Сохранить
            </Button>
          </div>
        </Modal>
      )}

      <Lightbox src={previewImage} alt="Фото группы" onClose={() => setPreviewImage(null)} />
    </div>
  );
}
