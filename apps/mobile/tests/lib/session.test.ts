import type { MiddlewareCallbackParams } from 'openapi-fetch';

import * as SecureStore from 'expo-secure-store';

import { clearTokens, cookieSessionMiddleware } from '@/lib/session';

const params = (request: Request) =>
    ({
        request,
        schemaPath: '/me',
        params: {},
        id: '1',
        options: {}
    }) as unknown as MiddlewareCallbackParams;

async function send() {
    const request = new Request('https://followw.app/api/me', { credentials: 'include' });
    return (await cookieSessionMiddleware.onRequest?.(params(request))) as Request;
}

function respond(status: number, setCookie?: string) {
    const headers: Record<string, string> = setCookie ? { 'Set-Cookie': setCookie } : {};
    const response = new Response(null, { status, headers });
    return cookieSessionMiddleware.onResponse?.({ ...params(new Request('https://x')), response });
}

const LOGIN =
    'access_token=a1; HttpOnly; Max-Age=900; Path=/; SameSite=lax; Secure, ' +
    'refresh_token=r1; HttpOnly; Max-Age=604800; Path=/; SameSite=lax; Secure';

beforeEach(() => clearTokens());

test('sem sessão não envia cookies e desliga o cookie jar do sistema', async () => {
    const request = await send();
    expect(request.headers.has('Cookie')).toBe(false);
    expect(request.credentials).toBe('omit');
});

test('guarda os cookies do login e os envia nas próximas requisições', async () => {
    await respond(200, LOGIN);
    const request = await send();
    expect(request.headers.get('Cookie')).toBe('access_token=a1; refresh_token=r1');
    expect(SecureStore.getItem('followw.refresh')).toBe('r1');
});

test('renovação troca só o cookie devolvido', async () => {
    await respond(200, LOGIN);
    await respond(200, 'access_token=a2; HttpOnly; Max-Age=900; Path=/; SameSite=lax');
    const request = await send();
    expect(request.headers.get('Cookie')).toBe('access_token=a2; refresh_token=r1');
});

test('cookie apagado pela API sai do aparelho', async () => {
    await respond(200, LOGIN);
    await respond(
        200,
        'access_token=""; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path=/, ' +
            'refresh_token=""; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path=/'
    );
    const request = await send();
    expect(request.headers.has('Cookie')).toBe(false);
    expect(SecureStore.getItem('followw.access')).toBeNull();
});

test('resposta 401 descarta os tokens salvos', async () => {
    await respond(200, LOGIN);
    await respond(401);
    const request = await send();
    expect(request.headers.has('Cookie')).toBe(false);
    expect(SecureStore.getItem('followw.access')).toBeNull();
});
