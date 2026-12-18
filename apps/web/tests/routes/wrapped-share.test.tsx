import { wrappedYear } from '@followw/core/lib/wrapped.ts';
import { beforeAll, describe, expect, mock, test } from 'bun:test';

import { wrappedShareResponse } from '#/lib/wrapped-share.server';
import { Route as LoginRoute } from '#/routes/login';
import { Route as WrappedRoute } from '#/routes/wrapped';

import { callRoute } from '../helpers/route';

type Meta = { name?: string; property?: string; content?: unknown; title?: string } | undefined;
const metaOf = (meta: Meta[] | undefined, key: string) =>
    meta?.find((tag) => tag?.property === key || tag?.name === key)?.content;

// os imports `?inline` do Vite viram data URLs também no Bun
async function inline(specifier: string, path: string, type: string) {
    const data = await Bun.file(Bun.resolveSync(path, import.meta.dir)).arrayBuffer();
    await mock.module(specifier, () => ({
        default: `data:${type};base64,${Buffer.from(data).toString('base64')}`
    }));
}

beforeAll(async () => {
    await Promise.all([
        ...[400, 700, 900].map((weight) => {
            const path = `@fontsource/dm-sans/files/dm-sans-latin-${weight}-normal.woff`;
            return inline(`${path}?inline`, path, 'font/woff');
        }),
        inline(
            '#/assets/wrapped-share-icc.jpg?inline',
            '../../src/assets/wrapped-share-icc.jpg',
            'image/jpeg'
        )
    ]);
});

describe('prévia do link do Wrapped', () => {
    test('o /wrapped tem descrição e imagem de prévia, mas fica fora da busca', async () => {
        const head = await callRoute(WrappedRoute.options.head);

        expect(metaOf(head?.meta, 'description')).toBe(
            'Relembre os números que marcaram suas aulas no campus'
        );
        expect(metaOf(head?.meta, 'og:title')).toBe('Seu ano na UnB');
        expect(head?.meta).toContainEqual({ title: `Wrapped ${wrappedYear()} | Followw` });
        expect(metaOf(head?.meta, 'og:image')).toBe('https://followw.app/share/wrapped.png');
        expect(metaOf(head?.meta, 'og:url')).toBe('https://followw.app/wrapped');
        expect(metaOf(head?.meta, 'twitter:card')).toBe('summary_large_image');
        expect(metaOf(head?.meta, 'robots')).toBe('noindex, follow');
    });

    test('sem sessão, o login de volta ao /wrapped mantém a prévia do Wrapped', async () => {
        const head = await callRoute(LoginRoute.options.head, {
            match: { search: { returnTo: '/wrapped' } }
        });

        expect(head?.meta).toContainEqual({ title: 'Entrar | Followw' });
        expect(metaOf(head?.meta, 'og:image')).toBe('https://followw.app/share/wrapped.png');
        expect(head?.meta?.filter((tag) => tag && 'title' in tag)).toHaveLength(1);
        expect(head?.links).toBeUndefined();
    });

    test('o login comum não leva a prévia do Wrapped', async () => {
        const head = await callRoute(LoginRoute.options.head, {
            match: { search: { returnTo: '/perfil' } }
        });

        expect(metaOf(head?.meta, 'og:image')).toBeUndefined();
    });

    test('a imagem é um PNG de 1200 por 630 com cache de um dia', async () => {
        const response = await wrappedShareResponse();

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/png');
        expect(response.headers.get('cache-control')).toBe('public, max-age=86400, s-maxage=86400');
        const bytes = new Uint8Array(await response.arrayBuffer());
        expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
        const view = new DataView(bytes.buffer);
        expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);

        const again = await wrappedShareResponse();
        expect(again.status).toBe(200);
        expect(new Uint8Array(await again.arrayBuffer())).toEqual(bytes);
    });
});
