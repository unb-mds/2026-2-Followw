import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { SemesterSection } from '#/components/home/SemesterSection';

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

test('expõe os ganchos de estilo nos cartões de progresso e calendário', () => {
    const html = renderWithRouter(<SemesterSection today={today} loggedIn={false} />);

    expect(html).toContain('ui-semester-progress');
    expect(html).toContain('ui-semester-calendar');
});
