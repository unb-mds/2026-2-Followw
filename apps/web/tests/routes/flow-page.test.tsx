import type { PublicCourse } from '@followw/core/queries/courses.ts';
import type { components } from '@followw/core/queries/schema.gen.ts';
import type { Middleware } from 'openapi-fetch';

import { getCurrentSemester } from '@followw/core/calendar.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import {
    curriculumOptionsQuery,
    curriculumQueryOptions
} from '@followw/core/queries/curriculum.ts';
import { toApiError } from '@followw/core/queries/errors.ts';
import { curriculum, type RawCurriculum } from '@followw/core/tests/helpers/curriculum.ts';
import { QueryClient, QueryClientProvider, environmentManager } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider
} from '@tanstack/react-router';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    setSystemTime,
    test
} from 'bun:test';
import { Window } from 'happy-dom';
import { NuqsAdapter } from 'nuqs/adapters/tanstack-router';
import { renderToString } from 'react-dom/server';

import { AppLayout } from '#/components/AppLayout';
import { CourseSection } from '#/components/search/CourseSection';
import { TurmaSection } from '#/components/search/TurmaSection';
import { validateFlowSearch } from '#/lib/curriculum/navigation';
import { parseRouterSearch, stringifyRouterSearch, validateSearch } from '#/lib/search-params';
import { meQueryOptions } from '#/queries/me';
import { Route } from '#/routes/_app/cursos.$id';

import { desktopBrowser } from '../helpers/desktop';
import { runLoader } from '../helpers/route';

let testing: typeof import('@testing-library/react/pure');
let browser: Window;
let width = 390;
let desktopDevice: ReturnType<typeof desktopBrowser>;
const originalGlobals = new Map<string, PropertyDescriptor | undefined>();
const wasServer = environmentManager.isServer();
class ViewportObserver implements ResizeObserver {
    static active = new Set<ViewportObserver>();
    target?: Element;
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
        this.target = target;
        ViewportObserver.active.add(this);
        this.emit();
    }
    disconnect() {
        this.target = undefined;
        ViewportObserver.active.delete(this);
    }
    unobserve() {
        this.disconnect();
    }
    emit() {
        desktopDevice?.resize();
        if (this.target)
            this.callback(
                [
                    {
                        target: this.target,
                        contentRect: new browser.DOMRectReadOnly(0, 0, width, 800),
                        borderBoxSize: [],
                        contentBoxSize: [],
                        devicePixelContentBoxSize: []
                    }
                ],
                this
            );
    }
}
beforeAll(async () => {
    environmentManager.setIsServer(() => false);
    browser = new Window({ url: 'http://localhost/buscar' });
    const globals = {
        window: browser,
        document: browser.document,
        navigator: browser.navigator,
        location: browser.location,
        history: browser.history,
        HTMLElement: browser.HTMLElement,
        HTMLInputElement: browser.HTMLInputElement,
        HTMLFormElement: browser.HTMLFormElement,
        Event: browser.Event,
        Element: browser.Element,
        Node: browser.Node,
        DocumentFragment: browser.DocumentFragment,
        MutationObserver: browser.MutationObserver,
        ResizeObserver: ViewportObserver,
        getComputedStyle: browser.getComputedStyle.bind(browser),
        requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
        cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
        scrollTo: browser.scrollTo.bind(browser),
        IS_REACT_ACT_ENVIRONMENT: true
    };
    for (const [key, value] of Object.entries(globals)) {
        originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
    desktopDevice = desktopBrowser(() => width);
    testing = await import('@testing-library/react/pure');
});
afterAll(async () => {
    desktopDevice.restore();
    environmentManager.setIsServer(() => wasServer);
    await browser.happyDOM.abort();
    for (const [key, descriptor] of originalGlobals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
    }
});
const user: components['schemas']['UserProfile'] = {
    name: 'Discente',
    registration: '1',
    photo: null,
    bio: null,
    unit: null,
    course: { id: 42, name: 'CURSO TESTE', shift: null },
    entry_semester: '2026.2',
    curriculum_sigaa_id: 1,
    transcript_synced_at: '2026-10-06T00:00:00Z',
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};
const rawMatrix: RawCurriculum = {
    sigaa_id: 1,
    code: '01',
    course_id: 42,
    entry_semester: '2026.2',
    valid_from: '2026.1',
    matrix: 'Teste',
    shift: null,
    periods: [
        { period: 1, subjects: [{ code: 'A', name: 'Base', hours: 60 }] },
        {
            period: 2,
            subjects: [
                { code: 'B', name: 'Avançada', hours: 30, prerequisites: [['A', 'EXTERNA']] }
            ]
        }
    ]
};
const matrix = curriculum(rawMatrix);
const courses: PublicCourse[] = [
    {
        id: 42,
        name: 'CURSO TESTE',
        sigaa_id: 100,
        degree: 'Bacharelado',
        shift: null,
        unit: { id: 1, code: 'UNI', name: 'UNIDADE' }
    },
    {
        id: 99,
        name: 'OUTRO CURSO',
        sigaa_id: 101,
        degree: 'Bacharelado',
        shift: null,
        unit: { id: 1, code: 'UNI', name: 'UNIDADE' }
    }
];
function SearchFixture() {
    return (
        <>
            <CourseSection
                page={{ items: courses, total: courses.length, page: 1, page_size: 25 }}
                q={null}
            />
            <TurmaSection
                subjects={[
                    {
                        code: 'A',
                        name: 'Base',
                        classrooms: [{ number: '01', semester: '2026.2', professors: [] }]
                    }
                ]}
            />
        </>
    );
}
function makeRouter(url: string, isServer = false) {
    const root = createRootRoute({
        component: () => (
            <NuqsAdapter>
                <Outlet />
            </NuqsAdapter>
        )
    });
    const app = createRoute({
        getParentRoute: () => root,
        id: '_app',
        component: () => (
            <AppLayout>
                <Outlet />
            </AppLayout>
        )
    });
    const search = createRoute({
        getParentRoute: () => app,
        path: '/buscar',
        component: SearchFixture,
        validateSearch
    });
    const flow = createRoute({
        getParentRoute: () => app,
        path: '/cursos/$id',
        params: Route.options.params,
        component: Route.options.component,
        validateSearch: validateFlowSearch,
        staticData: Route.options.staticData
    });
    return createRouter({
        isServer,
        routeTree: root.addChildren([app.addChildren([search, flow])]),
        history: createMemoryHistory({ initialEntries: [url] }),
        parseSearch: parseRouterSearch,
        stringifySearch: stringifyRouterSearch
    });
}
describe('fluxograma integrado', () => {
    let client: QueryClient;
    let middleware: Middleware;
    beforeEach(() => {
        setSystemTime(new Date('2026-10-20T12:00:00-03:00'));
        width = 390;
        client = new QueryClient({
            defaultOptions: { queries: { staleTime: Infinity, retry: false } }
        });
        client.setQueryData(meQueryOptions.queryKey, user);
        for (const course of courses)
            client.setQueryData(courseQueryOptions(course.id).queryKey, course);
        client.setQueryData(curriculumQueryOptions(42, '2026.2', 1).queryKey, matrix);
        client.setQueryData(
            curriculumQueryOptions(42, getCurrentSemester()?.semester).queryKey,
            matrix
        );
        client.setQueryData(allClassroomsQueryOptions.queryKey, [
            {
                id: 'A',
                number: '01',
                semester: '2026.2',
                professors: [],
                subject: { code: 'A', name: 'Base' },
                status: 'cursando',
                current: true,
                grade: null
            }
        ]);
        client.setQueryData(completedSubjectsQueryOptions.queryKey, {});
        middleware = {
            onRequest: () => Response.json({ detail: 'Indisponível' }, { status: 503 })
        };
        apiClient.use(middleware);
    });
    afterEach(() => {
        setSystemTime();
        testing.cleanup();
        client.clear();
        apiClient.eject(middleware);
    });
    async function renderPage(url = '/cursos/42?subject=A') {
        const router = makeRouter(url);
        await router.load();
        const page = testing.render(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        );
        return { ...page, router };
    }
    test('curso abre o fluxo, matéria mantém expansão da main e fechar volta à busca com texto e filtro', async () => {
        const page = await renderPage('/buscar?q=base&category=courses');
        const link = page.getByRole('link', { name: /Curso Teste/ });
        expect(page.queryByRole('link', { name: /A Base/ })).toBeNull();
        expect(page.queryByText('Ver turmas')).toBeNull();
        expect(link.querySelector('button')).toBeNull();
        testing.fireEvent.click(page.getByRole('button', { name: /A Base/ }));
        expect(page.router.state.location.pathname).toBe('/buscar');
        expect(await page.findByRole('button', { name: 'Detalhes da turma 01' })).toBeDefined();
        testing.fireEvent.click(link, { button: 0 });
        await page.findByRole('heading', { name: 'Fluxo acadêmico' });
        expect(page.router.state.location.pathname).toBe('/cursos/42');
        expect(page.router.state.location.search).toEqual({});
        expect(
            page.queryByRole('navigation', { name: 'Navegação principal do aplicativo' })
        ).toBeNull();
        testing.fireEvent.click(page.getByRole('link', { name: 'Voltar' }));
        await testing.waitFor(() => expect(page.router.state.location.pathname).toBe('/buscar'));
        expect(page.router.state.location.search).toMatchObject({
            q: 'base',
            category: 'courses'
        });
    });
    test('hidrata sem divergência e só monta o diagrama após conhecer a largura', async () => {
        const server = makeRouter('/cursos/42?subject=A', true);
        server.ssr = { manifest: undefined };
        await server.load();
        const container = document.createElement('div');
        container.innerHTML = renderToString(
            <QueryClientProvider client={client}>
                <RouterProvider router={server} />
            </QueryClientProvider>
        );
        document.body.append(container);
        expect(container.textContent).toContain('Preparando fluxo');
        expect(container.querySelector('svg[aria-label^="Pré-requisitos"]')).toBeNull();
        const router = makeRouter('/cursos/42?subject=A');
        router.ssr = { manifest: undefined };
        await router.load();
        const errors: string[] = [];
        const page = testing.render(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>,
            { container, hydrate: true, onRecoverableError: (error) => errors.push(String(error)) }
        );
        await page.findByRole('button', { name: /A, Base, Em curso/ });
        expect(errors).toEqual([]);
        expect(container.querySelectorAll('svg[aria-label^="Pré-requisitos"]')).toHaveLength(1);
    });
    test('acesso direto volta para busca sem depender do histórico', async () => {
        const page = await renderPage();
        const close = page.getByRole('link', { name: 'Voltar' });
        expect(close.textContent).toBe('');
        testing.fireEvent.click(close);
        await testing.waitFor(() => expect(page.router.state.location.pathname).toBe('/buscar'));
    });
    test('mobile mantém todos os semestres e a linha entre eles, rolando suavemente no seletor', async () => {
        const page = await renderPage();
        const region = await page.findByRole('region', { name: /um semestre por vez/ });
        expect(page.getByRole('button', { name: /A, Base, Em curso/ })).toBeDefined();
        expect(page.getByRole('button', { name: /B, Avançada/ })).toBeDefined();
        expect(region.querySelectorAll('[data-edge-id]')).toHaveLength(1);
        const calls: ScrollToOptions[] = [];
        region.scrollTo = (options?: ScrollToOptions | number) => {
            if (typeof options === 'object') calls.push(options);
        };
        testing.fireEvent.click(page.getByRole('button', { name: 'Próximo semestre' }));
        await page.findByRole('heading', { name: '2º semestre' });
        expect(calls).toEqual([{ left: expect.any(Number), behavior: 'smooth' }]);
        expect(calls[0].left).toBeGreaterThan(0);
    });
    test('rolagem horizontal do mobile atualiza o semestre exibido', async () => {
        const page = await renderPage();
        const region = await page.findByRole('region', { name: /um semestre por vez/ });
        await page.findByRole('heading', { name: '1º semestre' });
        region.scrollLeft = 10_000;
        testing.fireEvent.scroll(region);
        await page.findByRole('heading', { name: '2º semestre' });
        expect(
            page.getByRole('button', { name: 'Próximo semestre' }).hasAttribute('disabled')
        ).toBe(true);
    });
    test('mobile abre no semestre da matéria selecionada', async () => {
        const page = await renderPage('/cursos/42?subject=B');
        await page.findByRole('heading', { name: '2º semestre' });
    });
    test('mobile rola a página, e não o diagrama, até a matéria selecionada', async () => {
        const original = browser.scrollTo.bind(browser);
        const calls: ScrollToOptions[] = [];
        browser.scrollTo = (options?: ScrollToOptions | number) => {
            if (typeof options === 'object') calls.push(options);
        };
        try {
            const page = await renderPage('/cursos/42?subject=B');
            await page.findByRole('region', { name: /um semestre por vez/ });
            await testing.waitFor(() => expect(calls).toEqual([{ top: expect.any(Number) }]));
        } finally {
            browser.scrollTo = original;
        }
    });
    test('cliques rápidos no seletor avançam um semestre por clique', async () => {
        client.setQueryData(
            curriculumQueryOptions(42, '2026.2', 1).queryKey,
            curriculum({
                ...rawMatrix,
                periods: [
                    ...rawMatrix.periods,
                    { period: 3, subjects: [{ code: 'C', name: 'Final', hours: 30 }] }
                ]
            })
        );
        const page = await renderPage();
        const next = await page.findByRole('button', { name: 'Próximo semestre' });
        testing.act(() => {
            next.click();
            next.click();
        });
        await page.findByRole('heading', { name: '3º semestre' });
        const previous = page.getByRole('button', { name: 'Semestre anterior' });
        testing.act(() => {
            previous.click();
            previous.click();
            previous.click();
        });
        await page.findByRole('heading', { name: '1º semestre' });
    });
    test('animação após cliques rápidos não volta o seletor ao semestre intermediário', async () => {
        client.setQueryData(
            curriculumQueryOptions(42, '2026.2', 1).queryKey,
            curriculum({
                ...rawMatrix,
                periods: [
                    ...rawMatrix.periods,
                    { period: 3, subjects: [{ code: 'C', name: 'Final', hours: 30 }] }
                ]
            })
        );
        const page = await renderPage();
        const region = await page.findByRole('region', { name: /um semestre por vez/ });
        const next = page.getByRole('button', { name: 'Próximo semestre' });
        testing.act(() => {
            next.click();
            next.click();
        });
        await page.findByRole('heading', { name: '3º semestre' });
        const columns = region.querySelectorAll<HTMLElement>('.snap-center');
        const centerOn = (column: number) => {
            region.scrollLeft = Number.parseFloat(columns[column].style.left) - width / 2;
            testing.fireEvent.scroll(region);
        };
        centerOn(1);
        expect(page.getByRole('heading', { name: '3º semestre' })).toBeDefined();
        centerOn(2);
        testing.fireEvent.pointerDown(region);
        centerOn(1);
        await page.findByRole('heading', { name: '2º semestre' });
    });
    function renderOwnCourse(entry: string) {
        const student: components['schemas']['UserProfile'] = { ...user, entry_semester: entry };
        client.setQueryData(meQueryOptions.queryKey, student);
        client.setQueryData(curriculumQueryOptions(42, entry, 1).queryKey, matrix);
        return renderPage('/cursos/42');
    }
    test('mobile mantém o período do semestre anterior durante o verão', async () => {
        setSystemTime(new Date('2026-12-20T12:00:00-03:00'));
        const page = await renderOwnCourse('2026.1');
        await page.findByRole('heading', { name: '2º semestre' });
        expect(page.queryByText(/Período atual indisponível/)).toBeNull();
    });
    test('mobile abre o curso do aluno no semestre atual sem depender da matéria selecionada', async () => {
        const page = await renderOwnCourse('2026.1');
        await page.findByRole('heading', { name: '2º semestre' });
        testing.fireEvent.click(page.getByRole('button', { name: 'Semestre anterior' }));
        await page.findByRole('heading', { name: '1º semestre' });
        expect(page.getByRole('button', { name: /A, Base, Em curso/ })).toBeDefined();
    });
    test('desktop mostra todas as linhas e isola temporariamente as relações durante hover', async () => {
        width = 1440;
        client.setQueryData(
            curriculumQueryOptions(42, '2026.2', 1).queryKey,
            curriculum({
                ...rawMatrix,
                periods: [
                    {
                        period: 1,
                        subjects: [
                            { code: 'A', name: 'Base', corequisites: [['C']] },
                            { code: 'C', name: 'Prática' },
                            { code: 'X', name: 'Isolada' }
                        ]
                    },
                    {
                        period: 2,
                        subjects: [
                            { code: 'B', name: 'Avançada', prerequisites: [['A']] },
                            { code: 'Y', name: 'Outra cadeia', prerequisites: [['X']] }
                        ]
                    },
                    { period: 3, subjects: [{ code: 'E', name: 'Final', prerequisites: [['B']] }] }
                ]
            })
        );
        const page = await renderPage('/cursos/42');
        const card = await page.findByRole('button', { name: /B, Avançada/ });
        const edges = () =>
            Array.from(page.container.querySelectorAll('[data-edge-id]'), (element) =>
                element.getAttribute('data-edge-id')
            );
        expect(edges()).toHaveLength(4);
        testing.fireEvent.pointerEnter(card, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(3);
        expect(edges().some((id) => id?.includes(':Y:'))).toBe(false);
        const corequisite = page.container.querySelector(
            '[data-relation="corequisite"] path[marker-start]'
        );
        expect(corequisite?.getAttribute('marker-start')).toBe(
            page.container
                .querySelector('[data-relation="corequisite"] path[marker-end]')
                ?.getAttribute('marker-end')
        );
        expect(corequisite?.getAttribute('stroke')).toBe('currentColor');
        testing.fireEvent.click(card, { button: 0 });
        expect(edges()).toHaveLength(3);
        testing.fireEvent.pointerLeave(card, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(4);
        // o clique abre os detalhes em modal, que deixa o resto inerte
        const other = page.getByRole('button', { name: /X, Isolada/, hidden: true });
        testing.fireEvent.pointerEnter(other, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(1);
        expect(edges()[0]).toContain(':Y:');
        testing.fireEvent.pointerLeave(other, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(4);
        testing.fireEvent.pointerMove(card, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(3);
        testing.fireEvent.pointerCancel(card, { pointerType: 'mouse' });
        expect(edges()).toHaveLength(4);
        testing.fireEvent.pointerEnter(card, { pointerType: 'touch' });
        testing.fireEvent.pointerMove(card, { pointerType: 'touch' });
        expect(edges()).toHaveLength(4);
        testing.fireEvent.pointerEnter(card, { pointerType: 'pen' });
        expect(edges()).toHaveLength(3);
        testing.fireEvent.pointerLeave(card, { pointerType: 'pen' });
        expect(edges()).toHaveLength(4);
        testing.fireEvent.focus(card);
        expect(edges()).toHaveLength(4);
        testing.fireEvent.blur(card);
        expect(edges()).toHaveLength(4);
    });
    test('falha de histórico mantém matriz e estado desconhecido', async () => {
        client.removeQueries({ queryKey: allClassroomsQueryOptions.queryKey });
        const page = await renderPage();
        await page.findByText(/Histórico indisponível. Os estados/);
        await page.findByRole('button', { name: /A, Base, Histórico indisponível/ });
        expect(page.queryByRole('list', { name: 'Legenda dos estados acadêmicos' })).toBeNull();
    });
    test('falha de atualização mantém matriz salva e avisa', async () => {
        const options = curriculumQueryOptions(42, '2026.2', 1);
        client.setQueryData(options.queryKey, matrix, { updatedAt: 1 });
        client.setQueryDefaults(options.queryKey, { staleTime: 0 });
        const page = await renderPage();
        await page.findByText(/Não foi possível atualizar a matriz/);
        expect(page.getByRole('button', { name: /A, Base/ })).toBeDefined();
    });
    test('falha inicial de matriz oferece tentativa e mantém o botão de voltar', async () => {
        client.removeQueries({ queryKey: curriculumQueryOptions(42, '2026.2', 1).queryKey });
        const page = await renderPage();
        await page.findByText('Não foi possível carregar a matriz curricular.');
        expect(page.getByRole('link', { name: 'Voltar' })).toBeDefined();
        expect(page.queryByRole('button', { name: /Ver requisitos/ })).toBeNull();
    });
    test('abre a matriz do outro curso clicado sem aplicar estados do curso do aluno', async () => {
        const semester = getCurrentSemester()!.semester;
        client.setQueryData(curriculumQueryOptions(99, semester).queryKey, {
            ...matrix,
            course_id: 99
        });
        const page = await renderPage('/buscar?q=curso');
        testing.fireEvent.click(page.getByRole('link', { name: /Outro Curso/ }), { button: 0 });
        await page.findByRole('heading', { name: 'OUTRO CURSO' });
        await page.findByRole('button', { name: /A, Base/ });
        expect(page.router.state.location.pathname).toBe('/cursos/99');
        expect(page.router.state.location.search).not.toHaveProperty('curso');
        expect(page.queryByRole('list', { name: 'Legenda dos estados acadêmicos' })).toBeNull();
        expect(page.queryByText(/Período atual indisponível/)).toBeNull();
    });
    test('sem matriz oficial permite escolha manual e não exibe fluxo estimado', async () => {
        client.setQueryData(meQueryOptions.queryKey, { ...user, curriculum_sigaa_id: null });
        client.setQueryData(curriculumOptionsQuery(42).queryKey, [matrix]);
        const page = await renderPage('/cursos/42');
        await page.findByText(/Matriz oficial não identificada/);
        expect(page.getByLabelText('Escolher matriz curricular')).toBeTruthy();
        expect(page.queryByRole('button', { name: /A, Base/ })).toBeNull();
        await testing.act(async () => {
            page.router.history.push('/cursos/42?matrix=1');
            await page.router.load();
        });
        await page.findByRole('button', { name: /A, Base/ });
    });
    test('resolve a matriz pelo perfil mesmo se as menções falharem', async () => {
        client.setQueryData(meQueryOptions.queryKey, {
            ...user,
            curriculum_sigaa_id: null,
            transcript_synced_at: null
        });
        client.removeQueries({ queryKey: completedSubjectsQueryOptions.queryKey });
        const calls: Request[] = [];
        middleware.onRequest = ({ request }) => {
            calls.push(request);
            if (new URL(request.url).pathname.endsWith('/subjects'))
                throw toApiError(502, { detail: 'Menções indisponíveis' });
            return Response.json(user);
        };
        await runLoader(Route, { params: { id: 42 }, context: { queryClient: client } });
        expect(calls.map((request) => new URL(request.url).pathname)).toEqual([
            '/api/me',
            '/api/me/subjects'
        ]);
        expect(calls[0].headers.get('Cache-Control')).toBe('max-age=604800');
        const page = await renderPage('/cursos/42');
        await page.findByRole('button', { name: /A, Base/ });
        expect(page.queryByText(/Escolha uma matriz/)).toBeNull();
    });
    test('com perfil pendente vencido aguarda a revalidação em voo antes de pedir max-age', async () => {
        const pendingUser = { ...user, curriculum_sigaa_id: null, transcript_synced_at: null };
        client.setQueryDefaults(meQueryOptions.queryKey, { staleTime: 60_000 });
        client.setQueryData(meQueryOptions.queryKey, pendingUser, {
            updatedAt: Date.now() - 61_000
        });
        const headers: (string | null)[] = [];
        const first = Promise.withResolvers<Response>();
        middleware.onRequest = ({ request }) => {
            const cacheControl = request.headers.get('Cache-Control');
            headers.push(cacheControl);
            return cacheControl ? Response.json(user) : first.promise;
        };
        const loading = runLoader(Route, { params: { id: 42 }, context: { queryClient: client } });
        await Promise.resolve();
        first.resolve(Response.json(pendingUser));
        await loading;
        expect(headers).toEqual([null, 'max-age=604800']);
        const page = await renderPage('/cursos/42');
        await page.findByRole('button', { name: /A, Base/ });
    });
    test('com perfil pendente vencido reaproveita a matriz se a revalidação em voo já a trouxer', async () => {
        const pendingUser = { ...user, curriculum_sigaa_id: null, transcript_synced_at: null };
        client.setQueryDefaults(meQueryOptions.queryKey, { staleTime: 60_000 });
        client.setQueryData(meQueryOptions.queryKey, pendingUser, {
            updatedAt: Date.now() - 61_000
        });
        const headers: (string | null)[] = [];
        middleware.onRequest = ({ request }) => {
            headers.push(request.headers.get('Cache-Control'));
            return Response.json(user);
        };
        await runLoader(Route, { params: { id: 42 }, context: { queryClient: client } });
        expect(headers).toEqual([null]);
        expect(client.getQueryData(meQueryOptions.queryKey)?.curriculum_sigaa_id).toBe(1);
    });
    test('matriz na URL dispensa revalidação do perfil pendente', async () => {
        client.setQueryData(meQueryOptions.queryKey, {
            ...user,
            curriculum_sigaa_id: null,
            transcript_synced_at: null
        });
        const calls: string[] = [];
        middleware.onRequest = ({ request }) => {
            calls.push(new URL(request.url).pathname);
            return Response.json(user);
        };
        await runLoader(Route, {
            params: { id: 42 },
            deps: { matrix: 1 },
            context: { queryClient: client }
        });
        expect(calls).toEqual([]);
    });
    test('oferece escolha manual enquanto o histórico ainda está indisponível', async () => {
        client.setQueryData(meQueryOptions.queryKey, {
            ...user,
            curriculum_sigaa_id: null,
            transcript_synced_at: null
        });
        client.setQueryData(curriculumOptionsQuery(42).queryKey, [matrix]);
        const page = await renderPage('/cursos/42');
        await page.findByText(/Histórico ainda indisponível/);
        expect(page.getByLabelText('Escolher matriz curricular')).toBeTruthy();
    });
    test('carrega as alternativas antes de oferecer escolha manual', async () => {
        client.setQueryData(meQueryOptions.queryKey, { ...user, curriculum_sigaa_id: null });
        client.removeQueries({ queryKey: curriculumOptionsQuery(42).queryKey });
        const { promise, resolve } = Promise.withResolvers<Response>();
        middleware.onRequest = () => promise;
        const page = await renderPage('/cursos/42');
        await page.findByText(/Carregando matrizes/);
        expect(page.queryByText(/Escolha uma matriz/)).toBeNull();
        resolve(Response.json([matrix]));
        await page.findByLabelText('Escolher matriz curricular');
    });
    test('dispensa aparece no fluxo sem uma turma vinculada', async () => {
        client.setQueryData(completedSubjectsQueryOptions.queryKey, {
            A: { status: 'dispensed', hours: 60 }
        });
        client.setQueryData(allClassroomsQueryOptions.queryKey, []);
        const page = await renderPage('/cursos/42');
        await page.findByRole('button', { name: /A, Base, Dispensada/ });
    });

    test.each([404, 503])(
        'sem opções de matriz trata a resposta %i sem mandar escolher',
        async (status) => {
            client.setQueryData(meQueryOptions.queryKey, { ...user, curriculum_sigaa_id: null });
            client.removeQueries({ queryKey: curriculumOptionsQuery(42).queryKey });
            middleware.onRequest = () => {
                throw toApiError(status, { detail: 'Indisponível' });
            };
            const page = await renderPage('/cursos/42');
            if (status === 404) await page.findByText(/Não há matrizes disponíveis/);
            else await page.findByRole('button', { name: 'Tentar novamente' });
            expect(page.queryByText(/Escolha uma matriz/)).toBeNull();
        }
    );
    test('matéria cumprida no histórico aparece como concluída sem turma', async () => {
        width = 1200;
        client.setQueryData(completedSubjectsQueryOptions.queryKey, {
            A: { status: 'fulfilled', hours: 60 }
        });
        client.setQueryData(allClassroomsQueryOptions.queryKey, []);
        const page = await renderPage('/cursos/42');
        await page.findByRole('button', { name: /A, Base, Concluída/ });
    });
    test('falha das matérias concluídas mantém matriz e estado desconhecido', async () => {
        client.removeQueries({ queryKey: completedSubjectsQueryOptions.queryKey });
        const page = await renderPage();
        await page.findByRole('button', { name: /A, Base, Histórico indisponível/ });
    });
    describe('outro curso com aluno logado', () => {
        beforeEach(() => {
            width = 1200;
            client.setQueryData(
                curriculumQueryOptions(99, getCurrentSemester()!.semester).queryKey,
                {
                    ...matrix,
                    course_id: 99
                }
            );
        });
        test('aplica o histórico do aluno aos cards', async () => {
            const page = await renderPage('/cursos/99');
            await page.findByRole('button', { name: /A, Base, Em curso/ });
        });
        test.each([390, 1200])(
            'exibe integralização e download no resumo em %i px',
            async (screenWidth) => {
                width = screenWidth;
                client.setQueryData(
                    curriculumQueryOptions(99, getCurrentSemester()!.semester).queryKey,
                    {
                        ...matrix,
                        course_id: 99,
                        total_workload: 240,
                        required_workload: 120,
                        optional_min_workload: 120,
                        complementary_min_workload: 0,
                        elective_max_workload: 60
                    }
                );
                client.setQueryData(completedSubjectsQueryOptions.queryKey, {
                    A: { status: 'approved', hours: 60 }
                });
                const page = await renderPage('/cursos/99');
                await page.findByRole('button', { name: /A, Base, Concluída/ });
                const summary = page.getByRole('region', { name: 'Informações do curso' });
                const progress = await testing
                    .within(summary)
                    .findByText('Integralização estimada: 60h de 240h (25%)');
                const download = page.getByRole('button', { name: 'Baixar fluxograma' });
                expect(summary.contains(download)).toBe(true);
                expect(progress).toBeTruthy();
            }
        );
        test('não calcula atraso', async () => {
            const page = await renderPage('/cursos/99');
            await page.findByRole('button', { name: /A, Base, Em curso/ });
            expect(page.queryByRole('button', { name: /Atrasada/ })).toBeNull();
        });
    });
    test('visitante abre o curso do catálogo sem exigir login', async () => {
        client.setQueryData(meQueryOptions.queryKey, null);
        const page = await renderPage('/cursos/42');
        await page.findByRole('heading', { name: 'CURSO TESTE' });
        await page.findByRole('button', { name: 'A, Base. Ver requisitos' });
        expect(page.getByRole('button', { name: /A, Base/ }).textContent).toContain(
            '60 h · 4 créditos'
        );
        expect(page.queryByText(/Histórico indisponível/)).toBeNull();
    });
    test('curso fora do catálogo informa que não foi encontrado', async () => {
        apiClient.eject(middleware);
        middleware = {
            onRequest: () => {
                throw toApiError(404, { detail: 'Curso não encontrado.' });
            }
        };
        apiClient.use(middleware);
        const page = await renderPage('/cursos/7');
        await page.findByText('Curso não encontrado no catálogo.');
        expect(page.queryByText('Não foi possível carregar o curso.')).toBeNull();
    });
    test('visitante consegue voltar de um curso acessado diretamente pelo caminho', async () => {
        client.setQueryData(meQueryOptions.queryKey, null);
        const page = await renderPage('/cursos/42');
        await page.findByRole('heading', { name: 'CURSO TESTE' });
        testing.fireEvent.click(page.getByRole('link', { name: 'Voltar' }));
        await testing.waitFor(() => expect(page.router.state.location.pathname).toBe('/buscar'));
    });
});
