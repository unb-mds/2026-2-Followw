import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { desktopBrowser } from '../../helpers/desktop';
import { useDom } from '../../helpers/dom';

const dom = useDom();
let plannedSchedule: typeof import('#/lib/planned-schedule').plannedSchedule;
let helpers: typeof import('../../helpers/desktop-page');
let restore: Awaited<ReturnType<typeof mockBrowserLayoutEffect>>;
beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    helpers = await import('../../helpers/desktop-page');
    ({ plannedSchedule } = await import('#/lib/planned-schedule'));
});
afterAll(() => restore());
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

test('a turma solicitada pelo Followw aparece em processamento e abre o modal da busca', async () => {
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
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();

    const offer = { number: '03', semester: '2026.4', schedule: '24M12', professors: [] };
    page.client.setQueryData(subjectsQueryOptions({ q: 'MAT0025', semester: '2026.4' }).queryKey, {
        items: [
            { code: 'MAT0026', name: 'Cálculo 2', classrooms: [] },
            {
                code: 'MAT0025',
                name: 'Cálculo 1',
                hours: 60,
                prerequisites: [[{ code: 'MAT0001', subject: null }]],
                classrooms: [{ ...offer, vacancies: 40, occupied: 12 }]
            }
        ],
        total: 2,
        page: 1,
        page_size: 25
    });
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Cálculo 1' }));
    const dialog = await view.findByRole('dialog', { name: 'Cálculo 1' });
    expect(dialog.textContent).toContain('MAT0025 · Turma 03 · 2026.4');
    expect(dialog.textContent).toContain('Pré-requisitos');
    expect(dialog.textContent).toContain('12/40');
    expect(page.router.state.location.pathname).toBe('/turmas');
});

test('exibe solicitações externas e os resultados informados no comprovante', async () => {
    const view = await render('2026-12-23', []);
    const first = {
        subject_code: 'FGA0030',
        subject_name: 'Banco de dados',
        number: '01',
        professors: [],
        status: 'EM ESPERA'
    };
    const second = { ...first, subject_code: 'FGA0137', subject_name: 'Estruturas de dados' };
    const update = (classrooms: (typeof first)[]) =>
        page.client.setQueryData(vacationReceiptOptions.queryKey, {
            semester: '2026.4',
            classrooms
        });
    update([first, second]);
    expect(await view.findByRole('heading', { name: first.subject_name })).toBeTruthy();
    expect(view.getAllByText('Em processamento')).toHaveLength(2);
    update([
        { ...first, status: 'DEFERIDA' },
        { ...second, status: 'INDEFERIDA' }
    ]);
    expect(await view.findByText('Deferida')).toBeTruthy();
    expect(view.getByText('Indeferida')).toBeTruthy();
    update([{ ...first, status: 'NOVA SITUAÇÃO' }]);
    expect(await view.findByText('Verificar no SIGAA')).toBeTruthy();
    expect(view.queryByText('Em processamento')).toBeNull();
});
