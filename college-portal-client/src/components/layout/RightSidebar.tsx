import { Link, NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { shortName } from '../../utils/names';
import { NotificationBell } from '../notifications/NotificationBell';
import { Nickname } from '../profile/Nickname';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { chatsApi } from '../../services/api';
const logo = '/pwa-192x192.png';

interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  roles?: ('Student' | 'Admin')[];
  // Shown for full admins and for users with at least one granted right.
  adminSection?: boolean;
}

const HomeIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
  </svg>
);

const CalendarIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

const AwardIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
  </svg>
);

const ClipboardIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
  </svg>
);

const NewspaperIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
  </svg>
);

const SettingsIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

const LogoutIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
  </svg>
);

const ChevronIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
  </svg>
);

const UserIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);

const InfoIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const ChatIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
  </svg>
);

/** Индикатор суммы непрочитанных сообщений во всех личных чатах. */
function UnreadChatsBadge() {
  const { data } = useQuery({
    queryKey: ['chats', 'unread-total'],
    queryFn: async () => (await chatsApi.unreadTotal()).data.count,
    refetchInterval: 30_000,
  });
  const unread = data ?? 0;
  if (unread <= 0) return null;
  return (
    <span className="ml-auto flex-shrink-0 min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-semibold leading-none">
      {unread > 99 ? '99+' : unread}
    </span>
  );
}

const GamepadIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6.5 7h11A3.5 3.5 0 0121 10.5v4A3.5 3.5 0 0117.5 18h-11A3.5 3.5 0 013 14.5v-4A3.5 3.5 0 016.5 7z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7.5 10.5v3M6 12h3M14.75 11.25h.01M17.25 13.5h.01" />
  </svg>
);

const MapIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
  </svg>
);

const MenuIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

const CloseIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

const BookIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
);

const MarketIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14l1 13H4L5 8Zm4 2V6a3 3 0 0 1 6 0v4" />
  </svg>
);

const navItems: NavItem[] = [
  { path: '/', label: 'Главная', icon: <HomeIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/schedule', label: 'Расписание', icon: <CalendarIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/grades', label: 'Оценки', icon: <AwardIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/assignments', label: 'Задания', icon: <ClipboardIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/news', label: 'Новости', icon: <NewspaperIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/knowledge', label: 'База знаний', icon: <BookIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/market', label: 'Маркет услуг', icon: <MarketIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/chats', label: 'Чаты и кружки', icon: <ChatIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/games', label: 'Игры', icon: <GamepadIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/college-info', label: 'Колледж', icon: <InfoIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/college-info/map', label: 'Карта', icon: <MapIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/profile', label: 'Профиль', icon: <UserIcon className="w-5 h-5" />, roles: ['Student', 'Admin'] },
  { path: '/admin', label: 'Админка', icon: <SettingsIcon className="w-5 h-5" />, adminSection: true },
];

interface RightSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function RightSidebar({ collapsed, onToggle }: RightSidebarProps) {
  const { user, hasAnyPermission, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    if (!mobileOpen || !dialog) return;
    dialog.showModal();
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onResize = () => { if (desktop.matches) setMobileOpen(false); };
    desktop.addEventListener('change', onResize);
    return () => { desktop.removeEventListener('change', onResize); dialog.close(); };
  }, [mobileOpen]);

  const isExact = (item: NavItem) => item.path === '/' || item.path === '/college-info' || item.path === '/games';

  const filteredNavItems = navItems.filter(item => {
    if (item.adminSection) {
      return user?.role === 'Admin' || hasAnyPermission;
    }
    return !item.roles || (user && item.roles.includes(user.role));
  });

  const handleLogout = async () => {
    await logout();
  };

  return (
    <>
      {/* Desktop: collapsible right panel */}
      <aside
        className={`fixed right-0 top-0 h-full z-40 hidden lg:flex flex-col bg-dark-card border-l border-dark-border transition-[width] duration-300 ${collapsed ? 'w-16' : 'w-64'}`}
        aria-label="Навигация"
      >
        
        <div  className={`flex border-b border-dark-border flex-shrink-0 ${collapsed ? 'flex-col items-center justify-center gap-1 py-2' : 'items-center justify-between h-16 px-4'}`}>
          <Link to='/'>
          <div className={`flex items-center gap-3 ${collapsed ? 'hidden' : ''}`}>
            <img src={logo} alt="KKEP.ka" className="w-10 h-10 rounded-xl  object-contain flex-shrink-0" />
            <span className="text-lg font-semibold text-dark-text">KKEP.ka</span>
          </div>
          </Link>
          {collapsed && (
            <img src={logo} alt="KKEP.ka" className="w-9 h-9 rounded-xl  object-contain flex-shrink-0" />
          )}
          <div className={`flex items-center ${collapsed ? 'flex-col gap-1' : 'gap-1'}`}>
            <NotificationBell />
            <button
              onClick={onToggle}
              className={`btn-ghost ${collapsed ? 'p-1' : 'p-2'}`}
              aria-label={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
              title={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
            >
              <ChevronIcon className={`w-5 h-5 transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2" aria-label="Основная навигация">
          <ul className="space-y-1" role="list">
            {filteredNavItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={isExact(item)}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) => `
                    flex items-center rounded-xl text-sm font-medium transition-all duration-200
                    ${collapsed ? 'justify-center py-2.5' : 'gap-3 px-3 py-2.5'}
                    ${isActive
                      ? 'bg-primary-500/20 text-primary-400 border border-primary-500/30'
                      : 'text-dark-textMuted hover:bg-dark-border hover:text-dark-text border border-transparent'}
                  `}
                >
                  <span className="w-5 h-5 flex-shrink-0">{item.icon}</span>
                  {!collapsed && item.label}
                  {item.path === '/chats' && !collapsed && <UnreadChatsBadge />}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        
        <div className={`p-4 border-t border-dark-border ${collapsed ? 'flex flex-col items-center gap-3' : 'space-y-3'}`}>
          
          <Link to='/profile'>{user && (
            collapsed ? (
              <Avatar src={user.studentProfile?.avatarDataUrl || undefined} name={user.displayName} size="md" />
            ) : (
              <div className="flex items-center gap-3">
                <Avatar src={user.studentProfile?.avatarDataUrl || undefined} name={user.displayName} size="md" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    <Nickname color={user.nicknameColor}>{shortName(user.displayName)}</Nickname>
                  </p>
                  <p className="text-xs text-dark-textMuted capitalize">{user.role === 'Admin' ? 'Администратор' : 'Студент'}</p>
                </div>
              </div>
            )
          )}
          </Link>
          <Button
            variant="ghost"
            className={`text-red-400 hover:bg-red-500/10 ${collapsed ? 'w-10 h-10 p-0 justify-center' : 'w-full justify-start gap-3'}`}
            onClick={handleLogout}
            title="Выйти"
          >
            <LogoutIcon className="w-5 h-5" />
            {!collapsed && 'Выйти'}
          </Button>
        </div>
      </aside>

      <nav aria-label="Быстрые переходы" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-dark-border bg-dark-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[{path: '/', title: 'Сегодня', Icon: HomeIcon}, {path: '/schedule', title: 'Расписание', Icon: CalendarIcon}, {path: '/chats', title: 'Чаты', Icon: ChatIcon}].map(({path, title, Icon}) => (
          <NavLink key={path} to={path} end={path === '/'} className={({isActive}) => 'flex min-h-14 flex-col items-center justify-center gap-1 text-xs ' + (isActive ? 'text-primary-400 font-semibold' : 'text-dark-textMuted')}>
            <Icon className="h-5 w-5" />{title}
          </NavLink>
        ))}
        <button type="button" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="flex flex-col items-center justify-center gap-1 text-xs"><MenuIcon className="h-5 w-5" />Ещё</button>
      </nav>

      {/* Mobile: slide-in side panel */}
      <dialog ref={drawer} aria-label="Меню портала"
        onCancel={event => { event.preventDefault(); setMobileOpen(false); }}
        onClick={event => { if (event.target === event.currentTarget) setMobileOpen(false); }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-dark-text backdrop:bg-black/60 lg:hidden">
        <aside
          className={`absolute top-0 right-0 h-full w-64 max-w-[80%] bg-dark-card border-l border-dark-border flex flex-col transition-transform duration-300 ${mobileOpen ? 'translate-x-0' : 'translate-x-full'}`}
          aria-label="Мобильная навигация"
        >
          <div className="flex items-center justify-between h-16 px-4 border-b border-dark-border flex-shrink-0">
            <div className="flex items-center gap-3">
              <img src={logo} alt="KKEP.ka" className="w-10 h-10 rounded-xl  object-contain flex-shrink-0" />
              <span className="text-lg font-semibold text-dark-text">KKEP.ka</span>
            </div>
            <div className="flex items-center gap-1">
              <NotificationBell onNavigate={() => setMobileOpen(false)} />
              <button
                onClick={() => setMobileOpen(false)}
                className="btn-ghost p-2"
                aria-label="Закрыть меню"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto py-3 px-2" aria-label="Основная навигация">
            <ul className="space-y-1" role="list">
              {filteredNavItems.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={isExact(item)}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => `
                      flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200
                      ${isActive
                        ? 'bg-primary-500/20 text-primary-400 border border-primary-500/30'
                        : 'text-dark-textMuted hover:bg-dark-border hover:text-dark-text border border-transparent'}
                    `}
                  >
                    <span className="w-5 h-5 flex-shrink-0">{item.icon}</span>
                    {item.label}
                    {item.path === '/chats' && <UnreadChatsBadge />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="p-4 border-t border-dark-border space-y-3 safe-bottom">
            {user && (
              <div className="flex items-center gap-3">
                <Avatar src={user.studentProfile?.avatarDataUrl || undefined} name={user.displayName} size="md" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    <Nickname color={user.nicknameColor}>{shortName(user.displayName)}</Nickname>
                  </p>
                  <p className="text-xs text-dark-textMuted capitalize">{user.role === 'Admin' ? 'Администратор' : 'Студент'}</p>
                </div>
              </div>
            )}
            <Button
              variant="ghost"
              className="w-full justify-start gap-3 text-red-400 hover:bg-red-500/10"
              onClick={handleLogout}
              title="Выйти"
            >
              <LogoutIcon className="w-5 h-5" />
              Выйти
            </Button>
          </div>
        </aside>
      </dialog>
    </>
  );
}
