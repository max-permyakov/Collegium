export interface User {
  id: string;
  email: string;
  displayName: string;
  role: 'Student' | 'Admin';
  isActive: boolean;
  isProtected: boolean;
  phoneNumber?: string | null;
  emailConfirmed?: boolean;
  registrationSource?: AuthMethod;
  lastAuthMethod?: AuthMethod | null;
  authProviders?: AuthMethod[];
  hasDiaryLink?: boolean;
  requiresProfileSetup?: boolean;
  studentProfile?: StudentProfile;
  /** Косметика из магазина наград (KepkaCoin). */
  nicknameColor?: string | null;
  avatarFrameColor?: string | null;
  showAvatarFrame?: boolean;
  showBadges?: boolean;
  rewardCodes?: string[];
}

export interface StudentProfile {
  id: string;
  studyGroupId: string;
  studyGroupName: string;
  externalStudentId: number | null;
  bio?: string | null;
  avatarDataUrl?: string | null;
  headmanRole?: string | null;
  averageMark?: number | null;
  gradesCachedAt?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface DiaryLoginRequestDto {
  login: string;
  passwordHash: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
  role: 'Student' | 'Admin';
}

export interface ScheduleDay {
  date: string;
  isHoliday: boolean;
  isShort: boolean;
  lessons: Lesson[];
  /** 'kkepik' — день заменён актуальным расписанием kkepik; 'diary' — данные электронного дневника. */
  source?: 'kkepik' | 'diary';
  updatedAt?: string | null;
}

export interface Lesson {
  startTime: string;
  endTime: string;
  name: string;
  classroom?: Classroom;
  teacher?: Teacher;
  gradebook?: Gradebook;
}

export interface Classroom {
  buildingName: string;
  buildingId: number;
  name: string;
  id: number;
}

export interface Teacher {
  firstName: string;
  lastName: string;
  middleName: string;
  id: number;
}

export interface Gradebook {
  id: number;
  themes: string[];
  lessonType: string;
  tasks: Task[];
}

export interface Task {
  id: number;
  type: string;
  topic: string;
  isRequired: boolean;
  condition?: string;
  /** Оценка за работу (например, 'Five'); пусто/отсутствует — ещё не оценена. */
  mark?: string | null;
  attachments: Attachment[];
}

export interface Attachment {
  id: number;
  name: string;
  url: string;
}

/** Обязательная работа из дневника (gradebook.tasks с isRequired). */
export interface RequiredTask {
  id: number;
  subjectName: string;
  lessonType: string;
  /** 'Home' | 'Class' | 'PracticalWork' — тип работы. */
  type: string;
  topic: string;
  condition?: string | null;
  /** Оценка за работу; если нет — работа ещё не оценена (рисуем точку). */
  mark?: string | null;
}

export interface RequiredTaskDay {
  date: string;
  tasks: RequiredTask[];
}

export interface RequiredTasksResponse {
  startDate: string;
  endDate: string;
  days: RequiredTaskDay[];
}

export interface SubjectGrade {
  id: number;
  name: string;
  averageMark: number;
}

export interface GradesResponse {
  subjects: SubjectGrade[];
}

export interface StudyHoursResponse {
  from: string;
  to: string;
  subjects: {
    subjectName: string;
    subjectIndex: string | null;
    totalHours: number | null;
    totalPairs: number | null;
    completedPairs: number;
    remainingPairs: number | null;
    isEstimated: boolean;
  }[];
}

export interface PerformanceResponse {
  monthsWithDays: MonthWithDays[];
  subjects: SubjectPerformance[];
}

export interface MonthWithDays {
  month: {
    number: number;
    name: string;
  };
  daysWithLessons: string[];
}

export interface SubjectPerformance {
  subjectName: string;
  daysWithMarks: DayWithMarks[];
  averageMark: number;
}

export interface DayWithMarks {
  day: string;
  markValues: string[];
  absenceType?: string;
}

export interface AttestationTerm {
  isActive: boolean;
  number: number;
  id: number;
}

export interface AttestationAcademicYear {
  termType: string;
  terms: AttestationTerm[];
  number: number;
  id: number;
}

export interface AttestationMark {
  value?: string | null;
}

export interface AttestationSubject {
  name: string;
  marks: Record<string, AttestationMark>;
  finalMark?: AttestationMark | null;
}

export interface AttestationResponse {
  academicYears: AttestationAcademicYear[];
  subjects: AttestationSubject[];
}

export interface RatingEntry {
  userId: string;
  displayName: string;
  averageMark: number | null;
  isCurrentUser: boolean;
  nicknameColor?: string | null;
}

export interface GroupRating {
  optedIn: boolean;
  groupName: string;
  groupSize: number;
  subjects: string[];
  subject: string | null;
  entries: RatingEntry[];
}

export interface RatingParticipation {
  optedIn: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  publishedAt: string;
  authorId: string;
  authorName: string;
  imageUrl?: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt?: string;
  studyGroupId?: string;
  studyGroupName?: string;
}

export interface AnnouncementListItem {
  id: string;
  title: string;
  body: string;
  publishedAt: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  imageUrl?: string | null;
  isPublished: boolean;
  createdAt: string;
  studyGroupId?: string;
  studyGroupName?: string;
}

export interface CreateAnnouncementDto {
  title: string;
  body: string;
  publishedAt: string;
  studyGroupId?: string;
  isPublished: boolean;
  imageUrl?: string | null;
}

export interface UpdateAnnouncementDto {
  title: string;
  body: string;
  publishedAt: string;
  isPublished: boolean;
  studyGroupId?: string;
  imageUrl?: string | null;
}

/** Result of POST /news/image: the file key id and its public URL. */
export interface NewsImageDto {
  id: string;
  url: string;
}

/** One catalog achievement with its unlock state for the requesting user. */
export interface AchievementDto {
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt?: string | null;
}

export interface NewsCommentDto {
  id: string;
  announcementId: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  text: string;
  createdAt: string;
  updatedAt?: string | null;
  userNicknameColor?: string | null;
}

export interface WeekScheduleResponse {
  diaryUnavailable?: boolean;
  diaryUpdatedAt?: string | null;
  startDate: string;
  endDate: string;
  days: ScheduleDay[];
}

export interface KkepikScheduleResponse {
  date: string;
  groupName: string;
  lessons: Lesson[];
  updatedAt?: string | null;
}

export interface PublicClubDto {
  id: string;
  name: string;
  avatarDataUrl?: string | null;
  isPrivate: boolean;
}

export interface PublicProfileDto {
  id: string;
  displayName: string;
  studyGroupName?: string | null;
  headmanRole: string;
  bio?: string | null;
  avatarDataUrl?: string | null;
  clubs: PublicClubDto[];
  nicknameColor?: string | null;
  rewardCodes: string[];
  avatarFrameColor?: string | null;
  showAvatarFrame?: boolean;
  showBadges?: boolean;
}

import type { AdminUserDto, AdminUsersPageDto, StatisticsDto, AuditLogDto, ProfileDto, StatisticsGroupDto, StatisticsLoginsDto, StatisticsTopStudentDto, StatisticsContentDto, StatisticsDailyPoint, HeadmanRole, Permission, AdminPermissionsDto, AuthMethod, DiaryCredentialsDto } from './admin';
import type { ClubListDto, ClubMemberDto, ClubMessageDto, ClubDetailDto, CreateClubDto, UpdateClubDto, ClubMessageHitDto, ClubSearchResultDto } from './clubs';
import type { CollegeCatalog, CollegeFreeAudiences, CollegeLessonItem, CollegeScheduleSearchResult, CollegeTeacher } from './college';
import type { BuildingDto, TeacherRefDto, DisciplineDto, AuditoriumDto, AuditoriumRefDto, CollegeMapDto, MapSearchResultDto, CreateBuildingDto, UpdateBuildingDto, CreateAuditoriumDto, UpdateAuditoriumDto } from './map';
import type { GameModeId, GameLeaderboard, GameLeaderboardEntry, GameScoreSubmission } from './games';
import type { Word404Length, Word404LengthFilter, Word404Status, Word404LetterMark, Word404GuessDto, Word404StateDto, Word404GuessResultDto, Word404LeaderboardDto, Word404LeaderboardEntryDto, Word404WordDto, CreateWord404WordDto, UpdateWord404WordDto, Word404AdminStatsDto } from './games';
import type { Connect4Mode, Connect4Status, Connect4Seat, Connect4PlayerDto, Connect4MoveDto, Connect4GameStateDto, Connect4LobbyDto, Connect4QueueStateDto } from './connect4';
import type { ChatDto, ChatKind, ChatListItemDto, ChatMessageDto, ChatMessageKind, ChatSearchResultDto, ChatUploadDto, ChatUploadKind, ChatUserDto, ChatPresenceDto, ChatMessageHitDto, ChatAttachmentKind } from './chats';
import type { ReferralInviteDto, ReferralSummaryDto, ShopItemDto, ShopResponseDto, PurchaseResultDto, ClaimReferralResultDto, ReferralCodeValidationDto, NicknameColorResultDto, SetCosmeticsRequest, CosmeticsResultDto, ChatBackgroundDto, SetChatBackgroundRequest, ChatBackgroundResultDto, AppAppearanceDto, SetAppAppearanceRequest, AppAppearanceResultDto } from './referrals';
import type { AdminReferralDashboardDto, AdminReferralDailyPointDto, AdminTopInviterDto, AdminShopStatDto, AdminRecentInviteDto, AdminRecentPurchaseDto, AdminCoinTransactionDto, AdminGrantCoinsResultDto } from './referral-admin';
import type { KnowledgeFileCategory, KnowledgeGroupDto, KnowledgeQuotaDto, KnowledgeOverviewDto, KnowledgeFileDto, KnowledgeFilesResponseDto, KnowledgeUploadResultDto, KnowledgeFolderDto, KnowledgeFoldersResponseDto, KnowledgeFolderResultDto } from './knowledge';

export type { AdminUserDto, AdminUsersPageDto, StatisticsDto, AuditLogDto, ProfileDto, StatisticsGroupDto, StatisticsLoginsDto, StatisticsTopStudentDto, StatisticsContentDto, StatisticsDailyPoint, HeadmanRole, Permission, AdminPermissionsDto, AuthMethod, DiaryCredentialsDto };
export { ALL_PERMISSIONS, PERMISSION_LABELS } from './admin';
export type { ClubListDto, ClubMemberDto, ClubMessageDto, ClubDetailDto, CreateClubDto, UpdateClubDto, ClubMessageHitDto, ClubSearchResultDto };
export type { CollegeCatalog, CollegeFreeAudiences, CollegeLessonItem, CollegeScheduleSearchResult, CollegeTeacher };
export type { BuildingDto, TeacherRefDto, DisciplineDto, AuditoriumDto, AuditoriumRefDto, CollegeMapDto, MapSearchResultDto, CreateBuildingDto, UpdateBuildingDto, CreateAuditoriumDto, UpdateAuditoriumDto };
export type { GameModeId, GameLeaderboard, GameLeaderboardEntry, GameScoreSubmission };
export type { Word404Length, Word404LengthFilter, Word404Status, Word404LetterMark, Word404GuessDto, Word404StateDto, Word404GuessResultDto, Word404LeaderboardDto, Word404LeaderboardEntryDto, Word404WordDto, CreateWord404WordDto, UpdateWord404WordDto, Word404AdminStatsDto };
export type { Connect4Mode, Connect4Status, Connect4Seat, Connect4PlayerDto, Connect4MoveDto, Connect4GameStateDto, Connect4LobbyDto, Connect4QueueStateDto };
export type { ChatDto, ChatKind, ChatListItemDto, ChatMessageDto, ChatMessageKind, ChatSearchResultDto, ChatUploadDto, ChatUploadKind, ChatUserDto, ChatPresenceDto, ChatMessageHitDto, ChatAttachmentKind };
export type { ReferralInviteDto, ReferralSummaryDto, ShopItemDto, ShopResponseDto, PurchaseResultDto, ClaimReferralResultDto, ReferralCodeValidationDto, NicknameColorResultDto, SetCosmeticsRequest, CosmeticsResultDto, ChatBackgroundDto, SetChatBackgroundRequest, ChatBackgroundResultDto, AppAppearanceDto, SetAppAppearanceRequest, AppAppearanceResultDto };
export type { AdminReferralDashboardDto, AdminReferralDailyPointDto, AdminTopInviterDto, AdminShopStatDto, AdminRecentInviteDto, AdminRecentPurchaseDto, AdminCoinTransactionDto, AdminGrantCoinsResultDto };
export type { KnowledgeFileCategory, KnowledgeGroupDto, KnowledgeQuotaDto, KnowledgeOverviewDto, KnowledgeFileDto, KnowledgeFilesResponseDto, KnowledgeUploadResultDto, KnowledgeFolderDto, KnowledgeFoldersResponseDto, KnowledgeFolderResultDto };

export type AppNotificationType = 'System' | 'News' | 'Assignment' | 'ClubMessage' | 'Comment' | 'ChatMessage' | 'Referral';

/** A single row of the server-side notification inbox. */
export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  body: string;
  url?: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Delivery preference of one notification type. */
export interface NotificationPreference {
  type: AppNotificationType;
  enabled: boolean;
}

/** Payload the service worker forwards to open tabs for foreground pushes. */
export interface PushMessagePayload {
  type: 'push';
  notification: {
    id?: string;
    title: string;
    body?: string;
    url?: string;
    type?: AppNotificationType;
  };
}
