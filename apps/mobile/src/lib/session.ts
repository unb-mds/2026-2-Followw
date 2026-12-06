import type { Middleware } from 'openapi-fetch';

import { apiClient, setApiOrigin } from '@followw/core/queries/client.ts';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// os mesmos cookies do web, guardados no SecureStore em vez do cookie jar do sistema
const COOKIES = { access: 'access_token', refresh: 'refresh_token' } as const;
const KEYS = { access: 'followw.access', refresh: 'followw.refresh' } as const;
const NAMES = ['access', 'refresh'] as const;

type TokenName = keyof typeof KEYS;

// no web (só para desenvolvimento) o navegador guarda os cookies
const secure = Platform.select({
    web: { get: () => null, set: () => {}, remove: () => {} },
    default: {
        get: (key: string) => SecureStore.getItem(key),
        set: (key: string, value: string) =>
            SecureStore.setItem(key, value, {
                keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK
            }),
        remove: (key: string) => void SecureStore.deleteItemAsync(key)
    }
});

const tokens: Record<TokenName, string | null> = {
    access: secure.get(KEYS.access),
    refresh: secure.get(KEYS.refresh)
};

function saveToken(name: TokenName, value: string) {
    if (tokens[name] === value) return;
    tokens[name] = value;
    secure.set(KEYS[name], value);
}

function clearToken(name: TokenName) {
    tokens[name] = null;
    secure.remove(KEYS[name]);
}

export function clearTokens() {
    for (const name of NAMES) clearToken(name);
}

// vários Set-Cookie chegam juntos, separados por vírgula; valor vazio apaga o cookie
function cookieValue(setCookie: string, name: string) {
    return new RegExp(`(?:^|,)\\s*${name}=("?)([^";,]*)\\1`).exec(setCookie)?.[2];
}

export const cookieSessionMiddleware: Middleware = {
    onRequest({ request }) {
        const cookie = NAMES.filter((name) => tokens[name])
            .map((name) => `${COOKIES[name]}=${tokens[name]}`)
            .join('; ');
        // `omit` desliga o cookie jar nativo, que sobrescreveria o header
        const next = new Request(request, { credentials: 'omit' });
        if (cookie) next.headers.set('Cookie', cookie);
        return next;
    },
    onResponse({ response }) {
        const setCookie = response.headers.get('Set-Cookie') ?? '';
        for (const name of NAMES) {
            const value = cookieValue(setCookie, COOKIES[name]);
            if (value) saveToken(name, value);
            else if (value === '') clearToken(name);
        }
        // a senha mudou ou a sessão expirou: os tokens não valem mais
        if (response.status === 401) clearTokens();
    }
};

export const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN ?? 'https://followw.app';

let installed = false;

/** Aponta o cliente da core para a API e registra o transporte dos tokens. */
export function installApiClient() {
    if (installed) return;
    installed = true;
    setApiOrigin(API_ORIGIN);
    if (Platform.OS !== 'web') apiClient.use(cookieSessionMiddleware);
}
