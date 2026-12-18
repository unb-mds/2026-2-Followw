import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';

import {
    imageProxyResponse,
    isPrivateHost,
    type ImageProxyDeps
} from '#/queries/image-proxy.server';

const PHOTO = 'https://arquivos.unb.br/arquivos/foto';
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>;

const publicDeps: ImageProxyDeps = {
    verifySession: async () => true,
    lookup: async () => ['164.41.101.10']
};

const request = (url: string | null, cookie: string | null = 'refresh_token=abc') => {
    const target = new URL('http://localhost/imagem');
    if (url) target.searchParams.set('url', url);
    return new Request(target, { headers: cookie ? { cookie } : {} });
};

const image = (body: BodyInit = 'png', headers: Record<string, string> = {}) =>
    new Response(body, { headers: { 'content-type': 'image/png', ...headers } });

beforeEach(() => {
    fetchSpy = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch inesperado'));
});

afterEach(() => fetchSpy.mockRestore());

describe('proxy de imagens', () => {
    test('sem sessão não busca a imagem', async () => {
        const response = await imageProxyResponse(request(PHOTO, null), publicDeps);

        expect(response.status).toBe(401);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test('rejeita cookie forjado quando a API recusa a sessão', async () => {
        fetchSpy.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

        const response = await imageProxyResponse(request(PHOTO, 'refresh_token=forjado'), {
            lookup: publicDeps.lookup
        });

        expect(response.status).toBe(401);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test('aceita sessão validada pela API mesmo quando o perfil está fora do cache (504)', async () => {
        fetchSpy
            .mockResolvedValueOnce(new Response('Not cached', { status: 504 }))
            .mockResolvedValueOnce(image('bytes'));

        const response = await imageProxyResponse(request(PHOTO, 'refresh_token=valido-504'), {
            lookup: publicDeps.lookup
        });

        expect(response.status).toBe(200);
        expect(await response.text()).toBe('bytes');
    });

    test.each([null, 'nao-e-url', 'ftp://arquivos.unb.br/foto', 'javascript:alert(1)'])(
        'recusa o endereço %p',
        async (url) => {
            expect((await imageProxyResponse(request(url), publicDeps)).status).toBe(400);
        }
    );

    test.each([
        'http://localhost/foto',
        'http://followw-api:8000/health',
        'http://redis:6379/',
        'http://127.0.0.1:8000/health',
        'http://10.0.0.5/foto',
        'http://100.64.0.1/foto',
        'http://172.20.0.1/foto',
        'http://192.168.1.1/foto',
        'http://169.254.169.254/latest',
        'http://[::1]/foto',
        'http://api.internal/foto'
    ])('não consulta a rede interna (%s)', async (url) => {
        expect((await imageProxyResponse(request(url), publicDeps)).status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test('recusa domínio fora da allowlist e aceita arquivos.unb.br e CDN_URL', async () => {
        expect(
            (await imageProxyResponse(request('https://exemplo.com/foto.png'), publicDeps)).status
        ).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();

        fetchSpy.mockResolvedValueOnce(image('cdn-bytes'));
        const cdnResponse = await imageProxyResponse(
            request('https://cdn.followw.app/badges/foguete.svg'),
            publicDeps
        );
        expect(cdnResponse.status).toBe(200);
        expect(await cdnResponse.text()).toBe('cdn-bytes');

        const previous = process.env.CDN_URL;
        process.env.CDN_URL = 'https://assets.followw.dev/prefixo';
        try {
            fetchSpy.mockResolvedValueOnce(image('custom-cdn'));
            const customResponse = await imageProxyResponse(
                request('https://assets.followw.dev/icone.svg'),
                publicDeps
            );
            expect(customResponse.status).toBe(200);
            expect(await customResponse.text()).toBe('custom-cdn');
        } finally {
            if (previous === undefined) delete process.env.CDN_URL;
            else process.env.CDN_URL = previous;
        }
    });

    test('recusa domínio permitido que resolve DNS para IP privado ou metadata', async () => {
        const response = await imageProxyResponse(request(PHOTO), {
            verifySession: async () => true,
            lookup: async () => ['169.254.169.254']
        });

        expect(response.status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test('bloqueia faixas IPv6 reservadas e aceita hosts públicos', () => {
        expect(isPrivateHost('arquivos.unb.br')).toBe(false);
        expect(isPrivateHost('8.8.8.8')).toBe(false);
        expect(isPrivateHost('172.32.0.1')).toBe(false);
        expect(isPrivateHost('2606:4700:4700::1111')).toBe(false);

        for (const host of [
            '::7f00:1',
            '::a9fe:a9fe',
            '2002:7f00:0001::',
            'fec0::1',
            '2001:0::1',
            '100::1',
            '0:0:0:0:0:ffff:127.0.0.1',
            '::0:1'
        ]) {
            expect(isPrivateHost(host)).toBe(true);
        }
    });

    test('devolve a imagem pela mesma origem, sem rodar script', async () => {
        fetchSpy.mockResolvedValueOnce(image('bytes'));
        const response = await imageProxyResponse(request(PHOTO), publicDeps);

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/png');
        expect(response.headers.get('content-security-policy')).toContain('sandbox');
        expect(await response.text()).toBe('bytes');
    });

    test('recusa o que não é imagem', async () => {
        fetchSpy.mockResolvedValueOnce(
            new Response('<html>', { headers: { 'content-type': 'text/html' } })
        );

        expect((await imageProxyResponse(request(PHOTO), publicDeps)).status).toBe(415);
    });

    test('segue redirecionamentos públicos', async () => {
        fetchSpy
            .mockResolvedValueOnce(
                new Response(null, { status: 302, headers: { location: '/nova-foto' } })
            )
            .mockResolvedValueOnce(image());
        const response = await imageProxyResponse(request(PHOTO), publicDeps);

        expect(response.status).toBe(200);
        expect(fetchSpy.mock.calls[1][0]).toEqual(new URL('https://arquivos.unb.br/nova-foto'));
    });

    test('não segue redirecionamento para a rede interna', async () => {
        fetchSpy.mockResolvedValueOnce(
            new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/x' } })
        );

        expect((await imageProxyResponse(request(PHOTO), publicDeps)).status).toBe(400);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test('recusa imagem grande demais pelo Content-Length', async () => {
        fetchSpy.mockResolvedValueOnce(image('x', { 'content-length': String(6 * 1024 * 1024) }));

        expect((await imageProxyResponse(request(PHOTO), publicDeps)).status).toBe(413);
    });

    test('interrompe stream acima de 5 MB mesmo sem Content-Length', async () => {
        let pulls = 0;
        let cancelled = false;
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                pulls += 1;
                controller.enqueue(new Uint8Array(1024 * 1024));
            },
            cancel() {
                cancelled = true;
            }
        });
        fetchSpy.mockResolvedValueOnce(image(stream));

        expect((await imageProxyResponse(request(PHOTO), publicDeps)).status).toBe(413);
        expect(cancelled).toBe(true);
        expect(pulls).toBeLessThanOrEqual(7);
    });

    test('origem fora do ar vira erro de gateway', async () => {
        fetchSpy.mockRejectedValueOnce(new Error('timeout'));

        expect((await imageProxyResponse(request(PHOTO), publicDeps)).status).toBe(502);
    });

    test('erro no meio do stream vira erro de gateway em vez de 500', async () => {
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new Uint8Array([1, 2, 3]));
            },
            pull(controller) {
                controller.error(new DOMException('timeout', 'TimeoutError'));
            }
        });
        fetchSpy.mockResolvedValueOnce(image(stream));

        const response = await imageProxyResponse(request(PHOTO), publicDeps);
        expect(response.status).toBe(502);
        expect(response.headers.get('cache-control')).toBe('no-store');
    });

    test('aceita Content-Type de imagem sem diferenciar maiúsculas', async () => {
        fetchSpy.mockResolvedValueOnce(
            new Response('bytes', { headers: { 'content-type': 'Image/PNG' } })
        );

        const response = await imageProxyResponse(request(PHOTO), publicDeps);
        expect(response.status).toBe(200);
    });
});
