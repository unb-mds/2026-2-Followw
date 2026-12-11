import { academicCalendar, getSemester } from '@followw/core/calendar.ts';
import { semesterCalendarEvents, semesterDates } from '@followw/core/lib/semester-dates.ts';
import { expect, test } from 'bun:test';
import { useState } from 'react';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const dates = [
    { id: 'classes-end', date: '2026-12-14', title: 'Término das aulas' },
    { id: 'exam', date: '2026-12-14', title: 'Prova final' },
    { id: 'semester-end', date: '2026-12-18', title: 'Término do período letivo' },
    { id: 'grades', date: '2026-12-19', title: 'Consolidação das turmas' },
    { id: 'christmas', date: '2026-12-25', title: 'Natal' }
];

function CalendarFixture({ today, entries }: { today: string; entries: typeof dates }) {
    const currentMonth = today.slice(0, 7);
    const endMonth = entries.at(-1)?.date.slice(0, 7) ?? currentMonth;
    const [month, setMonth] = useState(currentMonth);
    return (
        <AcademicCalendarView
            today={today}
            startMonth="2026-07"
            endMonth={endMonth}
            month={month > endMonth ? endMonth : month}
            dates={entries}
            onMonthChange={setMonth}
        />
    );
}

const renderCalendar = (today = '2026-12-01', entries = dates) =>
    dom.testing.render(<CalendarFixture today={today} entries={entries} />);

const listedDate = (view: ReturnType<typeof renderCalendar>, title: string) =>
    view.getByText(title).closest('li')?.querySelector('time')?.dateTime;

test('marca os dias com eventos e lista as datas do mês em outro card', () => {
    const view = renderCalendar();
    expect(view.queryByRole('heading', { name: 'Datas do semestre' })).toBeNull();
    expect(view.queryByText('2026.2')).toBeNull();
    expect(view.queryByText('dias com próximas datas')).toBeNull();
    expect(
        view.getByRole('heading', { name: 'Datas importantes' }).closest('[data-slot="card"]')
    ).toBeNull();
    expect(
        view.getByRole('button', { name: '14 de dezembro de 2026: Término das aulas; Prova final' })
    ).toBeTruthy();
    expect(
        view.getByRole('button', { name: /14 de dezembro de 2026:/ }).getAttribute('data-day')
    ).toBe('14/12/2026');
    expect(view.getByRole('button', { name: '25 de dezembro de 2026: Natal' })).toBeTruthy();
    expect(view.getAllByRole('listitem')).toHaveLength(5);
    expect(
        view.getByRole('button', { name: 'Ir para o mês anterior' }).hasAttribute('disabled')
    ).toBe(false);
    expect(
        view.getByRole('button', { name: 'Ir para o próximo mês' }).hasAttribute('disabled')
    ).toBe(true);
});

test('não marca feriados com a bolinha de evento', () => {
    const view = renderCalendar();
    const christmas = view.getByRole('button', { name: '25 de dezembro de 2026: Natal' });
    expect(christmas.querySelector('[data-slot="calendar-day-markers"]')).toBeNull();
    expect(christmas.closest('td')?.classList.contains('*:text-destructive')).toBe(true);
});

test('exibe o marcador abaixo do número sem preencher o fundo do dia', () => {
    const view = renderCalendar();
    const day = view.getByRole('button', { name: /14 de dezembro de 2026:/ });
    const marker = day.querySelector('[data-slot="calendar-day-markers"]');
    expect(marker?.previousSibling?.textContent).toBe('14');
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
    expect(day.closest('td')?.classList.contains('bg-primary/5')).toBe(false);
    expect(
        view
            .getByRole('button', { name: '15 de dezembro de 2026' })
            .querySelector('[data-slot="calendar-day-markers"]')
    ).toBeNull();
});

test('selecionar um dia filtra a lista e permite voltar a todas as datas', () => {
    const view = renderCalendar();
    dom.testing.fireEvent.click(view.getByRole('button', { name: /14 de dezembro de 2026:/ }));
    expect(view.getAllByRole('listitem')).toHaveLength(2);
    expect(view.getByText('Prova final')).toBeTruthy();
    expect(view.queryByText('Natal')).toBeNull();
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ver todas as datas' }));
    expect(view.getAllByRole('listitem')).toHaveLength(5);
});

test('informa quando o dia ou mês não tem eventos', () => {
    const view = renderCalendar();
    dom.testing.fireEvent.click(view.getByRole('button', { name: '15 de dezembro de 2026' }));
    expect(view.getByText('Nenhum evento previsto para este dia.')).toBeTruthy();
    view.rerender(<CalendarFixture today="2026-12-01" entries={[]} />);
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ver todas as datas' }));
    expect(view.getByText('Nenhum evento previsto para este mês.')).toBeTruthy();
});

test('navega entre meses e mantém o dia atual usando a data de Brasília', async () => {
    const view = renderCalendar('2026-11-23');
    expect(view.getByRole('grid').getAttribute('aria-label')).toBe('novembro 2026');
    expect(
        view.getByRole('button', { name: '22 de novembro de 2026' }).hasAttribute('disabled')
    ).toBe(false);
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o próximo mês' }));
    await dom.testing.waitFor(() => expect(view.getAllByRole('grid')).toHaveLength(1));
    expect(view.getByRole('grid').getAttribute('aria-label')).toBe('dezembro 2026');
    expect(view.getByRole('button', { name: /14 de dezembro de 2026:/ })).toBeTruthy();
});

test('volta aos meses anteriores e lista seus eventos passados', async () => {
    const view = renderCalendar('2026-12-01', [
        { id: 'past', date: '2026-11-20', title: 'Evento passado' },
        ...dates
    ]);
    expect(view.queryByText('Evento passado')).toBeNull();
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o mês anterior' }));
    await dom.testing.waitFor(() => expect(view.getAllByRole('grid')).toHaveLength(1));
    expect(view.getByRole('grid').getAttribute('aria-label')).toBe('novembro 2026');
    expect(view.getByText('Evento passado')).toBeTruthy();
    expect(view.queryByText('Prova final')?.textContent).toBeUndefined();
    const day = () =>
        view.getByRole('button', {
            name: '20 de novembro de 2026: Dia Nacional de Zumbi e da Consciência Negra; Evento passado'
        });
    expect(day().hasAttribute('disabled')).toBe(false);
    dom.testing.fireEvent.click(day());
    expect(view.getByRole('heading', { name: 'Datas importantes' })).toBeTruthy();
    expect(view.queryByText('20 de novembro de 2026')).toBeNull();
    expect(view.getAllByRole('listitem')).toHaveLength(1);
    expect(view.getByText('Evento passado')).toBeTruthy();
    dom.testing.fireEvent.click(day());
    expect(view.getByRole('heading', { name: 'Datas importantes' })).toBeTruthy();
    expect(view.getAllByRole('listitem')).toHaveLength(1);
    expect(view.getByText('Evento passado')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Ver todas as datas' })).toBeNull();
});

test('lista todos os eventos do mês mesmo quando o dia atual avança', () => {
    const entries = Array.from({ length: 10 }, (_, index) => ({
        id: `event-${index}`,
        date: `2026-12-${String(index + 1).padStart(2, '0')}`,
        title: `Evento ${index + 1}`
    }));
    const view = renderCalendar('2026-12-01', entries);
    view.rerender(<CalendarFixture today="2026-12-08" entries={entries} />);

    const listedDates = [...view.container.querySelectorAll('time')].map((time) => time.dateTime);
    expect(listedDates).toEqual(entries.map(({ date }) => date));
});

test('troca o dia selecionado e limpa a seleção ao clicar fora ou pressionar Escape', () => {
    const view = renderCalendar();
    const firstDay = () => view.getByRole('button', { name: /14 de dezembro de 2026:/ });
    const secondDay = () => view.getByRole('button', { name: /18 de dezembro de 2026:/ });
    dom.testing.fireEvent.click(firstDay());
    expect(view.getByText('Prova final')).toBeTruthy();
    dom.testing.fireEvent.click(secondDay());
    expect(view.queryByText('Prova final')?.textContent).toBeUndefined();
    expect(view.getByText('Término do período letivo')).toBeTruthy();

    dom.testing.fireEvent.click(view.getByRole('heading', { name: 'Datas importantes' }));
    expect(view.getAllByRole('listitem')).toHaveLength(5);
    expect(view.queryByRole('button', { name: 'Ver todas as datas' })).toBeNull();

    dom.testing.fireEvent.click(firstDay());
    dom.testing.fireEvent.keyDown(firstDay(), { key: 'Escape' });
    expect(view.getAllByRole('listitem')).toHaveLength(5);
    expect(view.queryByRole('button', { name: 'Ver todas as datas' })).toBeNull();
});

test('anuncia o nome do feriado mesmo quando não está na lista de datas', () => {
    const view = renderCalendar('2026-12-01', []);
    expect(view.getByRole('button', { name: '25 de dezembro de 2026: Natal' })).toBeTruthy();
});

test('consulta o último período quando ainda não há novas datas oficiais', () => {
    const view = renderCalendar('2027-01-02', [
        { id: 'end', date: '2026-12-18', title: 'Término do período letivo' }
    ]);
    dom.testing.fireEvent.click(
        view.getByRole('button', { name: '18 de dezembro de 2026: Término do período letivo' })
    );
    expect(view.getByText('Término do período letivo')).toBeTruthy();
});

test('marca e lista o início e o fim da matrícula extraordinária no mês seguinte', async () => {
    const view = renderCalendar(
        '2026-12-07',
        semesterDates(semesterCalendarEvents(getSemester('2026.4')!))
    );
    expect(
        view
            .getByRole('button', {
                name: /^22 de dezembro de 2026: .*Matrícula de Verão · Início às 7h/
            })
            .querySelector('[data-slot="calendar-day-markers"]')
    ).toBeTruthy();
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o próximo mês' }));
    await dom.testing.waitFor(() => expect(view.getAllByRole('grid')).toHaveLength(1));
    const title = 'Matrícula Extraordinária de Verão';
    const opening = `${title} · Início às 10h`;
    const closing = `${title} · Fim às 23h59`;
    const endName = `8 de janeiro de 2027: ${closing}`;
    const start = view.getByRole('button', { name: `4 de janeiro de 2027: ${opening}` });
    const end = view.getByRole('button', { name: endName });
    expect(start.querySelector('[data-slot="calendar-day-markers"]')).toBeTruthy();
    expect(end.querySelector('[data-slot="calendar-day-markers"]')).toBeTruthy();
    expect(view.getByText(opening)).toBeTruthy();
    expect(view.getByText(closing)).toBeTruthy();
    expect(view.queryByText(/^Matrícula de Verão/)).toBeNull();
    dom.testing.fireEvent.click(start);
    expect(view.getByText(opening)).toBeTruthy();
    expect(view.queryByText(closing)).toBeNull();
    dom.testing.fireEvent.click(view.getByRole('button', { name: endName }));
    expect(view.getByText(title).closest('li')?.textContent).toBe(`${title}4 de jan. – 8 de jan.`);
    expect(view.getByText(closing)).toBeTruthy();
});

test('mantém todos os eventos do dia ao selecionar uma data com várias avaliações', () => {
    const entries = Array.from({ length: 9 }, (_, index) => ({
        id: `event-${index}`,
        date: '2026-12-14',
        title: `Evento ${index + 1}`
    }));
    const view = renderCalendar('2026-12-01', entries);
    expect(view.getAllByRole('listitem')).toHaveLength(9);
    dom.testing.fireEvent.click(view.getByRole('button', { name: /^14 de dezembro de 2026:/ }));
    expect(view.getAllByRole('listitem')).toHaveLength(9);
});

test('mostra os dias de outros meses ofuscados e sem interação', () => {
    const view = renderCalendar('2026-12-07', []);
    const outside = view.getByRole('button', { name: '30 de novembro de 2026' });
    expect(outside.hasAttribute('disabled')).toBe(true);
    expect(outside.closest('td')!.className).toContain('opacity-50');
    expect(
        view.getByRole('button', { name: '1 de dezembro de 2026' }).closest('td')!.className
    ).not.toContain('opacity-50');
});

test('pinta os sete dias da matrícula de Verão, inclusive o feriado de Natal', () => {
    const view = renderCalendar('2026-12-07', semesterDates(getSemester('2026.4')!.events));
    const cell = (day: number) =>
        view
            .getByRole('button', { name: new RegExp(`^${day} de dezembro de 2026\\b`) })
            .closest('td')!;
    const tokens = (day: number) => cell(day).className.split(' ');
    for (const day of [22, 23, 24, 25, 26, 27, 28]) {
        expect(tokens(day)).toContain('bg-primary/10');
    }
    expect(tokens(22)).toContain('rounded-l-(--cell-radius)');
    expect(tokens(28)).toContain('rounded-r-(--cell-radius)');
    expect(tokens(27)).toContain('rounded-l-(--cell-radius)');
    expect(tokens(26)).toContain('rounded-r-(--cell-radius)');
    expect(tokens(24)).toContain('after:left-full');
    expect(tokens(26)).not.toContain('after:left-full');
    expect(tokens(24)).toContain('*:hover:bg-primary/10!');
    expect(tokens(24)).toContain('*:data-[selected-single=true]:bg-transparent!');
    expect(tokens(21)).not.toContain('*:data-[selected-single=true]:bg-transparent!');
    expect(tokens(21)).not.toContain('bg-primary/10');
    expect(tokens(29)).not.toContain('bg-primary/10');
    expect(tokens(30)).not.toContain('bg-primary/10');
});

test('lista o período e os horários da matrícula de Verão em dezembro', () => {
    const events = [getSemester('2026.2')!, getSemester('2026.4')!].flatMap(semesterCalendarEvents);
    const view = renderCalendar('2026-12-07', semesterDates(events));
    const periods = view.getByRole('list', { name: 'Períodos e prazos' });
    expect(periods.textContent).toContain('Matrícula de Verão');
    expect(periods.textContent).not.toContain('(Início)');
    expect(periods.textContent).toContain('22 de dez. – 28 de dez.');
    expect(periods.textContent).not.toContain('Processamento');
    expect(periods.textContent).not.toContain('Natal');
    const summerStart = 'Início do Período Letivo de Verão';
    expect(periods.textContent).not.toContain(summerStart);
    expect(listedDate(view, summerStart)).toBe('2026-12-22');
    expect(view.getByText('Véspera de Natal')).toBeTruthy();
    expect(
        view.getByRole('button', { name: '24 de dezembro de 2026: Véspera de Natal' }).closest('td')
            ?.className
    ).not.toContain('*:text-destructive');
    for (const name of [
        `22 de dezembro de 2026: ${summerStart}; Matrícula de Verão · Início às 7h`,
        '28 de dezembro de 2026: Matrícula de Verão · Fim às 23h59',
        '29 de dezembro de 2026',
        '30 de dezembro de 2026: Processamento da Matrícula de Verão (Fim); Resultado da Matrícula de Verão · Até 18h'
    ]) {
        expect(view.getByRole('button', { name })).toBeTruthy();
    }
});

test('mostra o início das aulas e o prazo de trancamento no resumo de janeiro', () => {
    const events = semesterCalendarEvents(getSemester('2026.4')!);
    const view = renderCalendar('2027-01-15', semesterDates(events));
    const title = 'Trancamento Parcial de Matrícula de Verão';

    expect(view.getByText('Até 27 de jan.').closest('li')?.textContent).toBe(
        `${title}Até 27 de jan.`
    );
    const summary = view.getByRole('list', { name: 'Períodos e prazos' });
    expect(summary.textContent).toContain(title);
    expect(summary.textContent).toContain('Início das Aulas de Verão11 de jan.');
    expect(listedDate(view, `${title} (Fim)`)).toBe('2027-01-27');
    dom.testing.fireEvent.click(view.getByRole('button', { name: '15 de janeiro de 2027' }));
    expect(view.getByText('Até 27 de jan.')).toBeTruthy();
});

test('mostra só o fim do Processamento da Matrícula na lista', async () => {
    const events = [...getSemester('2026.4')!.events, ...getSemester('2027.1')!.events];
    const view = renderCalendar('2027-02-15', semesterDates(events));
    const summary = view.getByRole('list', { name: 'Períodos e prazos' });
    const processing = 'Processamento da Matrícula';

    expect(summary.textContent).not.toMatch(/processamento/i);
    expect(summary.textContent).toContain('Matrícula Regular');
    expect(summary.textContent).toContain(
        'Trancamento Geral de Matrícula AutomáticoAté 18 de jun.'
    );
    expect(view.queryByText('Trancamento Geral de Matrícula Automático (Início)') === null).toBe(
        true
    );
    expect(view.queryByText(`${processing} (Início)`) === null).toBe(true);
    expect(view.getByRole('button', { name: '26 de fevereiro de 2027' })).toBeTruthy();

    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o próximo mês' }));
    await dom.testing.waitFor(() => expect(view.getAllByRole('grid')).toHaveLength(1));
    expect(listedDate(view, `${processing} (Fim)`)).toBe('2027-03-01');
});

test('mostra o Carnaval no dia selecionado sem pintar a grade de vermelho', () => {
    const view = renderCalendar('2027-02-06', semesterDates(getSemester('2026.4')!.events));
    for (const [day, title] of [
        [8, 'Segunda-feira de Carnaval'],
        [9, 'Carnaval']
    ] as const) {
        const button = view.getByRole('button', { name: `${day} de fevereiro de 2027: ${title}` });
        expect(button.closest('td')?.className).not.toContain('*:text-destructive');
        expect(view.queryByText(title) === null).toBe(true);
        dom.testing.fireEvent.click(button);
        expect(listedDate(view, title)).toBe(`2027-02-0${day}`);
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ver todas as datas' }));
    }
    expect(
        view.getByRole('button', { name: '10 de fevereiro de 2027: Quarta-feira de Cinzas' })
    ).toBeTruthy();
    const summary = view.getByRole('list', { name: 'Períodos e prazos' });
    expect(summary.textContent).not.toContain('Trancamento Geral');
    expect(summary.textContent).toContain('Fim das Aulas de Verão17 de fev.');
    expect(summary.textContent).not.toContain('(Início)');
});

test('mostra os prazos dos trancamentos no resumo e lista o feriado de março', () => {
    const events = [
        ...getSemester('2026.2')!.events,
        ...getSemester('2027.1')!.events,
        ...academicCalendar.holidays
    ];
    const view = renderCalendar('2027-03-10', semesterDates(events));
    const summary = view.getByRole('list', { name: 'Períodos e prazos' });

    expect(view.getByText('Rematrícula').closest('li')?.textContent).toBe(
        'Rematrícula2 de mar. – 4 de mar.'
    );
    for (const text of [
        'Matrícula Extraordinária e Retirada de Disciplinas',
        'Início das Aulas15 de mar.',
        'Solicitação de Revisão de Menção Final de 2026.229 de mar.',
        'Trancamento Geral de Matrícula AutomáticoAté 18 de jun.',
        'Trancamento Parcial de Matrícula AutomáticoAté 17 de mai.'
    ]) {
        expect(summary.textContent).toContain(text);
    }
    expect(summary.textContent).not.toMatch(/processamento/i);
    expect(view.queryByText('Processamento da Rematrícula (Início)') === null).toBe(true);
    expect(listedDate(view, 'Processamento da Rematrícula (Fim)')).toBe('2027-03-08');
    expect(listedDate(view, 'Sexta-feira Santa')).toBe('2027-03-26');
    expect(
        view.getByRole('button', { name: '26 de março de 2027: Sexta-feira Santa' }).closest('td')
            ?.className
    ).toContain('*:text-destructive');
});
