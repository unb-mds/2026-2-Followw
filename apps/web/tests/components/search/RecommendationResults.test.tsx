import type { CatalogSubject } from '@followw/core/queries/subjects.ts';
import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterProvider,
    createRootRoute,
    createRouter,
    createMemoryHistory
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { renderToStaticMarkup } from 'react-dom/server';

import { RecommendationReasons } from '#/components/search/RecommendationWhy';
import { SubjectResults } from '#/components/search/SubjectResults';
import { meQueryOptions } from '#/queries/me';

import { useDom } from '../../helpers/dom';

const dom = useDom('http://localhost/buscar');
const result: CatalogSubject[] = [
    {
        code: 'FGA0001',
        name: 'Matéria recomendada',
        hours: 60,
        unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
        prerequisites: [
            [{ code: 'MAT0001', subject: { code: 'MAT0001', name: 'Requisito do catálogo' } }]
        ],
        corequisites: null,
        equivalences: null,
        kind: 'mandatory',
        recommendation: {
            reasons: [
                { code: 'target_period' },
                { code: 'required' },
                { code: 'chain_width', value: 2 },
                { code: 'chain_length', value: 1 },
                { code: 'hours', value: 60 }
            ]
        },
        classrooms: [
            {
                sigaa_id: null,
                number: '01',
                semester: '2026.2',
                schedule: '24M12',
                room: 'S1',
                professors: [],
                vacancies: 40,
                occupied: 40
            },
            {
                sigaa_id: null,
                number: '02',
                semester: '2026.2',
                schedule: null,
                room: null,
                professors: [],
                vacancies: null,
                occupied: null
            }
        ]
    }
];

const subjectPage = (items: CatalogSubject[], number = 1) => ({
    items: items.slice((number - 1) * 25, number * 25),
    total: items.length,
    page: number,
    page_size: 25
});

const query = { recommended: true, offered: true } as const;

describe('resultados das recomendadas', () => {
    let client: QueryClient;
    let middleware: Middleware;
    let response: (url: URL) => Response | Promise<Response>;
    let requests: Request[];
    beforeEach(() => {
        client = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: 60_000 } }
        });
        client.setQueryData(meQueryOptions.queryKey, null);
        requests = [];
        response = () => Response.json(subjectPage(result));
        middleware = {
            onRequest: ({ request }) => {
                if (new URL(request.url).pathname.endsWith('/me')) return Response.json(null);
                requests.push(request);
                return response(new URL(request.url));
            }
        };
        apiClient.use(middleware);
    });
    afterEach(() => {
        client.clear();
        apiClient.eject(middleware);
    });
    const renderSection = async (
        params: React.ComponentProps<typeof SubjectResults>['query'] = query
    ) => {
        const root = createRootRoute({
            component: () => (
                <NuqsTestingAdapter>
                    <SubjectResults query={params} title="Matérias recomendadas" />
                </NuqsTestingAdapter>
            )
        });
        const router = createRouter({
            routeTree: root,
            history: createMemoryHistory({ initialEntries: ['/'] })
        });
        await router.load();
        return dom.testing.render(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        );
    };
    async function expectNormalRefresh(page: string | null) {
        await dom.testing.waitFor(() => expect(requests).toHaveLength(page ? 3 : 2));
        const request = requests[requests.length - 1];
        const url = new URL(request.url);
        expect(url.pathname.endsWith('/public/subjects')).toBe(true);
        expect(url.searchParams.get('page')).toBe(page);
        expect(url.searchParams.get('recommended')).toBe('true');
        expect(request.cache).not.toBe('reload');
        expect(request.headers.get('Cache-Control')).toBeNull();
    }
    test('busca as recomendadas e exibe motivos e turmas nos detalhes', async () => {
        const page = await renderSection();
        await dom.testing.waitFor(() =>
            expect(page.getByRole('button', { name: /FGA0001/ })).toBeDefined()
        );
        const request = new URL(requests[0].url);
        expect(request.pathname.endsWith('/public/subjects')).toBe(true);
        expect(Object.fromEntries(request.searchParams)).toEqual({
            recommended: 'true',
            offered: 'true'
        });
        expect(page.getByRole('button', { name: /FGA0001/ }).textContent).toContain('2 turmas');
        expect(page.getByRole('button', { name: /FGA0001/ }).textContent).toContain('Obrigatória');
        expect(page.queryByText('104 pontos')).toBeNull();
        dom.testing.fireEvent.click(page.getByRole('button', { name: /FGA0001/ }));
        await dom.testing.waitFor(() =>
            expect(page.getByRole('button', { name: 'Por que esta matéria?' })).toBeDefined()
        );
        expect(page.queryByRole('list', { name: 'Critérios atendidos' })).toBeNull();
        const classrooms = page.getAllByRole('button', { name: /^Detalhes da turma/ });
        expect(classrooms).toHaveLength(2);
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Por que esta matéria?' }), {
            button: 0
        });
        expect(
            page
                .getByRole('button', { name: 'Por que esta matéria?', hidden: true })
                .getAttribute('aria-expanded')
        ).toBe('true');
        const criteria = document.createElement('div');
        criteria.innerHTML = renderToStaticMarkup(<RecommendationReasons subject={result[0]} />);
        expect(Array.from(criteria.querySelectorAll('li'), (item) => item.textContent)).toEqual([
            'Próximo período do fluxo',
            'Obrigatória',
            'É pré-requisito de 2 disciplinas',
            'Inicia uma cadeia de 1 semestre',
            'Carga horária de 60 horas'
        ]);
        expect(classrooms[0].getAttribute('aria-haspopup')).toBe('dialog');
        dom.testing.fireEvent.click(classrooms[0]);
        await dom.testing.waitFor(() =>
            expect(classrooms[0].getAttribute('aria-expanded')).toBe('true')
        );
        await expectNormalRefresh(null);
    });
    test('com available pede só as disponíveis à API', async () => {
        const page = await renderSection({ ...query, available: true });
        await dom.testing.waitFor(() =>
            expect(page.getByRole('button', { name: /FGA0001/ })).toBeDefined()
        );
        expect(new URL(requests[0].url).searchParams.get('available')).toBe('true');
    });
    test('abrir os detalhes atualiza o requisito no cache sem forçar o SIGAA', async () => {
        const options = subjectsQueryOptions(query);
        const saved = { ...result[0], prerequisites: [[{ code: 'MAT0001', subject: null }]] };
        response = () => Response.json(subjectPage([saved]));
        const page = await renderSection();
        dom.testing.fireEvent.click(await page.findByRole('button', { name: /FGA0001/ }));
        response = () => Response.json(subjectPage(result));
        dom.testing.fireEvent.click(
            await page.findByRole('button', { name: 'Detalhes da turma 01' })
        );
        await expectNormalRefresh(null);
        await dom.testing.waitFor(() =>
            expect(client.getQueryData(options.queryKey)).toEqual(subjectPage(result))
        );
    });
    test('exibe 25 recomendadas e pede a página seguinte ao servidor', async () => {
        const all = Array.from({ length: 30 }, (_, index) => ({
            ...result[0],
            code: `FGA${String(index).padStart(4, '0')}`
        }));
        response = (url) =>
            Response.json(subjectPage(all, Number(url.searchParams.get('page') ?? 1)));
        const page = await renderSection();
        const items = () => page.container.querySelectorAll('[data-slot="accordion-item"]');
        await dom.testing.waitFor(() => expect(items()).toHaveLength(25));
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Mostrar mais' }));
        await dom.testing.waitFor(() => expect(items()).toHaveLength(30));
        expect(requests.map((request) => new URL(request.url).searchParams.get('page'))).toEqual([
            null,
            '2'
        ]);
        expect(page.queryByRole('button', { name: 'Mostrar mais' })).toBeNull();
        dom.testing.fireEvent.click(page.getByRole('button', { name: /FGA0029/ }));
        dom.testing.fireEvent.click(
            (await page.findAllByRole('button', { name: /^Detalhes da turma/ }))[0]
        );
        await expectNormalRefresh('2');
    });
    test('erro inicial permite tentar novamente', async () => {
        response = () => Response.json({ detail: 'Indisponível' }, { status: 503 });
        const page = await renderSection();
        await dom.testing.waitFor(() =>
            expect(page.getByText('Não foi possível carregar suas recomendações.')).toBeDefined()
        );
        response = () => Response.json(subjectPage(result));
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Tentar novamente' }));
        await dom.testing.waitFor(() =>
            expect(page.getByRole('button', { name: /FGA0001/ })).toBeDefined()
        );
    });
    test('carregamento não apresenta resultado vazio antes da resposta', async () => {
        let resolve!: (value: Response) => void;
        response = () =>
            new Promise((done) => {
                resolve = done;
            });
        const page = await renderSection();
        await dom.testing.waitFor(() =>
            expect(page.getByText('Buscando recomendações…')).toBeDefined()
        );
        expect(page.queryByText(/Nenhuma matéria recomendada/)).toBeNull();
        await dom.testing.act(async () => resolve(Response.json(subjectPage([]))));
        await dom.testing.waitFor(() =>
            expect(page.getByText(/Nenhuma matéria recomendada/)).toBeDefined()
        );
    });
});
