import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AccountPage } from './pages/AccountPage';
import { CalendarPage } from './pages/CalendarPage';
import { ClassesPage } from './pages/ClassesPage';
import { CoordinatorDashboardPage } from './pages/CoordinatorDashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { LoginPage } from './pages/LoginPage';
import { ParentHomePage } from './pages/ParentHomePage';
import { ParentViewPage } from './pages/ParentViewPage';
import { RecordDetailPage } from './pages/RecordDetailPage';
import { SetupPage } from './pages/SetupPage';
import { StaffManagePage } from './pages/StaffManagePage';
import { StudentsPage } from './pages/StudentsPage';
import { TakeAttendancePage } from './pages/TakeAttendancePage';

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface text-sm text-on-surface-variant">
        Loading session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const RequireCoordinator: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (user?.role !== 'COORDINATOR') return <Navigate to="/" replace />;
  return <>{children}</>;
};

/**
 * Root landing route: shows Parent Sign-In first for visitors,
 * and opens the staff Classes workspace directly when a Coordinator/Teacher is signed in.
 */
const RootEntry: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface text-sm text-on-surface-variant">
        Loading...
      </div>
    );
  }
  if (!user) return <ParentHomePage />;
  return (
    <AppShell />
  );
};

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/parent" element={<ParentHomePage />} />
            <Route path="/p/:token" element={<ParentViewPage />} />
            <Route path="/" element={<RootEntry />}>
              <Route index element={<ClassesPage />} />
            </Route>
            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/classes/:classId/take" element={<TakeAttendancePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/history/:recordId" element={<RecordDetailPage />} />
              <Route
                path="/students"
                element={
                  <RequireCoordinator>
                    <StudentsPage />
                  </RequireCoordinator>
                }
              />
              <Route
                path="/overview"
                element={
                  <RequireCoordinator>
                    <CoordinatorDashboardPage />
                  </RequireCoordinator>
                }
              />
              <Route
                path="/staff"
                element={
                  <RequireCoordinator>
                    <StaffManagePage />
                  </RequireCoordinator>
                }
              />
              <Route path="/account" element={<AccountPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
