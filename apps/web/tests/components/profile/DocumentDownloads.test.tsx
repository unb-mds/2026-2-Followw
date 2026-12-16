import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { toApiError } from '@followw/core/queries/errors.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();

let DocumentDownloads: typeof import('#/components/profile/DocumentDownloads').DocumentDownloads;
let useDownloadDocument: typeof import('#/queries/documents').useDownloadDocument;
let restoreLayoutEffect: (() => Promise<void>) | undefined;
let middleware: Middleware | undefined;
let urlSpies: { mockRestore: () => void }[] = [];

beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ DocumentDownloads } = await import('#/components/profile/DocumentDownloads'));
    ({ useDownloadDocument } = await import('#/queries/documents'));
});

afterEach(() => {
    if (middleware) {
        apiClient.eject(middleware);
        middleware = undefined;
    }
    for (const spy of urlSpies) spy.mockRestore();
    urlSpies = [];
});

afterAll(async () => {
    await restoreLayoutEffect?.();
});

function Downloads() {
    return <DocumentDownloads download={useDownloadDocument()} />;
}

function stubApi(handler: (request: Request) => Response) {
    middleware = { onRequest: ({ request }) => handler(request) };
    apiClient.use(middleware);
}

describe('DocumentDownloads', () => {
    test('oferece carteirinha e histórico antes do diploma desativado', () => {
        const queryClient = new QueryClient();
        const markup = renderToStaticMarkup(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );
        expect(markup.match(/<button\b/g)).toHaveLength(5);
        expect(markup).toContain('aria-label="Visualizar atestado de matrícula"');
        expect(markup).toContain('aria-label="Visualizar minhas notas"');
        expect(markup).toContain('aria-label="Baixar carteirinha estudantil"');
        expect(markup).toContain('aria-label="Baixar histórico acadêmico"');
        expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Baixar diploma"/);
        expect(markup.indexOf('>Carteirinha<')).toBeLessThan(markup.indexOf('>Histórico<'));
        expect(markup.indexOf('>Histórico<')).toBeLessThan(markup.indexOf('>Diploma<'));
        queryClient.clear();
    });

    test('abre a prévia do atestado de matrícula ao clicar', async () => {
        const created = spyOn(URL, 'createObjectURL').mockReturnValue(
            'blob:http://localhost/atestado'
        );
        const revoked = spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        urlSpies = [created, revoked];
        const paths: string[] = [];
        stubApi((request) => {
            paths.push(new URL(request.url).pathname);
            return new Response(JSON.stringify('<html><body>Atestado</body></html>'), {
                headers: { 'content-type': 'application/json' }
            });
        });

        const queryClient = new QueryClient();
        const view = dom.testing.render(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Visualizar atestado de matrícula' })
        );

        const iframe = await view.findByTitle('Atestado de matrícula');
        expect(iframe.getAttribute('sandbox')).toBe('allow-same-origin allow-modals');
        expect(paths).toEqual(['/api/me/print/enrollment-certificate']);
        view.unmount();
        queryClient.clear();
    });

    test('exibe recusa 422, limite 429 e limpa erro anterior ao acionar outro documento', async () => {
        const created = spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/ok');
        const revoked = spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        urlSpies = [created, revoked];
        let step = 0;
        stubApi(() => {
            step += 1;
            if (step === 1) throw toApiError(422, { detail: 'Sem vínculo ativo.' });
            if (step === 2) throw toApiError(429, { detail: 'Too many requests' });
            return new Response(JSON.stringify('<html><body>Notas</body></html>'), {
                headers: { 'content-type': 'application/json' }
            });
        });

        const queryClient = new QueryClient();
        const view = dom.testing.render(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Baixar carteirinha estudantil' })
        );
        expect((await view.findByRole('alert')).textContent).toContain('Sem vínculo ativo.');

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Visualizar atestado de matrícula' })
        );
        await dom.testing.waitFor(() => {
            expect(view.getByRole('alert').textContent).toContain('Aguarde');
        });
        expect(view.queryByText('Sem vínculo ativo.')).toBeNull();

        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Visualizar minhas notas' }));
        await view.findByTitle('Minhas notas');
        expect(view.queryByRole('alert')).toBeNull();
        view.unmount();
        queryClient.clear();
    });
});
