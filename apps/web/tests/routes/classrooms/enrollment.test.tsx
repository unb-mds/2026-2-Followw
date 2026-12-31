import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { type VacationReceipt, vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from 'bun:test';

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
let device: ReturnType<typeof desktopBrowser> | undefined;
let page: ReturnType<typeof helpers.desktopPage> | undefined;
let respondReceipt: () => Response | Promise<Response>;
const middleware: Middleware = {
    onRequest({ request }) {
        if (new URL(request.url).pathname === '/api/me/enrollments/vacation')
            return respondReceipt();
        return undefined;
    }
};
beforeEach(() => {
    respondReceipt = () => Response.json({ semester: '2026.4', classrooms: [] });
    apiClient.use(middleware);
});
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    apiClient.eject(middleware);
    device?.restore();
    device = undefined;
    page?.client.clear();
    page = undefined;
    plannedSchedule.clear();
});

async function render(
    date: string,
    classrooms: Classroom[] = helpers.desktopClassrooms,
    { preloadReceipt = true }: { preloadReceipt?: boolean } = {}
) {
    setSystemTime(new Date(`${date}T12:00:00-03:00`));
    device = desktopBrowser(() => 1440);
    page = helpers.desktopPage('/turmas');
    page.client.setQueryData(allClassroomsQueryOptions.queryKey, classrooms);
    if (preloadReceipt)
        page.client.setQueryData(vacationReceiptOptions.queryKey, {
            semester: '2026.4',
            classrooms: []
        });
    await page.router.load();
    return dom.testing.render(page.element);
}

const PROMPT = /^Você ainda não tem turmas em/;

test('repete o 502 uma vez e permite consultar de novo pelo aviso sem perder turmas', async () => {
    let calls = 0;
    respondReceipt = () => {
        if (++calls <= 2) throw new ApiError(502, 'SIGAA is unavailable');
        return Response.json({ semester: '2026.4', classrooms: [] });
    };
    const view = await render('2026-12-23', helpers.desktopClassrooms, { preloadReceipt: false });
    const retry = await view.findByRole('button', { name: 'Tentar novamente' }, { timeout: 3000 });
    expect(calls).toBe(2);
    expect(view.getByText('A grade pode estar incompleta.')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Disciplina de noite' })).toBeTruthy();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
    dom.testing.fireEvent.click(retry);
    expect(await view.findByRole('heading', { name: PROMPT })).toBeTruthy();
    expect(calls).toBe(3);
});

test('falha ao atualizar mantém o último comprovante de férias na tela', async () => {
    const view = await render('2026-12-23', []);
    const queryKey = vacationReceiptOptions.queryKey;
    page!.client.setQueryData(queryKey, {
        semester: '2026.4',
        classrooms: [
            {
                subject_code: 'MAT0025',
                subject_name: 'Cálculo 1',
                number: '03',
                professors: [],
                status: 'pending'
            }
        ]
    });
    respondReceipt = () => {
        throw new ApiError(422, 'Comprovante indisponível');
    };
    await dom.testing.act(() => page!.client.invalidateQueries({ queryKey }));
    expect(await view.findByText('A grade pode estar incompleta.')).toBeTruthy();
    expect(view.getByRole('heading', { name: 'Cálculo 1' })).toBeTruthy();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('falha sem histórico não mostra lista vazia nem convite de matrícula', async () => {
    respondReceipt = () => {
        throw new ApiError(422, 'Comprovante indisponível');
    };
    const view = await render('2026-12-23', [], { preloadReceipt: false });
    expect(await view.findByText(/O SIGAA está com problemas/)).toBeTruthy();
    expect(view.queryByText('Nenhuma turma encontrada.')).toBeNull();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('processamento de matrículas avisa sem tentar novamente e preserva a tela', async () => {
    respondReceipt = () => {
        throw new ApiError(409, 'O SIGAA está processando as matrículas no momento.');
    };
    const view = await render('2026-12-30', helpers.desktopClassrooms, { preloadReceipt: false });
    expect(await view.findByText('Matrículas em processamento no SIGAA.')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
    expect(view.getByRole('button', { name: 'Disciplina de noite' })).toBeTruthy();
});

test('processamento de matrículas sem histórico não mostra erro de SIGAA fora do ar', async () => {
    respondReceipt = () => {
        throw new ApiError(409, 'O SIGAA está processando as matrículas no momento.');
    };
    const view = await render('2026-12-30', [], { preloadReceipt: false });
    expect(await view.findByText(/O SIGAA está processando as matrículas/)).toBeTruthy();
    expect(view.queryByText('Matrículas em processamento no SIGAA.')).toBeNull();
    expect(view.queryByText(/O SIGAA está com problemas/)).toBeNull();
    expect(view.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
    expect(view.queryByText('Nenhuma turma encontrada.')).toBeNull();
});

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

test('não exibe o convite antes do comprovante de férias terminar de carregar', async () => {
    const pending = Promise.withResolvers<Response>();
    respondReceipt = () => pending.promise;
    const view = await render('2026-12-23', [], { preloadReceipt: false });
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
    await dom.testing.act(async () => {
        pending.resolve(
            Response.json({
                semester: '2026.4',
                classrooms: [
                    {
                        subject_code: 'FGA0030',
                        subject_name: 'Banco de dados',
                        number: '1',
                        professors: [],
                        status: 'pending'
                    }
                ]
            })
        );
    });
    expect(await view.findByRole('heading', { name: 'Banco de dados' })).toBeTruthy();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('fora do período, o semestre sem turmas não aparece', async () => {
    const view = await render('2026-10-01');
    expect(view.queryByRole('button', { name: '2026.4' })).toBeNull();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('em semestre regular, o convite de matrícula não aparece', async () => {
    const view = await render('2027-02-25', [], { preloadReceipt: false });
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
    expect(view.getByText('Nenhuma turma encontrada.')).toBeTruthy();
});

test('quem já tem turmas no semestre vê as turmas, sem o convite', async () => {
    const classrooms = [{ ...helpers.desktopClassrooms[0], semester: '2026.4' }];
    const view = await render('2026-12-23', classrooms);
    expect(view.getAllByRole('button', { name: '2026.4' })).toHaveLength(1);
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();
});

test('ingressante sem histórico recebe o convite no lugar do aviso de lista vazia', async () => {
    const view = await render('2026-12-23', []);
    expect(view.getByRole('heading', { name: 'Você ainda não tem turmas em 2026.4' })).toBeTruthy();
    expect(view.queryByText('Nenhuma turma encontrada.')).toBeNull();
});

test('a turma em processamento abre o modal da busca mesmo com número sem zero à esquerda', async () => {
    const view = await render('2026-12-23');
    page!.client.setQueryData(vacationReceiptOptions.queryKey, {
        semester: '2026.4',
        classrooms: [
            {
                subject_code: 'MAT0025',
                subject_name: 'Cálculo 1',
                number: '3',
                schedule: '24M12',
                professors: [],
                status: 'pending'
            }
        ]
    });
    expect(await view.findByRole('heading', { name: 'Cálculo 1' })).toBeTruthy();
    expect(view.getByText('Em processamento')).toBeTruthy();
    expect(view.queryByRole('heading', { name: PROMPT })).toBeNull();

    const offer = { number: '03', semester: '2026.4', schedule: '24M12', professors: [] };
    page!.client.setQueryData(subjectsQueryOptions({ q: 'MAT0025', semester: '2026.4' }).queryKey, {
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
    expect(dialog.textContent).toContain('MAT0025 · Turma 3 · 2026.4');
    expect(dialog.textContent).toContain('Pré-requisitos');
    expect(dialog.textContent).toContain('12/40');
    expect(page!.router.state.location.pathname).toBe('/turmas');
});

test('exibe solicitações externas e os resultados informados no comprovante', async () => {
    const view = await render('2026-12-23', []);
    const first = {
        subject_code: 'FGA0030',
        subject_name: 'Banco de dados',
        number: '01',
        professors: [],
        status: 'pending' as const
    };
    const second = { ...first, subject_code: 'FGA0137', subject_name: 'Estruturas de dados' };
    const { client } = page!;
    const update = (classrooms: VacationReceipt['classrooms']) =>
        client.setQueryData(vacationReceiptOptions.queryKey, {
            semester: '2026.4',
            classrooms
        });
    update([first, second]);
    expect(await view.findByRole('heading', { name: first.subject_name })).toBeTruthy();
    expect(view.getAllByText('Em processamento')).toHaveLength(2);
    update([
        { ...first, status: 'accepted' },
        { ...second, status: 'denied' }
    ]);
    expect(await view.findByText('Deferida')).toBeTruthy();
    expect(view.getByText('Indeferida')).toBeTruthy();
    update([{ ...first, status: 'unknown' }]);
    expect(await view.findByText('Verificar no SIGAA')).toBeTruthy();
    expect(view.queryByText('Em processamento')).toBeNull();
});
