import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { SemesterSection } from '#/components/home/SemesterSection';
import { TodayDashboard } from '#/components/home/TodayDashboard';

import { renderWithRouter } from '../../helpers/router';

const today = '2026-11-23';
const classroom: Classroom = {
    id: '1',
    sigaa_id: 101,
    number: '1',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0001', name: 'Disciplina' },
    professors: []
};

test('destaca os dias até o fim das aulas e mantém a porcentagem discreta no contorno', () => {
    const html = renderWithRouter(
        <QueryClientProvider client={new QueryClient()}>
            <TodayDashboard
                user={null}
                now={{ date: today, weekday: 1, time: '08:00' }}
                day={{ date: '2026-11-24', weekday: 2 }}
                label="Terça-feira"
            />
        </QueryClientProvider>
    );

    expect(html.indexOf('aria-label="RU"')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('aria-label="Semestre"')).toBeGreaterThan(html.indexOf('aria-label="RU"'));
    expect(html).toMatch(/21<\/span> Dias/);
    expect(html).toContain('até o fim das aulas');
    expect(html).toContain('2026.2');
    expect(html).toContain('83%');
    expect(html).not.toContain('Semana 16');
    expect(html).toContain('href="/calendario-academico"');
    expect(html).not.toContain('aria-controls=');
    expect(html).not.toContain('Data Limite para Consolidação de Turmas no SIGAA');
    expect(html).not.toContain('Turmas no semestre');
});

test('omite o total de turmas e a carga horária do semestre', () => {
    const client = new QueryClient();
    client.setQueryData(semesterClassroomsQueryOptions('2026.2').queryKey, [
        { ...classroom, schedule: '35T23' },
        { ...classroom, id: '2', schedule: '2N1' },
        { ...classroom, id: '3', schedule: '27M12', status: 'trancado' }
    ] satisfies Classroom[]);

    const html = renderWithRouter(
        <QueryClientProvider client={client}>
            <SemesterSection today={today} loggedIn />
        </QueryClientProvider>
    );

    expect(html).not.toContain('Turmas no semestre');
    expect(html).not.toContain('Carga horária semanal');
    expect(html).toContain('Calendário acadêmico');
});

test('informa o encerramento depois que as aulas terminam', () => {
    const html = renderWithRouter(<SemesterSection today="2026-12-15" loggedIn={false} />);

    expect(html).toMatch(/0<\/span> Dias/);
    expect(html).toContain('Período de aulas encerrado');
    expect(html).toContain('href="/calendario-academico"');
    expect(html).not.toContain('Término do Período de Aulas');
});
