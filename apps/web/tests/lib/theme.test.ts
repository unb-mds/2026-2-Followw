import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { readTheme, saveTheme, subscribeTheme, themeScript } from '#/lib/theme';
import { DEFAULT_THEME, THEMES } from '#/themes';

describe('preferência salva', () => {
    let originalWindow: typeof globalThis.window | undefined;
    const store = new Map<string, string>();

    beforeEach(() => {
        originalWindow = globalThis.window;
        store.clear();
        Object.defineProperty(globalThis, 'window', {
            value: {
                localStorage: {
                    getItem: (key: string) => store.get(key) ?? null,
                    setItem: (key: string, value: string) => store.set(key, value),
                    removeItem: (key: string) => store.delete(key)
                }
            },
            writable: true,
            configurable: true
        });
    });

    afterEach(() => {
        if (originalWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
        else
            Object.defineProperty(globalThis, 'window', {
                value: originalWindow,
                writable: true,
                configurable: true
            });
    });

    test('sem escolha salva usa o padrão', () => {
        expect(readTheme()).toBe('default');
    });

    test('salva e lê a preferência na chave lida pelo script do head', () => {
        saveTheme('dark');
        expect(store.get('followw:theme')).toBe('"dark"');
        expect(themeScript).toContain("'followw:theme'");
        expect(readTheme()).toBe('dark');
    });

    test('avisa os inscritos quando a preferência muda', () => {
        let calls = 0;
        const unsubscribe = subscribeTheme(() => calls++);
        saveTheme('dark');
        unsubscribe();
        saveTheme('light');
        expect(calls).toBe(1);
    });

    test('padrão remove a preferência e valores inválidos voltam para o padrão', () => {
        const seasonal = THEMES.at(-1)!.id;
        saveTheme(seasonal);
        expect(readTheme()).toBe(seasonal);
        saveTheme('default');
        expect(store.has('followw:theme')).toBe(false);

        store.set('followw:theme', '"sepia"');
        expect(readTheme()).toBe('default');
        store.set('followw:theme', '"system"');
        expect(readTheme()).toBe('default');
    });

    test('o script do head conhece todos os temas e o padrão configurado', () => {
        expect(themeScript).toContain(JSON.stringify(THEMES.map((theme) => theme.id)));
        expect(themeScript).toContain(JSON.stringify(DEFAULT_THEME));
    });
});
