import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { scheduleApi } from '../../services/api';
import { gradesApi } from '../../services/api';
import { newsApi } from '../../services/api';
import { assignmentsApi } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { RoomButton } from '../../components/college/RoomButton';
import { NewsViewerModal } from '../../components/news/NewsViewerModal';
import { GradeCalendar } from '../../components/grades/GradeCalendar';
import { buildDayIndex } from '../../utils/gradeCalendar';
import {
  addDaysISO,
  formatMoscowDate,
  moscowDateISO,
  moscowNowTimeHMS,
  moscowWeekStartISO,
} from '../../utils/datetime';
import { shortName } from '../../utils/names';
import { pageCache } from '../../utils/pageCache';
import { FunLoader } from '../../components/ambient/FunLoader';
import { HOME } from '../../components/ambient/loadPhrases';
import { DayMood } from '../../components/home/DayMood';
import type {
  Lesson,
  ScheduleDay,
  AnnouncementListItem,
  AssignmentListItem,
  PerformanceResponse,
} from '../../types';

interface DashboardData {
  /** Все пары сегодня — для виджета настроения (DayMood). */
  todayAll?: Lesson[];
  /** Дни загруженной недели; выбранный день берётся отсюда. */
  days?: ScheduleDay[];
  weekStart?: string;
  performance?: PerformanceResponse | null;
  news?: AnnouncementListItem[];
  assignments?: AssignmentListItem[];
}

/** Monday-first week start (ISO 'YYYY-MM-DD') for an arbitrary date. */
function weekStartOfISO(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

/** Ярлык дня относительно сегодняшнего: «Сегодня», «Завтра», «Вчера». */
function relativeDayLabel(iso: string, todayISO: string): string | null {
  if (iso === todayISO) return 'Сегодня';
  if (iso === addDaysISO(todayISO, 1)) return 'Завтра';
  if (iso === addDaysISO(todayISO, -1)) return 'Вчера';
  return null;
}

const teacherShort = (teacher: Lesson['teacher']) => {
  if (!teacher) return '';
  const initials = [teacher.firstName, teacher.middleName]
    .filter(Boolean)
    .map(n => `${(n || '').replace('.', '').charAt(0).toUpperCase()}.`)
    .join('');
  return `${teacher.lastName} ${initials}`.trim();
};

const _formatTime = (time: string) => time.slice(0, 5);

interface MenuTile {
  title: string;
  hint: string;
  icon: string;
  tone: string;
  /** Route the tile navigates to. */
  to: string;
  /** Only shown to full admins or users with granted rights. */
  adminOnly?: boolean;
}

/** Быстрые переходы из главной во все разделы бокового меню. */
const MENU_TILES: MenuTile[] = [
  {
    to: '/schedule',
    title: 'Расписание',
    hint: 'Пары и звонки',
    icon: '📅',
    tone: 'from-sky-500/20 to-cyan-500/5',
  },
  {
    to: '/grades',
    title: 'Оценки',
    hint: 'Успеваемость',
    icon: '🎓',
    tone: 'from-emerald-500/20 to-teal-500/5',
  },
  {
    to: '/assignments',
    title: 'Задания',
    hint: 'Домашние работы',
    icon: '📋',
    tone: 'from-teal-500/20 to-emerald-500/5',
  },
  {
    to: '/news',
    title: 'Новости',
    hint: 'Объявления колледжа',
    icon: '📰',
    tone: 'from-blue-500/20 to-indigo-500/5',
  },
  {
    to: '/knowledge',
    title: 'База знаний',
    hint: 'Работы и отчёты',
    icon: '📚',
    tone: 'from-amber-500/20 to-orange-500/5',
  },
  {
    to: '/market',
    title: 'Маркет услуг',
    hint: 'Учебная помощь от студентов',
    icon: '🤝',
    tone: 'from-orange-500/20 to-amber-500/5',
  },
  {
    to: '/chats',
    title: 'Чаты',
    hint: 'Сообщения и кружки',
    icon: '💬',
    tone: 'from-violet-500/20 to-fuchsia-500/5',
  },
  {
    to: '/college-info',
    title: 'Колледж',
    hint: 'Информация и контакты',
    icon: '🏛️',
    tone: 'from-slate-500/20 to-gray-500/5',
  },
  {
    to: '/college-info/map',
    title: 'Карта',
    hint: 'Корпуса и аудитории',
    icon: '🗺️',
    tone: 'from-lime-500/20 to-green-500/5',
  },
  {
    to: '/profile',
    title: 'Профиль',
    hint: 'Личная страница',
    icon: '👤',
    tone: 'from-cyan-500/20 to-sky-500/5',
  },
  {
    to: '/profile?tab=referrals',
    title: 'Магазин',
    hint: 'KepkaCoin и награды',
    icon: '🛍️',
    tone: 'from-rose-500/20 to-pink-500/5',
  },
  {
    to: '/games',
    title: 'Игры',
    hint: 'Отдых между парами',
    icon: '🎮',
    tone: 'from-indigo-500/20 to-blue-500/5',
  },
  {
    to: '/admin',
    title: 'Админка',
    hint: 'Управление порталом',
    icon: '🛠️',
    tone: 'from-red-500/20 to-rose-500/5',
    adminOnly: true,
  },
  {
    to: '/profile?tab=settings',
    title: 'Настройки',
    hint: 'Приложение и уведомления',
    icon: '⚙️',
    tone: 'from-purple-500/20 to-violet-500/5',
  },
];

export function HomePage() {
  const { user, hasAnyPermission } = useAuth();
  const cacheKey = `home:dashboard:${user?.id ?? 'guest'}`;
  const cachedDashboard = pageCache.get<DashboardData>(cacheKey);
  const [dashboardData, setDashboardData] = useState<DashboardData>(cachedDashboard ?? {});
  const [isLoading, setIsLoading] = useState(!cachedDashboard);
  const [viewNews, setViewNews] = useState<AnnouncementListItem | null>(null);

  const todayISO = moscowDateISO();
  const [selectedISO, setSelectedISO] = useState(todayISO);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Weeks visited during this session; returning to yesterday/tomorrow is
  // instant instead of another round-trip.
  const weekCacheRef = useRef<Map<string, ScheduleDay[]>>(new Map());
  const weekRequestRef = useRef<string | null>(null);

  const gradeDayIndex = useMemo(
    () => buildDayIndex(dashboardData.performance ?? null),
    [dashboardData.performance],
  );
  // Дневник привязан? Без него оценки доставить нечем (админам привязка не нужна).
  const noDiary = user?.role !== 'Admin' && user?.hasDiaryLink === false;

  const loadDashboard = async () => {
    if (!user?.studentProfile) {
      setIsLoading(false);
      return;
    }

    try {
      const weekStartStr = moscowWeekStartISO();

      const [scheduleRes, newsRes, assignmentsRes, perfRes] = await Promise.allSettled([
        scheduleApi.getWeek(weekStartStr),
        newsApi.getNews(user.studentProfile?.studyGroupId),
        assignmentsApi.getMyAssignments(),
        // Без дневника оценки взять неоткуда — не ходим в API впустую.
        user.role !== 'Admin' && user.hasDiaryLink === false
          ? Promise.resolve({ data: null as PerformanceResponse | null })
          : gradesApi.getPerformance(),
      ]);

      // Неделя всегда отсчитывается от клиентского понедельника: сервер отдаёт
      // `startDate` со временем ("2026-11-30T00:00:00"), и сравнение с ним в
      // эффекте ниже запускало лишнюю догрузку уже загруженной недели — карточка
      // расписания на мгновение уходила в «Загрузка расписания…».
      const weekStart = weekStartStr;
      let days: ScheduleDay[] | undefined;
      if (scheduleRes.status === 'fulfilled' && scheduleRes.value.data?.days) {
        days = scheduleRes.value.data.days;
        weekCacheRef.current.set(weekStart, days);
      }

      const todayDay = days?.find(d => d.date === todayISO || d.date.slice(0, 10) === todayISO);

      setDashboardData(prev => {
        // Фоновое обновление дашборда (например, после перечитывания сессии)
        // не должно перебивать неделю, которую пользователь сейчас листает:
        // расписание подменяем, только когда показана текущая неделя.
        const keepsLoadedWeek = !!days && (!prev.weekStart || prev.weekStart === weekStart);
        const next: DashboardData = {
          todayAll: days ? todayDay?.lessons ?? [] : prev.todayAll,
          // Неудачный запрос не должен обнулять уже показанное расписание.
          days: keepsLoadedWeek ? days : prev.days,
          weekStart: keepsLoadedWeek ? weekStart : prev.weekStart,
          performance: perfRes.status === 'fulfilled' ? perfRes.value.data : null,
          news: newsRes.status === 'fulfilled' ? newsRes.value.data?.slice(0, 3) : [],
          assignments: assignmentsRes.status === 'fulfilled' ? assignmentsRes.value.data?.slice(0, 3) : [],
        };
        pageCache.set(cacheKey, next);
        return next;
      });
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [user]);

  /**
   * Догружает неделю, если выбранный день в неё не попал.
   *
   * `showLoader` включается только для явных действий пользователя. Фоновая
   * догрузка не должна менять вид карточки: уже показанные пары остаются на
   * месте, иначе расписание мигает «Загрузкой» само по себе.
   */
  const loadWeek = async (weekStart: string, options?: { showLoader?: boolean }) => {
    if (weekRequestRef.current === weekStart) return;
    weekRequestRef.current = weekStart;
    if (options?.showLoader) setScheduleLoading(true);
    setScheduleError(null);

    try {
      const res = await scheduleApi.getWeek(weekStart);
      const days = res.data?.days;
      if (days) {
        weekCacheRef.current.set(weekStart, days);
        setDashboardData(prev => {
          const next = { ...prev, days, weekStart };
          pageCache.set(cacheKey, next);
          return next;
        });
      }
    } catch (err) {
      console.error('Failed to load week schedule:', err);
      setScheduleError('Не удалось загрузить расписание');
    } finally {
      weekRequestRef.current = null;
      if (options?.showLoader) setScheduleLoading(false);
    }
  };

  useEffect(() => {
    if (isLoading || !user?.studentProfile) return;
    const needed = weekStartOfISO(selectedISO);
    if (dashboardData.weekStart === needed) return;

    const cachedDays = weekCacheRef.current.get(needed);
    if (cachedDays) {
      setDashboardData(prev => {
        const next = { ...prev, days: cachedDays, weekStart: needed };
        pageCache.set(cacheKey, next);
        return next;
      });
      return;
    }

    void loadWeek(needed);
  }, [selectedISO, isLoading, user, dashboardData.weekStart]);

  if (isLoading) {
    return <FunLoader pool={HOME} label="Загрузка главной" />;
  }

  const displayName = (() => {
    const parts = (user?.displayName || '').split(/\s+/).filter(Boolean);
    return parts[1] || parts[0] || 'Студент';
  })();

  const toggleDay = (delta: number) => {
    setSelectedISO(prev => addDaysISO(prev, delta));
  };

  const selectedDay = dashboardData.days?.find(
    d => d.date === selectedISO || d.date.slice(0, 10) === selectedISO,
  );
  const selectedLessons = selectedDay?.lessons ?? [];
  const selectedWeekISO = weekStartOfISO(selectedISO);
  // Дни выбранной недели уже загружены: только в этом случае карточка что-то
  // показывает. Догрузка другой недели — единственный повод для плейсхолдера,
  // фоновые обновления уже показанную неделю не трогают.
  const weekReady = dashboardData.weekStart === selectedWeekISO;
  const relativeLabel = relativeDayLabel(selectedISO, todayISO);
  const selectedDateLabel = formatMoscowDate(`${selectedISO}T12:00:00Z`, {
    day: 'numeric',
    month: 'long',
    weekday: 'short',
  });
  const nowTime = moscowNowTimeHMS();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">
            Привет, {displayName}!
          </h1>
          <p className="text-dark-textMuted">Вот ваша сводка на сегодня</p>
        </div>
        <a href='/profile'>
          <Avatar src={user?.studentProfile?.avatarDataUrl || undefined} name={user?.displayName || ''} size="lg" />
        </a>
      </div>

      {/* Верх главной: разделы слева, расписание дня справа. На мобильном
          разделы идут сверху, расписание — под ними. */}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="home-menu-title" className="min-w-0">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 id="home-menu-title" className="text-lg font-semibold text-dark-text">Разделы</h2>
            <span className="hidden text-xs text-dark-textMuted sm:inline">Всё важное — в один клик</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
            {MENU_TILES
              .filter(tile => !tile.adminOnly || user?.role === 'Admin' || hasAnyPermission)
              .map(tile => (
                <Link key={tile.title} to={tile.to} className="group min-w-0">
                  <Card
                    variant="hover"
                    padding="sm"
                    className={`flex h-full min-h-[88px] items-center gap-3 rounded-[1.75rem] border-2 border-dark-border/80 bg-gradient-to-br transition-colors group-hover:border-primary-500/60 ${tile.tone}`}
                  >
                    <span
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-dark-bg/60 text-2xl"
                      aria-hidden="true"
                    >
                      {tile.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-base font-semibold text-dark-text transition-colors group-hover:text-primary-400">
                        {tile.title}
                      </span>
                      <span className="block truncate text-xs text-dark-textMuted">{tile.hint}</span>
                    </span>
                  </Card>
                </Link>
              ))}
          </div>
        </section>

        <div className="min-w-0 space-y-4">
          {/* Настроение дня: реакция на количество пар и отметок за сегодня */}
          <DayMood todayAll={dashboardData.todayAll} marksToday={gradeDayIndex.get(todayISO)} />

          {/* Расписание одного дня с переходом вчера / завтра */}
          <Card variant="hover" className="min-w-0 overflow-hidden">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleDay(-1)}
                  className="btn-ghost shrink-0 rounded-xl p-2"
                  aria-label="Предыдущий день"
                  title="Предыдущий день"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <div className="min-w-0">
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span className="truncate">{relativeLabel ?? 'Расписание'}</span>
                    {selectedDay?.source === 'kkepik' && (
                      <Badge variant="primary" className="shrink-0 text-[10px]">
                        <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                        от kkepik
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="mt-0.5 text-sm capitalize text-dark-textMuted">{selectedDateLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleDay(1)}
                  className="btn-ghost shrink-0 rounded-xl p-2"
                  aria-label="Следующий день"
                  title="Следующий день"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadWeek(selectedWeekISO, { showLoader: true })}
                  aria-label="Обновить расписание"
                  title="Обновить расписание"
                  loading={scheduleLoading}
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </Button>
                {selectedISO !== todayISO && (
                  <Button variant="secondary" size="sm" onClick={() => setSelectedISO(todayISO)}>
                    Сегодня
                  </Button>
                )}
                {selectedDay?.isShort && <Badge variant="warning">Короткий день</Badge>}
              </div>
            </CardHeader>

            <CardContent>
              {!weekReady ? (
                scheduleError ? (
                  <div className="py-8 text-center">
                    <p className="text-dark-textMuted">{scheduleError}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      onClick={() => void loadWeek(selectedWeekISO, { showLoader: true })}
                    >
                      Повторить
                    </Button>
                  </div>
                ) : (
                  <p className="py-8 text-center text-dark-textMuted">Загрузка расписания…</p>
                )
              ) : selectedDay?.isHoliday ? (
                <p className="py-8 text-center text-dark-textMuted">🎉 Выходной день</p>
              ) : selectedLessons.length > 0 ? (
                <div className="space-y-2 lg:max-h-[60vh] lg:overflow-y-auto lg:pr-1">
                  {selectedLessons.map((lesson, i) => {
                    const past = selectedISO === todayISO && lesson.endTime < nowTime;
                    return (
                      <div
                        key={`${lesson.startTime}-${i}`}
                        className={`min-w-0 rounded-xl border border-dark-border bg-dark-bg p-3 transition-opacity ${
                          past ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                          <Badge variant="primary">
                            {_formatTime(lesson.startTime)} - {_formatTime(lesson.endTime)}
                          </Badge>
                          <span className="text-xs text-dark-textMuted">пара {i + 1}</span>
                          {past && <span className="text-xs text-dark-textMuted">прошла</span>}
                        </div>
                        <p className="break-words font-medium text-dark-text">{lesson.name}</p>
                        {lesson.classroom && lesson.classroom.name && (
                          <RoomButton
                            roomName={lesson.classroom.name}
                            lessonName={lesson.name}
                            teacherName={teacherShort(lesson.teacher)}
                            className="mt-1 block break-words text-left text-sm text-primary-400 hover:text-primary-300 hover:underline disabled:opacity-60"
                          />
                        )}
                        {lesson.teacher && (
                          <p className="break-words text-sm text-dark-textMuted">{teacherShort(lesson.teacher)}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-8 text-center text-dark-textMuted">Пар нет — отдыхайте</p>
              )}
            </CardContent>

            <CardFooter>
              <Link to="/schedule" className="w-full">
                <Button variant="ghost" className="w-full">Открыть расписание</Button>
              </Link>
            </CardFooter>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card variant="hover">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Календарь оценок</CardTitle>
            <Link to="/grades">
              <Button variant="ghost" size="sm">Все оценки</Button>
            </Link>
          </CardHeader>
          <CardContent>
            {gradeDayIndex.size > 0 ? (
              <GradeCalendar dayIndex={gradeDayIndex} />
            ) : noDiary ? (
              <p className="text-dark-textMuted text-center py-8">
                📔 Без привязки к электронному дневнику мы не можем достать ваши оценки —{' '}
                <Link to="/profile" className="text-primary-400 hover:underline">привяжите дневник в профиле</Link>
              </p>
            ) : (
              <p className="text-dark-textMuted text-center py-8">
                Нет оценок за период.{' '}
                <Link to="/grades" className="text-primary-400 hover:underline">Обновить из дневника</Link>
              </p>
            )}
          </CardContent>
        </Card>

        <Card variant="hover">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Задания</CardTitle>
            <Link to="/assignments">
              <Button variant="ghost" size="sm">Все задания</Button>
            </Link>
          </CardHeader>
          <CardContent>
            {dashboardData.assignments && dashboardData.assignments.length > 0 ? (
              <div className="space-y-2">
                {dashboardData.assignments.map(assignment => (
                  <Link key={assignment.id} to="/assignments" className="block">
                    <div className="flex items-center justify-between p-3 rounded-xl bg-dark-bg border border-dark-border hover:border-primary-500/50 transition-colors">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-dark-text truncate">{assignment.title}</p>
                        <p className="text-sm text-dark-textMuted">{assignment.studyGroupName} • {formatMoscowDate(assignment.dueAt, { day: 'numeric', month: 'short' })}</p>
                      </div>
                      <Badge variant={new Date(assignment.dueAt) < new Date() ? 'danger' : 'warning'}>
                        {new Date(assignment.dueAt) < new Date() ? 'Просрочено' : 'Активно'}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-dark-textMuted text-center py-8">Нет активных заданий</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card variant="hover">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Новости</CardTitle>
          <Link to="/news">
            <Button variant="ghost" size="sm">Все новости</Button>
          </Link>
        </CardHeader>
        <CardContent>
          {dashboardData.news && dashboardData.news.length > 0 ? (
            <div className="space-y-2">
              {dashboardData.news.map(news => (
                <button
                  key={news.id}
                  type="button"
                  onClick={() => setViewNews(news)}
                  className="block w-full text-left"
                >
                  <div className="p-3 rounded-xl bg-dark-bg border border-dark-border hover:border-primary-500/50 transition-colors">
                    <p className="font-medium text-dark-text line-clamp-1">{news.title}</p>
                    <p className="text-sm text-dark-textMuted mt-1 line-clamp-2">{news.body}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Avatar src={news.authorAvatar || undefined} name={news.authorName} size="xs" />
                      <span className="text-xs text-dark-textMuted truncate">{shortName(news.authorName)}</span>
                      <span className="text-xs text-dark-textMuted ml-auto shrink-0">{formatMoscowDate(news.publishedAt, { day: 'numeric', month: 'short' })}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-dark-textMuted text-center py-8">Нет новостей</p>
          )}
        </CardContent>
      </Card>

      <NewsViewerModal announcement={viewNews} onClose={() => setViewNews(null)} />
    </div>
  );
}
