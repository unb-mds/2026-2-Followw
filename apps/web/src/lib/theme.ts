import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';

import { STORAGE_PREFIX, localStorageRepository } from '#/lib/local-storage';
import { DEFAULT_THEME, THEMES } from '#/themes';
import { isThemeChoice, resolveTheme } from '#/themes/resolve';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_STORAGE_KEY = `${STORAGE_PREFIX}${STORAGE_KEYS.THEME}`;

/** Esquema dos controles do navegador: só o tema escuro pede controles escuros. */
export const themeColorScheme = (id: string): 'light' | 'dark' =>
    id === 'dark' ? 'dark' : 'light';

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

/** Escolha salva: `default` ou o `id` de um tema registrado. */
export function readTheme(): string {
    const stored = localStorageRepository.get(STORAGE_KEYS.THEME);
    return isThemeChoice(stored, THEMES) ? stored : 'default';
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

export function saveTheme(theme: string): void {
    if (theme === 'default') localStorageRepository.remove(STORAGE_KEYS.THEME);
    else localStorageRepository.set(STORAGE_KEYS.THEME, theme);
    for (const listener of listeners) listener();
}

/** Id do tema que a escolha mostra agora. */
export function themeFor(choice: string): string {
    return resolveTheme(choice, window.matchMedia(DARK_QUERY).matches, THEMES, DEFAULT_THEME);
}

export function applyTheme(choice: string): void {
    const id = themeFor(choice);
    document.documentElement.dataset.theme = id;
    const content = themeColorScheme(id);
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
    const media = matchMedia('${DARK_QUERY}');
    const themes = ${JSON.stringify(THEMES.map((theme) => theme.id))};
    const apply = () => {
        let stored;
        try { stored = JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')); } catch {}
        const chosen = themes.includes(stored) ? stored : ${JSON.stringify(DEFAULT_THEME)};
        const id = themes.includes(chosen) ? chosen : media.matches ? 'dark' : 'light';
        document.documentElement.dataset.theme = id;
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) meta.content = id === 'dark' ? 'dark' : 'light';
    };
    media.addEventListener('change', apply);
    apply();
    addEventListener('storage', (event) => {
        if (event.key === null || event.key === '${THEME_STORAGE_KEY}') apply();
    });
})();`;
