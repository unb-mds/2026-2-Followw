import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { toApiError } from '@followw/core/queries/errors.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { DocumentDownloads } from '#/components/profile/DocumentDownloads';
import { useDownloadDocument } from '#/queries/documents';

import { useDom } from '../../helpers/dom';

const dom = useDom();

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
    test('oferece carteirinha, histórico e relatórios para download direto antes do diploma', () => {
        const queryClient = new QueryClient();
        const markup = renderToStaticMarkup(
            <QueryClientProvider client={queryClient}>
                <Downloads />
            </QueryClientProvider>
        );
        expect(markup.match(/<button\b/g)).toHaveLength(5);
        expect(markup).toContain('aria-label="Baixar atestado de matrícula"');
        expect(markup).toContain('aria-label="Baixar minhas notas"');
        expect(markup).toContain('aria-label="Baixar carteirinha estudantil"');
        expect(markup).toContain('aria-label="Baixar histórico acadêmico"');
        expect(markup).not.toContain('Visualizar');
        expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Baixar diploma"/);
        expect(markup.indexOf('>Carteirinha<')).toBeLessThan(markup.indexOf('>Histórico<'));
        expect(markup.indexOf('>Histórico<')).toBeLessThan(markup.indexOf('>Diploma<'));
        queryClient.clear();
    });

    test('exibe mensagens para 422, 429 e 503 e limpa o erro ao baixar outro documento', async () => {
        const downloads: string[] = [];
        const anchor = Object.getPrototypeOf(document.createElement('a'));
        spies = [
            spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/ok'),
            spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined),
            spyOn(anchor, 'click').mockImplementation(function (this: HTMLAnchorElement) {
                downloads.push(this.download);
            })
        ];
        let step = 0;
        stubApi(() => {
            step += 1;
            if (step === 1) throw toApiError(422, { detail: 'Sem vínculo ativo.' });
            if (step === 2) throw toApiError(429, { detail: 'Too many requests' });
            if (step === 3) {
                throw toApiError(503, {
                    detail: 'Impressão indisponível. Tente novamente em instantes.'
                });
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

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Baixar carteirinha estudantil' })
        );
        expect((await view.findByRole('alert')).textContent).toBe('Sem vínculo ativo.');

        dom.testing.fireEvent.click(
            view.getByRole('button', { name: 'Baixar atestado de matrícula' })
        );
        await dom.testing.waitFor(() => {
            expect(view.getByRole('alert').textContent).toContain('Aguarde um instante');
        });
        expect(view.queryByText('Sem vínculo ativo.')).toBeNull();

        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Baixar minhas notas' }));
        await dom.testing.waitFor(() => {
            expect(view.getByRole('alert').textContent).toBe(
                'Impressão indisponível. Tente novamente em instantes.'
            );
        });

        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Baixar minhas notas' }));
        await dom.testing.waitFor(() => {
            expect(downloads).toEqual(['minhas-notas.pdf']);
        });
        expect(view.queryByRole('alert')).toBeNull();
        queryClient.clear();
    });
});
