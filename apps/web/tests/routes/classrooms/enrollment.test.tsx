import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { afterEach, beforeAll, expect, setSystemTime, test } from 'bun:test';

import { desktopBrowser } from '../../helpers/desktop';
import { useDom } from '../../helpers/dom';

const dom = useDom();
let plannedSchedule: typeof import('#/lib/planned-schedule').plannedSchedule;
let helpers: typeof import('../../helpers/desktop-page');
beforeAll(async () => {
    helpers = await import('../../helpers/desktop-page');
    ({ plannedSchedule } = await import('#/lib/planned-schedule'));
});
let device: ReturnType<typeof desktopBrowser>;
let page: ReturnType<typeof helpers.desktopPage>;
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    device.restore();
    page.client.clear();
    plannedSchedule.clear();
});

async function render(date: string, classrooms: Classroom[] = helpers.desktopClassrooms) {
    setSystemTime(new Date(`${date}T12:00:00-03:00`));
    device = desktopBrowser(() => 1440);
    page = helpers.desktopPage('/turmas');
    page.client.setQueryData(allClassroomsQueryOptions.queryKey, classrooms);
    await page.router.load();
    return dom.testing.render(page.element);
}

const PROMPT = /^Você ainda não tem turmas em/;

test('com a matrícula aberta, o semestre abre selecionado e convida para a matrícula', async () => {
    const view = await render('2026-12-23');
    const tab = view.getByRole('button', { name: '2026.4' });
    expect(tab.getAttribute('aria-pressed')).toBe('true');
    expect(view.getByRole('heading', { name: 'Você ainda não tem turmas em 2026.4' })).toBeTruthy();
    expect(view.getByText(/aberta até 28\/12, às 23:59/)).toBeTruthy();
    expect(view.getByRole('link', { name: 'Fazer matrícula' }).getAttribute('href')).toBe(
        '/buscar?semester=2026.4'
    );
    dom.testing.fireEvent.click(view.getByRole('button', { name: '2026.2' }));
    expect(await view.findByRole('button', { name: 'Disciplina de noite' })).toBeTruthy();
});

test('fora do período, o semestre sem turmas não aparece', async () => {
    const view = await render('2026-10-01');
    expect(view.queryByRole('button', { name: '2026.4' })).toBeNull();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('quem já tem turmas no semestre vê as turmas, sem o convite', async () => {
    const classrooms = [{ ...helpers.desktopClassrooms[0], semester: '2026.4' }];
    const view = await render('2026-12-23', classrooms);
    expect(view.getAllByRole('button', { name: '2026.4' })).toHaveLength(1);
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('ingressante sem histórico recebe o convite no lugar do aviso de lista vazia', async () => {
    const view = await render('2027-02-25', []);
    expect(view.getByRole('heading', { name: 'Você ainda não tem turmas em 2027.1' })).toBeTruthy();
    expect(view.queryByText('Nenhuma turma encontrada.')).toBeNull();
});

test('a turma solicitada pelo Followw aparece em processamento, sem página própria', async () => {
    plannedSchedule.set([
        {
            code: 'MAT0025',
            name: 'Cálculo 1',
            hours: 60,
            number: '03',
            semester: '2026.4',
            schedule: '24M12',
            professors: [],
            submitted_at: '2026-12-22T14:00:00-03:00'
        }
    ]);
    const view = await render('2026-12-23');
    expect(view.getByRole('heading', { name: 'Cálculo 1' })).toBeTruthy();
    expect(view.getByText('Em processamento')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Cálculo 1' })).toBeNull();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});
