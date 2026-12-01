import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type { FeedPost } from '@followw/core/queries/posts.ts';

import { getSemester } from '@followw/core/calendar.ts';
import { semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { latestPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { AcademicCalendarContent } from '#/components/academic-calendar/AcademicCalendarContent';

import { renderWithRouter } from '../../helpers/router';

const semester = getSemester('2026.2')!;
const classroom: Classroom = {
    id: '1',
    sigaa_id: 101,
    number: '1',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0001', name: 'Disciplina' },
    professors: []
};
const assessment: FeedPost['post'] = {
    id: 'assessment:1',
    type: 'assessment',
    classroom_sigaa_id: 101,
    starts_on: '2026-11-23',
    title: 'Prova final',
    attachments: []
};
const feed = (posts: Partial<FeedPost['post']>[]) => ({
    items: posts.map((post): FeedPost => ({ classroom, post: { ...assessment, ...post } })),
    updating: false
});
const renderCalendar = (client: QueryClient, loggedIn = true) =>
    renderWithRouter(
        <QueryClientProvider client={client}>
            <AcademicCalendarContent today="2026-11-23" semester={semester} loggedIn={loggedIn} />
        </QueryClientProvider>
    );

test('intercala avaliações das turmas matriculadas e datas oficiais no limite de oito itens', () => {
    const client = new QueryClient();
    client.setQueryData(semesterClassroomsQueryOptions('2026.2').queryKey, [
        classroom,
        { ...classroom, id: '2', sigaa_id: 102, status: 'trancado' },
        { ...classroom, id: '3', sigaa_id: 103, status: 'pending_enrollment' }
    ] satisfies Classroom[]);
    client.setQueryData(
        latestPostsQueryOptions.queryKey,
        feed([
            { starts_on: '2026-12-16', title: 'Entrega do projeto' },
            {},
            {},
            { starts_on: '2026-11-22', title: 'Prova passada' },
            { classroom_sigaa_id: 102, title: 'Prova da turma trancada' },
            { classroom_sigaa_id: 103, title: 'Prova da matrícula pendente' },
            { classroom_sigaa_id: null, title: 'Atividade sem turma' },
            { type: 'news', title: 'Notícia da turma' },
            { starts_on: null, title: 'Prova sem data' }
        ])
    );
    const html = renderCalendar(client);
    const dates = Array.from(html.matchAll(/<time dateTime="([^"]+)"/g), ([, date]) => date);
    expect(dates).toEqual([
        '2026-11-23',
        '2026-12-14',
        '2026-12-16',
        '2026-12-18',
        '2026-12-19',
        '2026-12-21',
        '2026-12-24',
        '2026-12-25'
    ]);
    expect(html).toContain('href="/turmas/1?tab=posts"');
    expect(html).toContain('Prova final');
    expect(html).toContain('Entrega do projeto');
    expect(html).toContain('Prova passada');
    expect(html).not.toContain('Prova da turma trancada');
    expect(html).not.toContain('Prova da matrícula pendente');
});

test('mostra datas públicas sem expor avaliações do cache quando não há login', () => {
    const client = new QueryClient();
    client.setQueryData(semesterClassroomsQueryOptions('2026.2').queryKey, [classroom]);
    client.setQueryData(latestPostsQueryOptions.queryKey, feed([{}]));
    const html = renderCalendar(client, false);
    expect(html).toContain('Término do Período de Aulas');
    expect(html).toContain('Natal');
    expect(html).not.toContain('Prova final');
    expect(html).not.toContain('Carregando as avaliações');
});

test('exibe o calendário público enquanto carrega as avaliações pessoais', () => {
    const html = renderCalendar(new QueryClient());
    expect(html).toContain('Carregando as avaliações das turmas');
    expect(html).toContain('Término do Período de Aulas');
});

test('uma falha nas turmas preserva as datas oficiais e oferece tentar novamente', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const key = semesterClassroomsQueryOptions('2026.2').queryKey;
    client.setQueryData(key, []);
    client
        .getQueryCache()
        .find({ queryKey: key })!
        .setState({ status: 'error', data: undefined, error: new Error('Falha') });
    const html = renderCalendar(client);
    expect(html).toContain('Não foi possível carregar as turmas.');
    expect(html).toContain('Tentar novamente');
    expect(html).toContain('Término do Período de Aulas');
});
