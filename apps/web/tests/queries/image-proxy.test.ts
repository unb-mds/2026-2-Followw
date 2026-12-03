import { afterEach, describe, expect, spyOn, test } from 'bun:test';

import { imageProxyResponse, isPrivateHost } from '#/queries/image-proxy.server';

const PHOTO = 'https://arquivos.unb.br/arquivos/foto';
const fetchSpy = spyOn(globalThis, 'fetch');

const request = (url: string | null, cookie: string | null = 'refresh_token=abc') => {
    const target = new URL('http://localhost/imagem');
    if (url) target.searchParams.set('url', url);
    return new Request(target, { headers: cookie ? { cookie } : {} });
};

const image = (body = 'png', headers: Record<string, string> = {}) =>
    new Response(body, { headers: { 'content-type': 'image/png', ...headers } });

afterEach(() => fetchSpy.mockReset());

describe('proxy de imagens', () => {
    test('sem sessão não busca a imagem', async () => {
        const response = await imageProxyResponse(request(PHOTO, null));

        expect(response.status).toBe(401);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test.each([null, 'nao-e-url', 'ftp://arquivos.unb.br/foto', 'javascript:alert(1)'])(
        'recusa o endereço %p',
        async (url) => {
            expect((await imageProxyResponse(request(url))).status).toBe(400);
        }
    );

    test.each([
        'http://localhost/foto',
        'http://127.0.0.1:8000/health',
        'http://10.0.0.5/foto',
        'http://172.20.0.1/foto',
        'http://192.168.1.1/foto',
        'http://169.254.169.254/latest',
        'http://[::1]/foto',
        'http://api.internal/foto'
    ])('não consulta a rede interna (%s)', async (url) => {
        expect((await imageProxyResponse(request(url))).status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test('aceita qualquer host público', () => {
        expect(isPrivateHost('arquivos.unb.br')).toBe(false);
        expect(isPrivateHost('8.8.8.8')).toBe(false);
        expect(isPrivateHost('172.32.0.1')).toBe(false);
    });

    test('devolve a imagem pela mesma origem, sem rodar script', async () => {
        fetchSpy.mockResolvedValueOnce(image('bytes'));
        const response = await imageProxyResponse(request(PHOTO));

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/png');
        expect(response.headers.get('content-security-policy')).toContain('sandbox');
        expect(await response.text()).toBe('bytes');
    });

    test('recusa o que não é imagem', async () => {
        fetchSpy.mockResolvedValueOnce(
            new Response('<html>', { headers: { 'content-type': 'text/html' } })
        );

        expect((await imageProxyResponse(request(PHOTO))).status).toBe(415);
    });

    test('segue redirecionamentos públicos', async () => {
        fetchSpy
            .mockResolvedValueOnce(
                new Response(null, { status: 302, headers: { location: '/nova-foto' } })
            )
            .mockResolvedValueOnce(image());
        const response = await imageProxyResponse(request(PHOTO));

        expect(response.status).toBe(200);
        expect(fetchSpy.mock.calls[1][0]).toEqual(new URL('https://arquivos.unb.br/nova-foto'));
    });

    test('não segue redirecionamento para a rede interna', async () => {
        fetchSpy.mockResolvedValueOnce(
            new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/x' } })
        );

        expect((await imageProxyResponse(request(PHOTO))).status).toBe(400);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test('recusa imagem grande demais', async () => {
        fetchSpy.mockResolvedValueOnce(image('x', { 'content-length': String(6 * 1024 * 1024) }));

        expect((await imageProxyResponse(request(PHOTO))).status).toBe(413);
    });

    test('origem fora do ar vira erro de gateway', async () => {
        fetchSpy.mockRejectedValueOnce(new Error('timeout'));

        expect((await imageProxyResponse(request(PHOTO))).status).toBe(502);
    });
});
