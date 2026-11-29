export type HeadmanRole = 'None' | 'Headman' | 'Deputy';

export type AuthMethod = 'Diary' | 'Email' | 'Google' | 'GitHub' | 'Yandex' | 'Vk';

export type Permission =
  | 'UsersManage'
  | 'NewsManage'
  | 'AssignmentsManage'
  | 'ClubsManage'
  | 'CollegeInfoManage'
  | 'MapManage'
  | 'AuditView'
  | 'GamesManage';

export const ALL_PERMISSIONS: Permission[] = [
  'UsersManage',
  'NewsManage',
  'AssignmentsManage',
  'ClubsManage',
  'CollegeInfoManage',
  'MapManage',
  'AuditView',
  'GamesManage',
];

export const PERMISSION_LABELS: Record<Permission, string> = {
  UsersManage: 'Пользователи и статистика',
  NewsManage: 'Новости',
  AssignmentsManage: 'Задания',
  ClubsManage: 'Кружки',
  CollegeInfoManage: 'Информация о колледже',
  MapManage: 'Карта и аудитории',
  AuditView: 'Журнал аудита',
  GamesManage: 'Игры: 404 Word Not Found',
};

export interface AdminPermissionsDto {
  userId: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
  permissions: Permission[];
}

export interface AdminUserDto {
  id: string;
  login: string;
  displayName: string;
  email?: string | null;
  phoneNumber?: string | null;
  studyGroupId?: string | null;
  studyGroupName?: string | null;
  course?: number | null;
  role: 'Student' | 'Admin';
  isActive: boolean;
  isProtected: boolean;
  headmanRole: string;
  averageMark?: number | null;
  gradesCachedAt?: string | null;
  lastLoginAt?: string | null;
  lastActivityAt?: string | null;
  createdAt: string;
  registrationSource?: AuthMethod;
  lastAuthMethod?: AuthMethod | null;
  hasDiaryLink?: boolean;
  /** Логин дневникового аккаунта (если привязан). */
  diaryLogin?: string | null;
  /** Дневник не вернул студенческую роль (teacherId/studentId == 0) — вероятно, преподаватель/сотрудник. */
  diaryNotStudent?: boolean;
  /** Сколько успешных приглашений принёс пользователь. */
  referralsCount?: number;
  /** Баланс KepkaCoins. */
  kepkaCoins?: number;
}

/** Данные дневникового аккаунта: логин и SHA-256 хеш пароля (только для админов). */
export interface DiaryCredentialsDto {
  found: boolean;
  diaryLogin?: string | null;
  passwordHash?: string | null;
  linkedAt?: string | null;
  lastSyncedAt?: string | null;
  externalStudentId?: number | null;
  notStudent: boolean;
}

export interface AdminUsersPageDto {
  items: AdminUserDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StatisticsDto {
  totalUsers: number;
  onlineUsers: number;
  activeUsers: number;
  adminUsers: number;
  protectedAdmins: number;
  totalGroups: number;
  totalAnnouncements: number;
  totalAssignments: number;
  groups: StatisticsGroupDto[];
  logins: StatisticsLoginsDto;
  topStudents: StatisticsTopStudentDto[];
  content: StatisticsContentDto;
  registrationsPerDay: StatisticsDailyPoint[];
}

export interface StatisticsContentDto {
  chatMessages: number;
  clubMessages: number;
  newsComments: number;
  chats: number;
  clubs: number;
  pushSubscriptions: number;
}

export interface StatisticsDailyPoint {
  date: string;
  count: number;
}

export interface StatisticsGroupDto {
  id: string;
  name: string;
  course: number;
  studentCount: number;
}

export interface StatisticsLoginsDto {
  last7Days: number;
  last30Days: number;
}

export interface StatisticsTopStudentDto {
  userId: string;
  displayName: string;
  groupName: string;
  averageMark: number;
}

export interface AuditLogDto {
  id: string;
  adminUserId: string;
  adminName: string;
  action: string;
  targetUserId?: string | null;
  targetName?: string | null;
  details: string;
  createdAt: string;
}

export interface ProfileDto {
  id: string;
  login: string;
  displayName: string;
  email?: string | null;
  phoneNumber?: string | null;
  telegramUserName?: string | null;
  role: 'Student' | 'Admin';
  isActive: boolean;
  isProtected: boolean;
  studyGroupId?: string | null;
  studyGroupName?: string | null;
  course?: number | null;
  headmanRole: string;
  bio?: string | null;
  avatarDataUrl?: string | null;
  averageMark?: number | null;
  gradesCachedAt?: string | null;
  lastLoginAt?: string | null;
  lastActivityAt?: string | null;
  createdAt: string;
  isViewerAdmin: boolean;
  hasDiaryLink?: boolean;
  lastGroupChangedAt?: string | null;
  kepkaCoins: number;
  nicknameColor?: string | null;
  rewardCodes: string[];
  avatarFrameColor?: string | null;
  showAvatarFrame?: boolean;
  showBadges?: boolean;
  studentProfile?: {
    id: string;
    studyGroupId: string;
    studyGroupName: string;
    externalStudentId: number | null;
    bio?: string | null;
    avatarDataUrl?: string | null;
    headmanRole?: string | null;
    averageMark?: number | null;
    gradesCachedAt?: string | null;
  } | null;
}