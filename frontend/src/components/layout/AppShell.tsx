import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  GraduationCap,
  History,
  Moon,
  Sun,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { BrandLogo } from '../BrandLogo';

export const AppShell: React.FC = () => {
  const { user } = useAuth();
  const { isDark, toggleDark } = useTheme();
  const isCoordinator = user?.role === 'COORDINATOR';

  const navItems = [
    { to: '/', label: 'Classes', icon: CheckSquare, end: true },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays, end: false },
    { to: '/history', label: 'History', icon: History, end: false },
    ...(isCoordinator
      ? [
          { to: '/students', label: 'Students', icon: GraduationCap, end: false },
          { to: '/overview', label: 'Overview', icon: BarChart3, end: false },
          { to: '/staff', label: 'Staff', icon: Users, end: false },
        ]
      : []),
    { to: '/account', label: 'Account', icon: UserCircle2, end: false },
  ];

  const mobileNavItems = isCoordinator
    ? navItems.filter((item) => item.to !== '/calendar')
    : navItems;

  return (
    <div className="min-h-dvh md:h-dvh md:overflow-hidden bg-surface text-on-surface flex flex-col md:flex-row">
      {/* Desktop / Tablet M3 Navigation Rail — Independent Scroll Container */}
      <aside className="hidden md:flex md:flex-col md:w-22 lg:w-64 shrink-0 bg-surface-container-low border-r border-outline-variant/35 py-6 px-4 md:h-dvh md:overflow-y-auto overscroll-contain no-scrollbar">
        <div className="px-2 mb-7 space-y-3 shrink-0">
          <BrandLogo size="md" hideTextOnRail />
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant truncate">
            <span className="truncate">{user?.name}</span>
            <span>•</span>
            <span className="font-mono">{user?.cpId}</span>
          </div>
        </div>

        <nav className="flex flex-col gap-2 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-col lg:flex-row items-center lg:gap-3.5 px-2.5 lg:px-4 py-3 rounded-full text-xs lg:text-sm font-medium transition-colors shrink-0 ${
                    isActive
                      ? 'bg-secondary-container text-on-secondary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="mt-1 lg:mt-0 text-[11px] lg:text-sm">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={toggleDark}
          className="shrink-0 mt-6 flex items-center justify-center lg:justify-start gap-3 px-3.5 py-3 rounded-full text-xs lg:text-sm font-medium text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          <span className="hidden lg:inline">{isDark ? 'Light Theme' : 'Dark Theme'}</span>
        </button>
      </aside>

      {/* Main Content Area — Independent Scroll Container */}
      <div className="flex-1 flex flex-col min-w-0 md:h-dvh md:overflow-y-auto overscroll-contain">
        {/* Mobile Top App Bar */}
        <header className="md:hidden sticky top-0 z-30 bg-surface/95 backdrop-blur-md border-b border-outline-variant/30 px-5 py-3.5 flex items-center justify-between gap-3">
          <BrandLogo size="sm" />

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-xs font-medium text-on-surface-variant bg-surface-container px-3 py-1.5 rounded-full max-w-[130px] truncate">
              {user?.name}
            </span>
            {isCoordinator && (
              <NavLink
                to="/calendar"
                aria-label="Attendance calendar"
                className={({ isActive }) =>
                  `w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-secondary-container text-on-secondary-container'
                      : 'bg-surface-container text-on-surface-variant'
                  }`
                }
              >
                <CalendarDays className="w-4 h-4" />
              </NavLink>
            )}
            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-32 md:pb-12 md:py-8 md:px-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile M3 Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-low/95 backdrop-blur-md border-t border-outline-variant/35 px-2 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-around gap-1">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex-1 min-w-0 flex flex-col items-center justify-center py-0.5 text-[11px] transition-colors ${
                    isActive ? 'text-on-surface font-semibold' : 'text-on-surface-variant font-medium'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={`w-16 h-8 rounded-full flex items-center justify-center transition-colors ${
                        isActive ? 'bg-secondary-container text-on-secondary-container' : ''
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="mt-1 truncate max-w-full">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
