import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

export type UserRole = 'COORDINATOR' | 'TEACHER';

export interface AuthUser {
  id: string;
  cpId: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  subject?: string;
  designation?: string;
  isReportRecipient: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const cached = localStorage.getItem('att_user');
      return cached ? (JSON.parse(cached) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('att_access_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      localStorage.setItem('att_user', JSON.stringify(res.data.user));
    } catch {
      setUser(null);
      localStorage.removeItem('att_access_token');
      localStorage.removeItem('att_refresh_token');
      localStorage.removeItem('att_user');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (identifier: string, password: string) => {
    const res = await api.post('/auth/login', { identifier, password });
    const { accessToken, refreshToken, user: loggedUser } = res.data;
    localStorage.setItem('att_access_token', accessToken);
    localStorage.setItem('att_refresh_token', refreshToken);
    localStorage.setItem('att_user', JSON.stringify(loggedUser));
    setUser(loggedUser);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem('att_access_token');
      localStorage.removeItem('att_refresh_token');
      localStorage.removeItem('att_user');
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
