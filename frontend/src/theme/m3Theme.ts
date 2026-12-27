import { argbFromHex, hexFromArgb, themeFromSourceColor } from '@material/material-color-utilities';

export const DEFAULT_SEED_HEX = '#5B45E8'; // Attendly violet-indigo seed matching Attendly_logo.png

export function applyM3Theme(seedHex: string = DEFAULT_SEED_HEX, isDark: boolean = false): void {
  const theme = themeFromSourceColor(argbFromHex(seedHex));
  const scheme = isDark ? theme.schemes.dark : theme.schemes.light;
  const neutral = theme.palettes.neutral;
  const neutralVar = theme.palettes.neutralVariant;

  const tokens: Record<string, string> = {
    '--md-sys-color-primary': hexFromArgb(scheme.primary),
    '--md-sys-color-on-primary': hexFromArgb(scheme.onPrimary),
    '--md-sys-color-primary-container': hexFromArgb(scheme.primaryContainer),
    '--md-sys-color-on-primary-container': hexFromArgb(scheme.onPrimaryContainer),

    '--md-sys-color-secondary': hexFromArgb(scheme.secondary),
    '--md-sys-color-on-secondary': hexFromArgb(scheme.onSecondary),
    '--md-sys-color-secondary-container': hexFromArgb(scheme.secondaryContainer),
    '--md-sys-color-on-secondary-container': hexFromArgb(scheme.onSecondaryContainer),

    '--md-sys-color-tertiary': hexFromArgb(scheme.tertiary),
    '--md-sys-color-on-tertiary': hexFromArgb(scheme.onTertiary),
    '--md-sys-color-tertiary-container': hexFromArgb(scheme.tertiaryContainer),
    '--md-sys-color-on-tertiary-container': hexFromArgb(scheme.onTertiaryContainer),

    '--md-sys-color-error': hexFromArgb(scheme.error),
    '--md-sys-color-on-error': hexFromArgb(scheme.onError),
    '--md-sys-color-error-container': hexFromArgb(scheme.errorContainer),
    '--md-sys-color-on-error-container': hexFromArgb(scheme.onErrorContainer),

    '--md-sys-color-background': hexFromArgb(scheme.background),
    '--md-sys-color-on-background': hexFromArgb(scheme.onBackground),
    '--md-sys-color-surface': hexFromArgb(neutral.tone(isDark ? 6 : 98)),
    '--md-sys-color-on-surface': hexFromArgb(neutral.tone(isDark ? 90 : 10)),
    '--md-sys-color-on-surface-variant': hexFromArgb(neutralVar.tone(isDark ? 80 : 30)),

    '--md-sys-color-surface-container-lowest': hexFromArgb(neutral.tone(isDark ? 4 : 100)),
    '--md-sys-color-surface-container-low': hexFromArgb(neutral.tone(isDark ? 10 : 96)),
    '--md-sys-color-surface-container': hexFromArgb(neutral.tone(isDark ? 12 : 94)),
    '--md-sys-color-surface-container-high': hexFromArgb(neutral.tone(isDark ? 17 : 92)),
    '--md-sys-color-surface-container-highest': hexFromArgb(neutral.tone(isDark ? 22 : 90)),

    '--md-sys-color-outline': hexFromArgb(neutralVar.tone(isDark ? 60 : 50)),
    '--md-sys-color-outline-variant': hexFromArgb(neutralVar.tone(isDark ? 30 : 80)),
  };

  const root = document.documentElement;
  Object.entries(tokens).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  root.classList.toggle('dark', isDark);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens['--md-sys-color-surface']);
  }
}
