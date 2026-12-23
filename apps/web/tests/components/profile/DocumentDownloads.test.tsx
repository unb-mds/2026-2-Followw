import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { toApiError } from '@followw/core/queries/errors.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { useDownloadDocument } from '#/queries/documents';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();
let DocumentDownloads: typeof import('#/components/profile/DocumentDownloads').DocumentDownloads;
let restore: () => Promise<void>;

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ DocumentDownloads } = await import('#/components/profile/DocumentDownloads'));
});
afterAll(() => restore());

let middleware: Middleware | undefined;
let spies: { mockRestore: () => void }[] = [];

afterEach(() => {
    if (middleware) {
        apiClient.eject(middleware);
        middleware = undefined;
    }
    for (const spy of spies) spy.mockRestore();
    spies = [];
    dom.testing.cleanup();
});

function Downloads() {
    return <DocumentDownloads download={useDownloadDocument()} />;
}

function stubApi(handler: (request: Request) => Response) {
    middleware = { onRequest: ({ request }) => handler(request) };
    apiClient.use(middleware);
}

describe('DocumentDownloads', () => {
    test('baixa os PDFs do SIGAA e abre os relatórios em HTML', () => {
        const queryClient = new QueryClient();
        const markup = renderToStaticMarkup(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );
        expect(markup.match(/<button\b/g)).toHaveLength(4);
        expect(markup).toContain('aria-label="Abrir atestado de matrícula"');
        expect(markup).toContain('aria-label="Abrir minhas notas"');
        expect(markup).toContain('aria-label="Baixar carteirinha estudantil"');
        expect(markup).toContain('aria-label="Baixar histórico acadêmico"');
        expect(markup).not.toContain('Diploma');
        expect(markup.indexOf('>Carteirinha<')).toBeLessThan(markup.indexOf('>Histórico<'));
        queryClient.clear();
    });

    test('mostra o motivo da recusa e limpa o erro ao baixar outro documento', async () => {
        const downloads: string[] = [];
        const anchor = Object.getPrototypeOf(document.createElement('a'));
        spies = [
            spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/ok'),
            spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined),
            spyOn(anchor, 'click').mockImplementation(function (this: HTMLAnchorElement) {
                downloads.push(this.download);
            })
        ];
        stubApi((request) => {
            if (request.url.endsWith('/grades')) {
                throw toApiError(422, { detail: 'Sem vínculo ativo.' });
            }
            return new Response('%PDF-1.7\n%%EOF', {
                headers: { 'content-type': 'application/pdf' }
            });
        });
        const queryClient = new QueryClient();
        const view = dom.testing.render(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );

        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Abrir minhas notas' }));
        expect((await view.findByRole('alert')).textContent).toBe('Sem vínculo ativo.');

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Baixar histórico acadêmico' })
        );
        await dom.testing.waitFor(() => expect(downloads).toEqual(['historico.pdf']));
        expect(view.queryByRole('alert')).toBeNull();
        queryClient.clear();
    });

    test.each(['Minhas notas', 'Atestado de matrícula'])(
        'abre %s na prévia de impressão e fecha',
        async (title) => {
            spies = [
                spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/ok'),
                spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
            ];
            stubApi(
                () =>
                    new Response('<html><body>Relatório</body></html>', {
                        headers: { 'content-type': 'text/html' }
                    })
            );
            const queryClient = new QueryClient();
            const view = dom.testing.render(
                <QueryClientProvider client={queryClient}>
                    <Downloads />
                </QueryClientProvider>
            );
            dom.testing.fireEvent.click(
                view.getByRole('button', { name: `Abrir ${title.toLowerCase()}` })
            );

            const preview = await view.findByRole('dialog', { name: title });
            expect(preview.querySelector('iframe')?.title).toBe(title);
            // `expect(elemento).toBeNull()` levaria segundos para serializar o iframe ao falhar.
            const closed = dom.testing.waitForElementToBeRemoved(() => view.queryByTitle(title));
            dom.testing.fireEvent.click(view.getByText('Fechar'));
            await closed;
            queryClient.clear();
        }
    );
});
