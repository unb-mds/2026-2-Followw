import type { Classroom, ClassroomPost } from '@followw/core/queries/classrooms.ts';

import { getSemester } from '@followw/core/calendar.ts';
import {
    classroomPostsQueryOptions,
    semesterClassroomsQueryOptions
} from '@followw/core/queries/classrooms.ts';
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
    setPosts(client, '1', [
        { starts_on: '2026-12-16', title: 'Entrega do projeto' },
        {},
        {},
        { starts_on: '2026-11-22', title: 'Prova passada' },
        { type: 'news', title: 'Notícia da turma' },
        { starts_on: null, title: 'Prova sem data' }
    ]);
    setPosts(client, '2', [{ title: 'Prova da turma trancada' }]);
    setPosts(client, '3', [{ title: 'Prova da matrícula pendente' }]);
    const html = renderCalendar(client);
    const dates = Array.from(html.matchAll(/<time dateTime="([^"]+)"/g), ([, date]) => date);
    expect(dates).toEqual([
        '2026-11-23',
        '2026-12-14',
        '2026-12-16',
        '2026-12-18',
        '2026-12-19',
        '2026-12-21',
        '2026-12-21',
        '2026-12-24'
    ]);
    expect(html).toContain('href="/turmas/1?tab=posts"');
    expect(html).toContain('Prova final');
    expect(html).toContain('Entrega do projeto');
    const pastExamDay = html.match(
        /<button\b[^>]*aria-label="22 de novembro de 2026: Prova passada"[^>]*>.*?<\/button>/
    )?.[0];
    expect(pastExamDay).toContain('data-slot="calendar-day-markers"');
    expect(pastExamDay).toContain('bg-warning');
    expect(html).not.toContain('Prova da turma trancada');
    expect(html).not.toContain('Prova da matrícula pendente');
});

test('mostra datas públicas sem expor avaliações do cache quando não há login', () => {
    const client = new QueryClient();
    client.setQueryData(semesterClassroomsQueryOptions('2026.2').queryKey, [classroom]);
    setPosts(client, '1', [{}]);
    const html = renderCalendar(client, false);
    expect(html).toContain('Término do Período de Aulas');
    expect(html).toContain('Trancamento Geral de Matrícula (Verão) (início)');
    expect(html).not.toContain('Prova final');
    expect(html).not.toContain('Carregando as avaliações');
});

test('mantém as provas carregadas quando as postagens de outra turma falham', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    client.setQueryData(semesterClassroomsQueryOptions('2026.2').queryKey, [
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
