import type { Classroom, ClassroomPost } from '@followw/core/queries/classrooms.ts';
import type { Middleware } from 'openapi-fetch';

import {
    allClassroomsQueryOptions,
    classroomPostsQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { latestPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterContextProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import { AcademicCalendarContent } from '#/components/academic-calendar/AcademicCalendarContent';

import { useDom } from '../../helpers/dom';
import { renderWithRouter } from '../../helpers/router';

const dom = useDom();

const classroom: Classroom = {
    id: '1',
    sigaa_id: 101,
    number: '1',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0001', name: 'Disciplina' },
    professors: []
};
const assessment: ClassroomPost = {
    id: 'assessment:1',
    type: 'assessment',
    starts_on: '2026-11-23',
    title: 'Prova final',
    attachments: []
};
const setPosts = (client: QueryClient, id: string, posts: Partial<ClassroomPost>[]) =>
    client.setQueryData(
        classroomPostsQueryOptions(id).queryKey,
        posts.map((post) => ({ ...assessment, ...post }))
    );
const renderCalendar = (client: QueryClient, loggedIn = true, today = '2026-11-23') =>
    renderWithRouter(
        <QueryClientProvider client={client}>
            <AcademicCalendarContent today={today} loggedIn={loggedIn} />
        </QueryClientProvider>
    );

test('intercala avaliações das turmas matriculadas e datas oficiais do mês exibido', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        classroom,
        { ...classroom, id: '2', sigaa_id: 102, status: 'trancado' },
        { ...classroom, id: '3', sigaa_id: 103, status: 'pending_enrollment' }
    ] satisfies Classroom[]);
    setPosts(client, '1', [
        { id: 'assessment:2', starts_on: '2026-12-16', title: 'Entrega do projeto' },
        {},
        {},
        { id: 'assessment:3', starts_on: '2026-11-22', title: 'Prova passada' },
        { id: 'news:1', type: 'news', title: 'Notícia da turma' },
        { id: 'assessment:4', starts_on: null, title: 'Prova sem data' }
    ]);
    setPosts(client, '2', [{ title: 'Prova da turma trancada' }]);
    setPosts(client, '3', [{ title: 'Prova da matrícula pendente' }]);
    const html = renderCalendar(client);
    const dates = Array.from(html.matchAll(/<time dateTime="([^"]+)"/g), ([, date]) => date);
    expect(dates).toEqual([
        '2026-11-02',
        '2026-11-12',
        '2026-11-12',
        '2026-11-15',
        '2026-11-20',
        '2026-11-22',
        '2026-11-23'
    ]);
    expect(html).toContain('href="/turmas/1?tab=posts"');
    expect(html).toContain('Prova final');
    expect(html).not.toContain('Entrega do projeto');
    const pastExamDay = html.match(
        /<button\b[^>]*aria-label="22 de novembro de 2026: Prova passada"[^>]*>.*?<\/button>/
    )?.[0];
    expect(pastExamDay).toContain('data-slot="calendar-day-markers"');
    expect(pastExamDay).toContain('bg-info');
    expect(html).not.toContain('Prova da turma trancada');
    expect(html).not.toContain('Prova da matrícula pendente');
});

test('mantém a prova de 17/12 visível na virada de 18/12 para 19/12', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        { ...classroom, current: false, sigaa_id: null, status: 'concluido' }
    ] satisfies Classroom[]);
    setPosts(client, '1', [{ id: 'assessment:17', starts_on: '2026-12-17', title: 'Prova P3' }]);
    for (const today of ['2026-12-18', '2026-12-19']) {
        const html = renderCalendar(client, true, today);
        expect(html).toContain('aria-label="17 de dezembro de 2026: Prova P3"');
    }
});

test('acompanha o período visualizado ao navegar para o mês do semestre anterior', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        { ...classroom, current: false, sigaa_id: null, status: 'concluido' }
    ] satisfies Classroom[]);
    setPosts(client, '1', [{ id: 'assessment:17', starts_on: '2026-12-17', title: 'Prova P3' }]);
    const router = createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory()
    });
    const view = dom.testing.render(
        <RouterContextProvider router={router}>
            <QueryClientProvider client={client}>
                <AcademicCalendarContent today="2027-01-15" loggedIn />
            </QueryClientProvider>
        </RouterContextProvider>
    );

    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o mês anterior' }));
    expect(view.getByRole('button', { name: '17 de dezembro de 2026: Prova P3' })).toBeTruthy();
    expect(view.getByText('Prova P3')).toBeTruthy();
});

test('limita o histórico até o mesmo período do ano anterior sem buscar semestres mais antigos', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        {
            ...classroom,
            id: 'antiga-2026-1',
            semester: '2026.1',
            current: false,
            sigaa_id: null,
            status: 'concluido'
        },
        {
            ...classroom,
            id: 'limite-2026-2',
            semester: '2026.2',
            current: false,
            sigaa_id: null,
            status: 'concluido'
        }
    ] satisfies Classroom[]);
    setPosts(client, 'limite-2026-2', [
        { id: 'assessment:262', starts_on: '2026-07-28', title: 'Prova 2026.2' }
    ]);
    const router = createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory()
    });
    const view = dom.testing.render(
        <RouterContextProvider router={router}>
            <QueryClientProvider client={client}>
                <AcademicCalendarContent today="2027-09-10" loggedIn />
            </QueryClientProvider>
        </RouterContextProvider>
    );

    const prev = view.getByRole('button', { name: 'Ir para o mês anterior' });
    for (let step = 0; step < 14; step += 1) dom.testing.fireEvent.click(prev);

    expect(view.getByRole('grid').getAttribute('aria-label')).toBe('julho 2026');
    expect(prev.hasAttribute('disabled')).toBe(true);
    expect(view.getByRole('button', { name: '28 de julho de 2026: Prova 2026.2' })).toBeTruthy();
    expect(
        client.getQueryCache().find({
            queryKey: classroomPostsQueryOptions('antiga-2026-1').queryKey
        })
    ).toBeUndefined();
});

test('mostra datas públicas sem expor avaliações nem tarefas do cache quando não há login', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [classroom]);
    setPosts(client, '1', [
        {},
        {
            id: 'material:tarefa',
            type: 'material',
            material_kind: 'action',
            title: 'Lista privada',
            starts_on: '2026-11-20',
            ends_on: '2026-11-23'
        }
    ]);
    const html = renderCalendar(client, false);
    expect(html).toContain('Proclamação da República');
    expect(html).not.toContain('Prova final');
    expect(html).not.toContain('Lista privada');
    expect(html).not.toContain('Carregando as avaliações');
});

test('mostra o prazo final das tarefas das turmas com marcador próprio e link para a turma', () => {
    const client = new QueryClient();
    client.setQueryData(allClassroomsQueryOptions.queryKey, [classroom]);
    setPosts(client, '1', [
        {
            id: 'material:tarefa',
            type: 'material',
            material_kind: 'action',
            title: 'Relatório do laboratório',
            starts_on: '2026-11-20',
            ends_on: '2026-11-23'
        }
    ]);
    const html = renderCalendar(client);
    const taskDay = html.match(
        /<button\b[^>]*aria-label="23 de novembro de 2026: Relatório do laboratório"[^>]*>.*?<\/button>/
    )?.[0];
    expect(taskDay).toContain('bg-muted-foreground');
    expect(taskDay).not.toContain('bg-info');
    expect(html).toContain('Tarefas');
    expect(html).toContain('href="/turmas/1?tab=posts"');
    expect(html).toContain('Relatório do laboratório');
    expect(html).toContain('Tarefa · CIC0001 · Disciplina');
});

test('mantém as provas carregadas quando as postagens de outra turma falham', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        classroom,
        { ...classroom, id: '2', sigaa_id: 102 }
    ]);
    setPosts(client, '1', [{}]);
    setPosts(client, '2', []);
    client
        .getQueryCache()
        .find({ queryKey: classroomPostsQueryOptions('2').queryKey })!
        .setState({ status: 'error', data: undefined, error: new Error('Falha') });
    const html = renderCalendar(client);
    expect(html).toContain('Prova final');
    expect(html).toContain('Não foi possível carregar todas as avaliações.');
    expect(html).toContain('Tentar novamente');
});

test('tenta novamente só os posts com falha recuperável e preserva as avaliações carregadas', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(latestPostsQueryOptions.queryKey, { items: [], updating: false });
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        classroom,
        { ...classroom, id: '2', sigaa_id: 102 },
        { ...classroom, id: '3', sigaa_id: 103 }
    ] satisfies Classroom[]);
    setPosts(client, '1', [{}]);
    for (const [id, status] of [
        ['2', 502],
        ['3', 404]
    ] as const) {
        setPosts(client, id, []);
        client
            .getQueryCache()
            .find({ queryKey: classroomPostsQueryOptions(id).queryKey })!
            .setState({ status: 'error', data: undefined, error: new ApiError(status, 'Falha') });
    }
    const requests: string[] = [];
    const middleware: Middleware = {
        onRequest: ({ request }) => {
            requests.push(new URL(request.url).pathname);
            return Response.json([{ ...assessment, title: 'Prova recuperada' }]);
        }
    };
    apiClient.use(middleware);
    try {
        const router = createRouter({
            routeTree: createRootRoute(),
            history: createMemoryHistory()
        });
        const view = dom.testing.render(
            <RouterContextProvider router={router}>
                <QueryClientProvider client={client}>
                    <AcademicCalendarContent today="2026-11-23" loggedIn />
                </QueryClientProvider>
            </RouterContextProvider>
        );
        expect(requests).toEqual([]);
        expect(view.getByRole('link', { name: 'Prova final' })).toBeTruthy();
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Tentar novamente' }));

        expect(await view.findByRole('link', { name: 'Prova recuperada' })).toBeTruthy();
        expect(view.getByRole('link', { name: 'Prova final' })).toBeTruthy();
        expect(requests).toEqual(['/api/classrooms/2/posts']);
        expect(
            view.queryByRole('button', { name: 'Tentar novamente' })?.textContent
        ).toBeUndefined();
    } finally {
        dom.testing.cleanup();
        client.clear();
        apiClient.eject(middleware);
    }
});

test('exibe o calendário público enquanto carrega as avaliações pessoais', () => {
    const html = renderCalendar(new QueryClient());
    expect(html).toContain('Carregando as avaliações das turmas');
    expect(html).toContain('Proclamação da República');
});

test('uma falha nas turmas preserva as datas oficiais e oferece tentar novamente', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const key = allClassroomsQueryOptions.queryKey;
    client.setQueryData(key, []);
    client
        .getQueryCache()
        .find({ queryKey: key })!
        .setState({ status: 'error', data: undefined, error: new Error('Falha') });
    const html = renderCalendar(client);
    expect(html).toContain('Não foi possível carregar as turmas.');
    expect(html).toContain('Tentar novamente');
    expect(html).toContain('Proclamação da República');
});

test('aciona a verificação da home e atualiza prazos das turmas atuais quando a sincronização termina', async () => {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } }
    });
    client.setQueryData(allClassroomsQueryOptions.queryKey, [classroom] satisfies Classroom[]);
    setPosts(client, '1', [
        {
            id: 'material:tarefa',
            type: 'material',
            material_kind: 'action',
            title: 'Relatório do laboratório',
            starts_on: '2026-12-01',
            ends_on: '2026-12-10'
        }
    ]);
    let feedCalls = 0;
    const middleware: Middleware = {
        onRequest: ({ request }) => {
            const path = new URL(request.url).pathname;
            if (path.endsWith('/posts')) {
                if (path.includes('/classrooms/1/posts')) {
                    return Response.json([
                        {
                            ...assessment,
                            id: 'material:tarefa',
                            type: 'material',
                            material_kind: 'action',
                            title: 'Relatório do laboratório',
                            starts_on: '2026-12-01',
                            ends_on: '2026-12-12'
                        }
                    ]);
                }
                feedCalls += 1;
                return Response.json({ items: [], updating: feedCalls === 1 });
            }
            return Response.json({ detail: 'Rota inesperada' }, { status: 404 });
        }
    };
    apiClient.use(middleware);
    try {
        const router = createRouter({
            routeTree: createRootRoute(),
            history: createMemoryHistory()
        });
        const view = dom.testing.render(
            <RouterContextProvider router={router}>
                <QueryClientProvider client={client}>
                    <AcademicCalendarContent today="2026-12-07" loggedIn />
                </QueryClientProvider>
            </RouterContextProvider>
        );
        expect(
            view.getByRole('button', { name: '10 de dezembro de 2026: Relatório do laboratório' })
        ).toBeTruthy();
        await dom.testing.waitFor(() => expect(feedCalls).toBe(1));
        await client.invalidateQueries({ queryKey: latestPostsQueryOptions.queryKey });
        expect(
            await view.findByRole('button', {
                name: '12 de dezembro de 2026: Relatório do laboratório'
            })
        ).toBeTruthy();
    } finally {
        dom.testing.cleanup();
        client.clear();
        apiClient.eject(middleware);
    }
});
