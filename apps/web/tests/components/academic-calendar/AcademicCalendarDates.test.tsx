import { academicCalendar } from '@followw/core/calendar.ts';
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
const publicCalendar = (today: string) => (
    <QueryClientProvider client={new QueryClient()}>
        <AcademicCalendarContent today={today} loggedIn={false} />
    </QueryClientProvider>
);

test.each([
    ['2026-01-01', '1 de janeiro de 2026', 'Confraternização Universal'],
    ['2027-12-25', '25 de dezembro de 2027', 'Natal'],
    ['2028-01-01', '1 de janeiro de 2028', 'Confraternização Universal']
])('lista o feriado de %s no calendário público', (today, date, title) => {
    const html = renderWithRouter(publicCalendar(today));
    expect(html).toContain(`aria-label="${date}: ${title}"`);
    expect(html).toContain(`>${title}</p>`);
});

test('mostra as datas de 2026 do Verão 2025.4 e o Carnaval sem expor datas de 2025', () => {
    const january = renderWithRouter(publicCalendar('2026-01-10'));
    expect(january).toContain('Matrícula Extraordinária de Verão · Início às 10h');
    expect(january).toContain('Início das Aulas de Verão');
    expect(january).toContain('Até 24 de jan.');
    expect(january).not.toContain('Início do Período Letivo de Verão');
    expect(january).not.toContain('dateTime="2025-');

    const february = renderWithRouter(publicCalendar('2026-02-10'));
    expect(february).toContain('aria-label="16 de fevereiro de 2026: Segunda-feira de Carnaval"');
    expect(february).toContain('aria-label="17 de fevereiro de 2026: Carnaval"');
    expect(february).toContain('aria-label="18 de fevereiro de 2026: Quarta-feira de Cinzas"');
    expect(february).toContain('Fim do Período Letivo de Verão');
});

test('feriado futuro não estende a navegação além do último semestre', () => {
    const holidays = academicCalendar.holidays;
    academicCalendar.holidays = [
        ...holidays,
        { name: 'Natal', start_date: '2028-12-25', end_date: '2028-12-25', category: 'holiday' }
    ];
    try {
        const html = renderWithRouter(publicCalendar('2028-12-01'));
        expect(html).toContain('aria-label="fevereiro 2028"');
    } finally {
        academicCalendar.holidays = holidays;
    }
});

test('destaca as datas importantes de julho e lista a transição entre semestres', () => {
    const router = createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory()
    });
    const view = dom.testing.render(
        <RouterContextProvider router={router}>
            {publicCalendar('2027-07-16')}
        </RouterContextProvider>
    );
    const listedDate = (title: string) =>
        view.getByText(title).closest('li')?.querySelector('time')?.dateTime;
    const summary = view.getByRole('list', { name: 'Períodos e prazos' });

    expect(summary.textContent).toContain('Fim das Aulas16 de jul.');
    expect(summary.textContent).toContain('Matrícula Regular26 de jul. – 28 de jul.');
    expect(summary.textContent).toContain(
        'Trancamento Geral de Matrícula AutomáticoAté 10 de nov.'
    );
    expect(summary.textContent).not.toMatch(/processamento|trancamento parcial/i);
    expect(listedDate('Prazo para Consolidação das Turmas no SIGAA')).toBe('2027-07-19');
    expect(listedDate('Fim do Período Letivo de 2027.1')).toBe('2027-07-20');
    expect(listedDate('Início do Período Letivo de 2027.2')).toBe('2027-07-21');
    expect(view.getByRole('button', { name: '29 de julho de 2027' })).toBeTruthy();
    expect(listedDate('Processamento da Matrícula (Fim)')).toBe('2027-07-30');
    expect(listedDate('Resultado da Matrícula')).toBe('2027-07-30');
    expect(view.queryByText('Trancamento Geral de Matrícula Automático (Início)') === null).toBe(
        true
    );
});
