import { getSemester } from '@followw/core/calendar.ts';
import { semesterDates } from '@followw/core/lib/semester-dates.ts';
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
            name: '20 de novembro de 2026: Dia de Zumbi e da Consciência Negra; Evento passado'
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

test('marca o início e o fim da matrícula extraordinária no mês seguinte', async () => {
    const view = renderCalendar('2026-12-07', semesterDates(getSemester('2026.4')!.events));
    expect(
        view
            .getByRole('button', {
                name: '24 de dezembro de 2026: Solicitação de Matrícula em Turma de Férias (início)'
            })
            .querySelector('[data-slot="calendar-day-markers"]')
    ).toBeTruthy();
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o próximo mês' }));
    await dom.testing.waitFor(() => expect(view.getAllByRole('grid')).toHaveLength(1));
    const start = view.getByRole('button', {
        name: '4 de janeiro de 2027: Matrícula Extraordinária em Turma de Férias (início)'
    });
    const end = view.getByRole('button', {
        name: '8 de janeiro de 2027: Matrícula Extraordinária em Turma de Férias (fim)'
    });
    expect(start.querySelector('[data-slot="calendar-day-markers"]')).toBeTruthy();
    expect(end.querySelector('[data-slot="calendar-day-markers"]')).toBeTruthy();
    expect(view.getByText('Matrícula Extraordinária em Turma de Férias (fim)')).toBeTruthy();
    expect(view.queryByText('Solicitação de Matrícula em Turma de Férias (início)')).toBeNull();
    dom.testing.fireEvent.click(end);
    expect(view.getAllByRole('listitem')).toHaveLength(1);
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
