import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { isTheme, type Theme } from '@followw/core/lib/theme.ts';

import { STORAGE_PREFIX, localStorageRepository } from '#/lib/local-storage';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_STORAGE_KEY = `${STORAGE_PREFIX}${STORAGE_KEYS.THEME}`;

export function isDarkTheme(theme: Theme, systemDark: boolean): boolean {
    return theme === 'dark' || (theme === 'system' && systemDark);
}

export function themeColorScheme(theme: Theme): 'light dark' | 'light' | 'dark' {
    return theme === 'system' ? 'light dark' : theme;
}

export function isDocumentDark(): boolean {
    const content = document
        .querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
        ?.content.trim();
    if (content === 'dark') return true;
    if (content === 'light') return false;
    const datasetTheme = document.documentElement.dataset.theme;
    if (datasetTheme === 'dark') return true;
    if (datasetTheme === 'light') return false;
    return window.matchMedia(DARK_QUERY).matches;
}

export function readTheme(): Theme {
    const stored = localStorageRepository.get(STORAGE_KEYS.THEME);
    return isTheme(stored) ? stored : 'system';
}

const listeners = new Set<() => void>();

export function subscribeTheme(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === THEME_STORAGE_KEY) listener();
    };
    const hasWindowEvents =
        typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindowEvents) window.addEventListener('storage', onStorage);
    return () => {
        listeners.delete(listener);
        if (hasWindowEvents) window.removeEventListener('storage', onStorage);
    };
}

export function saveTheme(theme: Theme): void {
    if (theme === 'system') localStorageRepository.remove(STORAGE_KEYS.THEME);
    else localStorageRepository.set(STORAGE_KEYS.THEME, theme);
    for (const listener of listeners) listener();
}

export function applyTheme(theme: Theme): void {
    const content = themeColorScheme(theme);
    const dark = isDarkTheme(theme, window.matchMedia(DARK_QUERY).matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
        meta.content = content;
    } else {
        const created = document.createElement('meta');
        created.name = 'color-scheme';
        created.content = content;
        document.head.append(created);
    }
}

// Roda no <head> logo após <meta name="color-scheme"> para evitar flash do tema errado.
export const themeScript = `(() => {
    const apply = () => {
        let theme;
        try { theme = JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')); } catch {}
        const content = theme === 'dark' || theme === 'light' ? theme : 'light dark';
        const dark = theme === 'dark' || (theme !== 'light' && media.matches);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) meta.content = content;
    };
    const media = matchMedia('${DARK_QUERY}');
    media.addEventListener('change', apply);
    apply();
    addEventListener('storage', (event) => {
        if (event.key === null || event.key === '${THEME_STORAGE_KEY}') apply();
    });
})();`;
