import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';

const HomeDashboard = lazy(() => import('./HomeDashboard'));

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
  const displayName = (() => {
    const parts = (user?.displayName || '').split(/\s+/).filter(Boolean);
    return parts[1] || parts[0] || 'Студент';
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">
            Привет, {displayName}!
          </h1>
          <p className="text-dark-textMuted">Вот ваша сводка на сегодня</p>
        </div>
        <Link to="/profile">
          <Avatar src={user?.studentProfile?.avatarDataUrl || undefined} name={user?.displayName || ''} size="lg" />
        </Link>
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

        <Suspense fallback={<p role="status" className="text-dark-textMuted">Загрузка сводки…</p>}>
          <HomeDashboard key={user?.id} />
        </Suspense>
      </div>
    </div>
  );
}
