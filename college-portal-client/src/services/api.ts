import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { MarketCategory, MarketListing, MarketPageResult, MarketReviews } from '../types/market';
import type { TeacherReviews } from '../types/college';
import type { StudyHoursResponse } from '../types';
import type { LoginRequest, ScheduleDay, WeekScheduleResponse, KkepikScheduleResponse, GradesResponse, PerformanceResponse, AttestationResponse, RequiredTasksResponse, AnnouncementListItem, Announcement, CreateAnnouncementDto, UpdateAnnouncementDto, NewsCommentDto, AchievementDto, User, AdminUsersPageDto, StatisticsDto, AuditLogDto, ProfileDto, PublicProfileDto, ClubListDto, ClubDetailDto, ClubMessageDto, CreateClubDto, UpdateClubDto, ClubSearchResultDto, CollegeCatalog, CollegeFreeAudiences, CollegeScheduleSearchResult, CollegeTeacher, CollegeMapDto, BuildingDto, DisciplineDto, MapSearchResultDto, AuditoriumDto, CreateBuildingDto, UpdateBuildingDto, CreateAuditoriumDto, UpdateAuditoriumDto, Permission, AdminPermissionsDto, GroupRating, RatingParticipation, GameLeaderboard, GameScoreSubmission, AppNotification, AppNotificationType, NotificationPreference, ChatDto, ChatListItemDto, ChatMessageDto, ChatPresenceDto, ChatSearchResultDto, ChatUploadDto, ChatUploadKind, ChatAttachmentKind, DiaryCredentialsDto, ReferralSummaryDto, ShopResponseDto, PurchaseResultDto, ClaimReferralResultDto, ReferralCodeValidationDto, NicknameColorResultDto, SetCosmeticsRequest, CosmeticsResultDto, ChatBackgroundDto, SetChatBackgroundRequest, ChatBackgroundResultDto, AppAppearanceDto, SetAppAppearanceRequest, AppAppearanceResultDto, AdminReferralDashboardDto, AdminGrantCoinsResultDto, Word404StateDto, Word404LeaderboardDto, Word404WordDto, CreateWord404WordDto, UpdateWord404WordDto, Word404AdminStatsDto, Connect4GameStateDto, Connect4LobbyDto, Connect4QueueStateDto, KnowledgeFileCategory, KnowledgeOverviewDto, KnowledgeFilesResponseDto, KnowledgeUploadResultDto, KnowledgeFoldersResponseDto, KnowledgeFolderResultDto } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5221/api' : '/api');

// The access token is stored in an HttpOnly cookie set by the API, so it is
// never exposed to JavaScript. It is short-lived; when it expires the 401
// interceptor below silently exchanges the long-lived refresh cookie (scoped
// to /api/auth) for a fresh pair via POST /auth/refresh. Requests must send
// cookies cross-origin.
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  timeout: 30000,
});

// Auth endpoints whose 401 must not trigger a token refresh (wrong password,
// failed refresh itself, ...), otherwise they would loop.
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/diary-login',
  '/auth/claim-primary-admin',
  '/auth/refresh',
  '/auth/logout',
  '/auth/diary-relogin',
];

let refreshPromise: Promise<void> | null = null;
const sessionHttp = axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: 15000 });
async function renewSession() {
  async function refresh() {
    // Another tab may already have renewed both HttpOnly cookies.
    try { await sessionHttp.get('/auth/me'); return; }
    catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
    }
    await sessionHttp.post('/auth/refresh');
  }
  if (navigator.locks) await navigator.locks.request('collegium-session', refresh);
  else await refresh();
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    const url = originalRequest?.url ?? '';
    const isNoRefreshPath = NO_REFRESH_PATHS.some((path) => url.includes(path));

    if (error.response?.status === 401 && !originalRequest?._retry && !isNoRefreshPath) {
      originalRequest._retry = true;
      refreshPromise ??= renewSession().catch(err => {
        if (axios.isAxiosError(err) && err.response?.status === 401)
          window.dispatchEvent(new Event('auth:unauthorized'));
        throw err;
      }).finally(() => { refreshPromise = null; });
      await refreshPromise;
      return api(originalRequest);
    }

    return Promise.reject(error);
  }
);

export interface AuthProviderOption {
  provider: 'Google' | 'GitHub' | 'Yandex' | 'Vk';
  name: string;
  enabled: boolean;
}

export interface AuthProvidersResponse {
  emailEnabled: boolean;
  providers: AuthProviderOption[];
}

export interface EmailVerifyResponse {
  success: boolean;
  requiresRegistration: boolean;
  registrationToken?: string | null;
  error?: string | null;
  user?: User | null;
}

export const authApi = {
  login: (data: LoginRequest) => api.post<User>('/auth/login', data),
  diaryLogin: (login: string, passwordHash: string) => api.post<User>('/auth/diary-login', { login, passwordHash }),
  diaryRelogin: () => api.post<User>('/auth/diary-relogin'),
  logout: () => navigator.locks ? navigator.locks.request('collegium-session', () => api.post('/auth/logout')) : api.post('/auth/logout'),
  me: () => api.get<User>('/auth/me'),
  claimPrimaryAdmin: (password: string) => api.post<User>('/auth/claim-primary-admin', { password }),
  assignProfile: (data: { userId: string; externalStudentId: number; studyGroupId: string }) =>
    api.post('/auth/assign-profile', data),
  getProviders: () => api.get<AuthProvidersResponse>('/auth/providers'),
  getGroups: () => api.get<{ groups: string[] }>('/auth/groups'),
  requestEmailCode: (email: string, pendingOAuthToken?: string | null) =>
    api.post<{ sent: boolean; message: string; retryAfterSeconds?: number }>('/auth/email/request-code', { email, pendingOAuthToken }),
  verifyEmailCode: (email: string, code: string) =>
    api.post<EmailVerifyResponse>('/auth/email/verify-code', { email, code }),
  completeEmailRegistration: (data: {
    registrationToken: string;
    lastName: string;
    firstName: string;
    middleName?: string | null;
    groupName: string;
  }) => api.post<User>('/auth/email/complete-registration', data),
  completeProfile: (data: { lastName: string; firstName: string; middleName?: string | null; groupName: string }) =>
    api.post<User>('/auth/complete-profile', data),
  linkDiary: (login: string, passwordHash: string) =>
    api.post<User>('/auth/link-diary', { login, passwordHash }),
  externalStartUrl: (provider: string, returnUrl = '/') =>
    `${API_BASE_URL}/auth/external/${encodeURIComponent(provider)}/start?returnUrl=${encodeURIComponent(returnUrl)}`,
};

export const scheduleApi = {
  getDay: (date: string) => api.get<ScheduleDay>(`/schedule/day`, { params: { date } }),
  getWeek: (startDate: string, signal?: AbortSignal) => api.get<WeekScheduleResponse>(`/schedule/week`, { params: { startDate }, signal }),
  getGroupWeek: (group: string, startDate: string) => api.get<WeekScheduleResponse>(`/schedule/group/week`, { params: { group, startDate } }),
  getKkepik: (date?: string) => api.get<KkepikScheduleResponse>(`/schedule/kkepik`, { params: { date } }),
  getRequiredTasks: (from: string, to: string, signal?: AbortSignal) =>
    api.get<RequiredTasksResponse>('/schedule/tasks', { params: { from, to }, signal }),
};

export const gradesApi = {
  getStudyHours: (signal?: AbortSignal) => api.get<StudyHoursResponse>('/grades/hours', { signal, timeout: 60000 }),
  getGrades: () => api.get<GradesResponse>('/grades'),
  getPerformance: (signal?: AbortSignal) => api.get<PerformanceResponse>('/grades/performance', { signal }),
  getAttestation: (signal?: AbortSignal) => api.get<AttestationResponse>('/grades/attestation', { signal }),
  /** Пересчитать и сохранить средний балл в БД (источник рейтинга группы). */
  refresh: () => api.post<{ averageMark: number }>('/grades/refresh'),
};

export const achievementsApi = {
  getMe: () => api.get<{ achievements: AchievementDto[] }>('/profile/me/achievements'),
};

export const ratingApi = {
  getGroup: (subject?: string | null) =>
    api.get<GroupRating>('/rating/group', { params: subject ? { subject } : {} }),
  participate: (enabled: boolean) => api.post<RatingParticipation>('/rating/participate', { enabled }),
};

export const gamesApi = {
  getLeaderboard: (gameId: string, mode: string) =>
    api.get<GameLeaderboard>(`/games/${encodeURIComponent(gameId)}/leaderboard`, { params: { mode } }),
  canRank: (gameId: string) =>
    api.get<{ canRank: boolean }>(`/games/${encodeURIComponent(gameId)}/eligibility`),
  startRun: (mode: string, gameId = 'escape') => api.post<{ seed: number; ticket: string }>(`/games/${encodeURIComponent(gameId)}/start`, null, { params: { mode } }),
  submitScore: (gameId: string, mode: string, ticket: string, inputs: string) =>
    api.post<GameScoreSubmission>(`/games/${encodeURIComponent(gameId)}/score`, { mode, ticket, inputs }),
};

export const word404Api = {
  start: (length: number) =>
    api.post<Word404StateDto>('/word404/start', { length }),
  guess: (roundId: string, guess: string) =>
    api.post<Word404StateDto>(`/word404/rounds/${roundId}/guess`, { guess }),
  getLeaderboard: (length: number = 0) =>
    api.get<Word404LeaderboardDto>('/word404/leaderboard', { params: { length } }),
};

// ─── 4 в ряд (Connect Four) ────────────────────────────────────
export const connect4Api = {
  lobby: () => api.get<Connect4LobbyDto>('/connect4/lobby'),
  heartbeat: () => api.post<{ ok: boolean }>('/connect4/heartbeat'),
  bot: () => api.post<Connect4GameStateDto>('/connect4/bot'),
  link: () => api.post<Connect4GameStateDto>('/connect4/link'),
  friend: (friendId: string) =>
    api.post<Connect4GameStateDto>('/connect4/friend', { friendId }),
  queue: () => api.get<Connect4QueueStateDto>('/connect4/queue'),
  joinQueue: () => api.post<Connect4QueueStateDto>('/connect4/queue/join'),
  leaveQueue: () => api.post<Connect4QueueStateDto>('/connect4/queue/leave'),
  join: (code: string) =>
    api.post<Connect4GameStateDto>('/connect4/join', { code }),
  get: (gameId: string) =>
    api.get<Connect4GameStateDto>(`/connect4/games/${gameId}`),
  move: (gameId: string, column: number) =>
    api.post<Connect4GameStateDto>(`/connect4/games/${gameId}/move`, { column }),
  rematch: (gameId: string) =>
    api.post<Connect4GameStateDto>(`/connect4/games/${gameId}/rematch`),
  cancel: (gameId: string) =>
    api.post<Connect4GameStateDto>(`/connect4/games/${gameId}/cancel`),
};

export const newsApi = {
  getNews: (group?: string, signal?: AbortSignal) => api.get<AnnouncementListItem[]>('/news', { params: { group }, signal }),
  getById: (id: string) => api.get<Announcement>(`/news/${id}`),
  create: (data: CreateAnnouncementDto) => api.post<Announcement>('/news', data),
  update: (id: string, data: UpdateAnnouncementDto) => api.put<Announcement>(`/news/${id}`, data),
  delete: (id: string) => api.delete(`/news/${id}`),
  togglePublished: (id: string) => api.patch(`/news/${id}/toggle-published`),
  getComments: (id: string) => api.get<NewsCommentDto[]>(`/news/${id}/comments`),
  postComment: (id: string, text: string) => api.post<NewsCommentDto>(`/news/${id}/comments`, { text }),
  deleteComment: (commentId: string) => api.delete(`/news/comments/${commentId}`),
  updateComment: (commentId: string, text: string) => api.put(`/news/comments/${commentId}`, { text }),
};

export const profileApi = {
  getMe: () => api.get<ProfileDto>('/profile/me'),
  getUser: (id: string) => api.get<PublicProfileDto>(`/profile/${id}`),
  updateMe: (
    data: {
      bio?: string | null;
      email?: string | null;
      phoneNumber?: string | null;
      displayName?: string | null;
      telegramUserName?: string | null;
    },
  ) => api.put('/profile/me', data),
  setAvatar: (dataUrl?: string | null) => api.post('/profile/me/avatar', { dataUrl }),
  clearAvatar: () => api.delete('/profile/me/avatar'),
  changeGroup: (groupName: string) => api.put('/profile/me/group', { groupName }),
};

export const referralsApi = {
  getMe: () => api.get<ReferralSummaryDto>('/referrals/me'),
  getShop: () => api.get<ShopResponseDto>('/referrals/shop'),
  purchase: (code: string) =>
    api.post<PurchaseResultDto>(`/referrals/shop/${encodeURIComponent(code)}/purchase`),
  claim: (code: string) =>
    api.post<ClaimReferralResultDto>('/referrals/claim', { code }),
  validate: (code: string) =>
    api.get<ReferralCodeValidationDto>(`/referrals/validate/${encodeURIComponent(code)}`),
  setNicknameColor: (color: string | null) =>
    api.put<NicknameColorResultDto>('/referrals/me/nickname-color', { color }),
  setCosmetics: (data: SetCosmeticsRequest) =>
    api.put<CosmeticsResultDto>('/referrals/me/cosmetics', data),
  getChatBackground: () =>
    api.get<ChatBackgroundDto>('/referrals/me/chat-background'),
  setChatBackground: (data: SetChatBackgroundRequest) =>
    api.put<ChatBackgroundResultDto>('/referrals/me/chat-background', data),
  /** Browser-cacheable URL of the owner's custom background image. */
  chatBackgroundImageUrl: (version?: string | null) =>
    `${API_BASE_URL}/referrals/me/chat-background/image${
      version ? `?v=${encodeURIComponent(version)}` : ''
    }`,
  getAppAppearance: () =>
    api.get<AppAppearanceDto>('/referrals/me/appearance'),
  setAppAppearance: (data: SetAppAppearanceRequest) =>
    api.put<AppAppearanceResultDto>('/referrals/me/appearance', data),
  /** Browser-cacheable URL of the owner's full-site background image. */
  appBackgroundImageUrl: (version?: string | null) =>
    `${API_BASE_URL}/referrals/me/appearance/image${
      version ? `?v=${encodeURIComponent(version)}` : ''
    }`,
  downloadReward: (code: string) =>
    api.get<Blob>(`/referrals/rewards/${encodeURIComponent(code)}/download`, {
      responseType: 'blob',
      // The program is a multi-megabyte file, so give it more than the
      // default 30 s API budget.
      timeout: 120000,
    }),
};

export const adminApi = {
  getStatistics: () => api.get<StatisticsDto>('/admin/statistics'),
  getUsers: (params?: { page?: number; pageSize?: number; q?: string; sort?: string; dir?: 'asc' | 'desc' }) =>
    api.get<AdminUsersPageDto>('/admin/users', { params, timeout: 30000 }),
  getUser: (id: string) => api.get<ProfileDto>(`/admin/users/${id}`),
  setRole: (id: string, role: 'Student' | 'Admin') => api.post(`/admin/users/${id}/role`, { role }),
  setIsActive: (id: string, isActive: boolean) => api.post(`/admin/users/${id}/is-active`, { isActive }),
  setHeadman: (id: string, headmanRole: string) => api.post(`/admin/users/${id}/headman`, { headmanRole }),
  recomputeGrades: (id: string) => api.post(`/admin/users/${id}/recompute-grades`),
  getAudit: (limit = 100) => api.get<AuditLogDto[]>(`/admin/audit`, { params: { limit } }),
  getDiaryCredentials: (id: string) => api.get<DiaryCredentialsDto>(`/admin/users/${id}/diary-credentials`),
  exportUsersCsv: () => api.get<Blob>('/admin/users.csv', { responseType: 'blob', timeout: 120000 }),
  getClubs: () => api.get<ClubListDto[]>('/admin/clubs'),
  getClub: (id: string) => api.get<ClubDetailDto>(`/admin/clubs/${id}`),
  getClubMessages: (id: string) => api.get<ClubMessageDto[]>(`/admin/clubs/${id}/messages`),
  deleteClub: (id: string) => api.delete(`/admin/clubs/${id}`),
  refreshCollegeCatalog: () => api.post('/admin/college-info/catalog/refresh'),
  refreshCollegeTeachers: () => api.post('/admin/college-info/teachers/refresh'),
  refreshCollegeFreeAudiences: (date?: string) =>
    api.post<CollegeFreeAudiences>('/admin/college-info/free-audiences/refresh', undefined, {
      params: date ? { date } : undefined,
      timeout: 120000,
    }),
};

export const adminReferralsApi = {
  getDashboard: (days = 30) =>
    api.get<AdminReferralDashboardDto>('/admin/referrals', { params: { days } }),
  grantCoins: (payload: { userId: string; amount: number; reason?: string }) =>
    api.post<AdminGrantCoinsResultDto>('/admin/referrals/grant', payload),
};

export const permissionsApi = {
  getMine: () => api.get<{ permissions: Permission[] }>('/permissions/me'),
  getForUser: (userId: string) => api.get<AdminPermissionsDto>(`/admin/permissions/${userId}`),
  setForUser: (userId: string, permissions: Permission[]) =>
    api.put(`/admin/permissions/${userId}`, { permissions }),
};

export const clubsApi = {
  getClubs: () => api.get<ClubListDto[]>('/clubs'),
  getClub: (id: string, invite?: string) => api.get<ClubDetailDto>(`/clubs/${id}`, { params: invite ? { invite } : undefined }),
  create: (data: CreateClubDto) => api.post<ClubDetailDto>('/clubs', data),
  update: (id: string, data: UpdateClubDto) => api.put(`/clubs/${id}`, data),
  delete: (id: string) => api.delete(`/clubs/${id}`),
  join: (id: string, token?: string) => api.post(`/clubs/${id}/join`, { token: token ?? null }),
  leave: (id: string) => api.post(`/clubs/${id}/leave`),
  setLeader: (id: string, userId: string, isLeader: boolean) => api.post(`/clubs/${id}/members/${userId}/leader`, { isLeader }),
  removeMember: (id: string, userId: string) => api.delete(`/clubs/${id}/members/${userId}`),
  getMessages: (id: string, params?: { after?: string; before?: string; latest?: number; limit?: number; around?: string }) =>
    api.get<ClubMessageDto[]>(`/clubs/${id}/messages`, { params }),
  /** Clubs and club messages matching the query (only clubs the user may read). */
  search: (query: string) =>
    api.get<ClubSearchResultDto>('/clubs/search', { params: { q: query } }),
  /** In-club message search: only messages of this club, newest first. */
  searchMessages: (id: string, query: string, limit?: number) =>
    api.get<ClubMessageDto[]>(`/clubs/${id}/search`, {
      params: limit ? { q: query, limit } : { q: query },
    }),
  /** Club messages that contain external links, newest first. */
  getLinks: (id: string, limit?: number) =>
    api.get<ClubMessageDto[]>(`/clubs/${id}/links`, { params: limit ? { limit } : undefined }),
  postMessage: (id: string, text: string) => api.post<ClubMessageDto>(`/clubs/${id}/messages`, { text }),
  updateMessage: (messageId: string, text: string) => api.put<ClubMessageDto>(`/clubs/messages/${messageId}`, { text }),
  deleteMessage: (messageId: string) => api.delete(`/clubs/messages/${messageId}`),
  setPinned: (id: string, isPinned: boolean) => api.post(`/clubs/${id}/pin`, { isPinned }),
};

export const collegeInfoApi = {
  getCatalog: () => api.get<CollegeCatalog>('/college-info/catalog'),
  searchSchedule: (type: string, query: string, date?: string) =>
    api.get<CollegeScheduleSearchResult>('/college-info/schedule/search', { params: { type, query, date } }),
  getTeachers: (refresh = false) =>
    api.get<CollegeTeacher[]>('/college-info/teachers', {
      params: refresh ? { refresh: true } : undefined,
      timeout: refresh ? 60000 : undefined,
    }),
  getTeacherReviews: (teacherId: string, page: number, signal: AbortSignal) =>
    api.get<TeacherReviews>(`/college-info/teachers/${teacherId}/reviews`, { params: { page }, signal }),
  saveTeacherReview: (teacherId: string, review: { rating: number; text: string; isAnonymous: boolean }) =>
    api.put(`/college-info/teachers/${teacherId}/reviews/me`, review),
  removeTeacherReview: (teacherId: string) => api.delete(`/college-info/teachers/${teacherId}/reviews/me`),
  getFreeAudiences: (date?: string) =>
    api.get<CollegeFreeAudiences>('/college-info/free-audiences', {
      params: date ? { date } : undefined,
    }),
};

export const notificationsApi = {
  get: (params?: { limit?: number; before?: string }) =>
    api.get<AppNotification[]>('/notifications', { params }),
  getUnreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => api.post(`/notifications/${encodeURIComponent(id)}/read`),
  markSectionRead: (url: string) => api.post<{ updated: number }>('/notifications/read-section', { url }),
  markAllRead: () => api.post<{ updated: number }>('/notifications/read-all'),
  remove: (id: string) => api.delete(`/notifications/${encodeURIComponent(id)}`),
  sendTest: () => api.post<{ sent: boolean }>('/notifications/test'),
  getPreferences: () =>
    api.get<{ preferences: NotificationPreference[] }>('/notifications/preferences'),
  setPreference: (type: AppNotificationType, enabled: boolean) =>
    api.put<NotificationPreference>('/notifications/preferences', { type, enabled }),
};

export const pushApi = {
  getPublicKey: () =>
    api.get<{ enabled: boolean; publicKey: string | null }>('/push/public-key'),
  subscribe: (data: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    api.post<{ subscribed: boolean }>('/push/subscribe', data),
  unsubscribe: (endpoint: string) =>
    api.delete<{ subscribed: boolean }>('/push/subscribe', { params: { endpoint } }),
  unsubscribeAll: () => api.delete<{ removed: number }>('/push/subscriptions'),
};

export const chatsApi = {
  list: () => api.get<ChatListItemDto[]>('/chats'),
  get: (id: string) => api.get<ChatDto>(`/chats/${id}`),
  findOrCreate: (otherUserId: string) =>
    api.post<ChatDto>(`/chats/find-or-create/${otherUserId}`),
  openSaved: () => api.post<ChatDto>('/chats/saved'),
  openSupport: () => api.post<ChatDto>('/chats/support'),
  search: (query: string) =>
    api.get<ChatSearchResultDto>('/chats/search', { params: { q: query } }),
  getMessages: (
    id: string,
    params?: { latest?: number; beforeSeq?: number; afterSeq?: number; limit?: number },
  ) => api.get<ChatMessageDto[]>(`/chats/${id}/messages`, { params }),
  /** Media / files / audio / links of one chat for the info panel. */
  getAttachments: (id: string, kind: ChatAttachmentKind, limit?: number) =>
    api.get<ChatMessageDto[]>(`/chats/${id}/attachments`, {
      params: limit ? { kind, limit } : { kind },
    }),
  /** In-chat message search: only messages of this conversation, newest first. */
  searchMessages: (id: string, query: string, limit?: number) =>
    api.get<ChatMessageDto[]>(`/chats/${id}/search`, {
      params: limit ? { q: query, limit } : { q: query },
    }),
  send: (id: string, data: { text?: string; uploadId?: string; durationMs?: number }) =>
    api.post<ChatMessageDto>(`/chats/${id}/messages`, data),
  upload: (
    id: string,
    blob: Blob,
    kind: ChatUploadKind,
    fileName: string,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ) =>
    api.post<ChatUploadDto>(`/chats/${id}/upload`, blob, {
      params: { kind, fileName },
      // Raw body upload: the browser supplies the real content type.
      headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      timeout: 0,
      signal,
      onUploadProgress: (event) => {
        if (event.total && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
    }),
  markRead: (id: string) => api.post<{ updated: boolean }>(`/chats/${id}/read`),
  /** Закрепить чат в списке вызывающего. */
  pin: (id: string, pinned: boolean) => api.post<{ pinned: boolean }>(`/chats/${id}/pin`, { pinned }),
  /** Удалить чат из своего списка (собеседник его сохраняет). */
  remove: (id: string) => api.delete(`/chats/${id}`),
  /** Загружает вложение как Blob (для скачивания/превью без прямого URL). */
  fileBlob: (messageId: number) => api.get(`/chats/files/${messageId}`, { responseType: 'blob' }),
  /** Heartbeat while a conversation is open: suppresses its notifications. */
  presence: (id: string) => api.post<{ watching: boolean }>(`/chats/${id}/presence`),
  /** Header status of the conversation partner (online / typing / recording / last seen). */
  getPresence: (id: string) => api.get<ChatPresenceDto>(`/chats/${id}/presence`),
  /** Typing / recording indicator; call with null to clear. */
  setStatus: (id: string, activity: 'typing' | 'recordingVoice' | 'recordingCircle' | null) =>
    api.post<{ active: boolean }>(`/chats/${id}/status`, { activity }),
  editMessage: (messageId: number, text: string) =>
    api.patch<ChatMessageDto>(`/chats/messages/${messageId}`, { text }),
  forwardMessage: (messageId: number, targetChatId: string) =>
    api.post<ChatMessageDto>(`/chats/messages/${messageId}/forward`, { targetChatId }),
  deleteMessage: (messageId: number) =>
    api.delete(`/chats/messages/${messageId}`),
  unreadTotal: () => api.get<{ count: number }>('/chats/unread-total'),
  fileUrl: (messageId: number, download = false) =>
    `${API_BASE_URL}/chats/files/${messageId}${download ? '?download=1' : ''}`,
};

export const marketApi = {
  list: (params: { mine: boolean; search: string; category?: MarketCategory; page: number }, signal: AbortSignal) =>
    api.get<MarketPageResult<MarketListing>>('/market/listings', { params, signal }),
  get: (id: string, signal?: AbortSignal) => api.get<MarketListing>(`/market/listings/${id}`, { signal }),
  save: (id: string | undefined, form: FormData) => {
    const config = { headers: { 'Content-Type': 'multipart/form-data' } };
    return id
      ? api.put<{ id: string }>(`/market/listings/${id}`, form, config)
      : api.post<{ id: string }>('/market/listings', form, config);
  },
  remove: (id: string) => api.delete(`/market/listings/${id}`),
  photoUrl: (id: string, photoId: string, thumbnail = false) => `${API_BASE_URL}/market/listings/${id}/photos/${photoId}${thumbnail ? '?thumbnail=true' : ''}`,
  reviews: (id: string, page: number, signal: AbortSignal) =>
    api.get<MarketReviews>(`/market/listings/${id}/reviews`, { params: { page }, signal }),
  saveReview: (id: string, rating: number, text: string) =>
    api.put(`/market/listings/${id}/reviews/me`, { rating, text }),
  removeReview: (id: string) => api.delete(`/market/listings/${id}/reviews/me`),
};

export const knowledgeApi = {
  overview: () => api.get<KnowledgeOverviewDto>('/knowledge/overview'),
  files: (params: {
    group?: string;
    category?: KnowledgeFileCategory;
    search?: string;
    folderId?: string;
    page?: number;
    pageSize?: number;
  }) => api.get<KnowledgeFilesResponseDto>('/knowledge/files', { params }),
  folders: (group?: string) =>
    api.get<KnowledgeFoldersResponseDto>('/knowledge/folders', { params: { group } }),
  createFolder: (data: { groupKey: string; name: string; description?: string }) =>
    api.post<KnowledgeFolderResultDto>('/knowledge/folders', data),
  removeFolder: (id: string) => api.delete(`/knowledge/folders/${id}`),
  upload: (
    file: Blob,
    params: {
      group: string;
      category: KnowledgeFileCategory;
      fileName: string;
      description?: string;
      folderId?: string;
    },
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ) =>
    api.post<KnowledgeUploadResultDto>('/knowledge/files', file, {
      params,
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      timeout: 0,
      signal,
      onUploadProgress: (event) => {
        if (event.total && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
    }),
  remove: (id: string) => api.delete(`/knowledge/files/${id}`),
  downloadUrl: (id: string) => `${API_BASE_URL}/knowledge/files/${id}/download`,
};

/**
 * Avatars are served as their own cacheable response instead of being inlined
 * as base64 in polled list payloads. The browser caches them, so a chat list
 * refresh costs a few kilobytes rather than megabytes.
 */
export const avatarUrl = {
  user: (userId: string) => `${API_BASE_URL}/avatars/users/${userId}`,
  club: (clubId: string) => `${API_BASE_URL}/avatars/clubs/${clubId}`,
};

/** Shared support inbox: every user's Support thread with owner + last message. */
export const adminSupportApi = {
  list: () => api.get<ChatListItemDto[]>('/admin/support'),
};

export const collegeMapApi = {
  getMap: () => api.get<CollegeMapDto>('/college-map'),
  getBuildings: () => api.get<BuildingDto[]>('/college-map/buildings'),
  getDisciplines: () => api.get<DisciplineDto[]>('/college-map/disciplines'),
  search: (query: string) => api.get<MapSearchResultDto>('/college-map/search', { params: { query } }),
  createBuilding: (data: CreateBuildingDto) => api.post<BuildingDto>('/admin/college-map/buildings', data),
  updateBuilding: (id: string, data: UpdateBuildingDto) => api.put(`/admin/college-map/buildings/${id}`, data),
  deleteBuilding: (id: string) => api.delete(`/admin/college-map/buildings/${id}`),
  createAuditorium: (data: CreateAuditoriumDto) => api.post<AuditoriumDto>('/admin/college-map/auditoriums', data),
  updateAuditorium: (id: string, data: UpdateAuditoriumDto) => api.put(`/admin/college-map/auditoriums/${id}`, data),
  deleteAuditorium: (id: string) => api.delete(`/admin/college-map/auditoriums/${id}`),
};


export const adminWord404Api = {
  list: (length?: number) =>
    api.get<Word404WordDto[]>('/admin/word404/words', { params: length ? { length } : {} }),
  create: (data: CreateWord404WordDto) =>
    api.post<Word404WordDto>('/admin/word404/words', data),
  update: (id: string, data: UpdateWord404WordDto) =>
    api.put<Word404WordDto>(`/admin/word404/words/${id}`, data),
  delete: (id: string) =>
    api.delete(`/admin/word404/words/${id}`),
  getStats: () =>
    api.get<Word404AdminStatsDto>('/admin/word404/stats'),
};

export default api;
