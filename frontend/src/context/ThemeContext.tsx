import React, { createContext, useContext, useEffect, useState } from 'react';
import { applyM3Theme, DEFAULT_SEED_HEX } from '../theme/m3Theme';

interface ThemeContextValue {
  isDark: boolean;
  toggleDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('att_theme_dark');
    if (saved !== null) return saved === 'true';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    applyM3Theme(DEFAULT_SEED_HEX, isDark);
    localStorage.setItem('att_theme_dark', String(isDark));
  }, [isDark]);

  const toggleDark = () => setIsDark((prev) => !prev);

  return <ThemeContext.Provider value={{ isDark, toggleDark }}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
