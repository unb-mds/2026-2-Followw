import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';
import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from 'bun:test';

import { DesktopContext } from '#/components/DesktopContext';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let SchedulePreview: typeof import('#/components/schedule/SchedulePreview').SchedulePreview;
let AddToSchedule: typeof import('#/components/schedule/AddToSchedule').AddToSchedule;
let restore: Awaited<ReturnType<typeof mockBrowserLayoutEffect>>;
beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
    ({ AddToSchedule } = await import('#/components/schedule/AddToSchedule'));
});
afterAll(() => restore());

const SUBMITTED_AT = '2026-07-28T10:00:00-03:00';
const UPDATED_AT = '2026-07-28T14:32:00-03:00';
const discreta = {
    ...classroom,
    code: subject.code,
    name: subject.name,
    hours: 60
} satisfies PlannedClass;
const calculo = {
    ...discreta,
    code: 'MAT0025',
    name: 'Cálculo 1',
    number: '03',
    schedule: '24M12'
} satisfies PlannedClass;
const sent = (item: typeof discreta) => ({
    ...item,
    submitted_at: SUBMITTED_AT
});

const requests: unknown[] = [];
const middleware: Middleware = {
    async onRequest({ request }) {
        requests.push(JSON.parse(await request.text()));
        return Response.json(
            { submitted_at: UPDATED_AT, classrooms: [], removed: [] },
            { status: 201 }
        );
    }
};
beforeEach(() => {
    setSystemTime(new Date('2026-07-28T12:00:00-03:00'));
    apiClient.use(middleware);
});
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    apiClient.eject(middleware);
    plannedSchedule.clear();
    requests.length = 0;
});

function setup(planned: PlannedClass[], desktop = true, classrooms: Classroom[] = []) {
    const { queryClient } = getContext();
    queryClient.setQueryData(meQueryOptions.queryKey, user);
    queryClient.setQueryData(allClassroomsQueryOptions.queryKey, classrooms);
    plannedSchedule.set(planned);
    const view = dom.testing.render(
        <QueryClientProvider client={queryClient}>
            <DesktopContext value={desktop}>
                <AddToSchedule subject={subject} classroom={classroom} />
                <SchedulePreview semester="2026.2" />
            </DesktopContext>
        </QueryClientProvider>
    );
    const click = async (name: string) =>
        dom.testing.fireEvent.click((await view.findAllByRole('button', { name })).at(-1)!);
    return { view, click };
}

test('remover em processamento vira atualização e mostra o que sai e o que entra', async () => {
    const { view, click } = setup([sent(discreta), calculo]);
    expect(view.getByRole('button', { name: 'Fazer matrícula' })).toBeTruthy();
    await click('Remover da grade: FGA0108, turma 01');
    expect(requests).toHaveLength(0);
    expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();

    await click('Atualizar matrícula');
    const dialog = view.getByRole('alertdialog', { name: 'Atualizar matrícula em 2026.2?' });
    const section = (name: string) =>
        dom.testing.within(dialog).getByRole('region', { name }).textContent;
    expect(section('Sai da matrícula')).toContain('FGA0108');
    expect(section('Entra na matrícula')).toContain('MAT0025');
    expect(dialog.textContent).toContain('A solicitação fica com 1 turma, somando 60h.');

    await click('Confirmar');
    await view.findByRole('heading', { name: 'Atualização enviada' });
    expect(requests).toEqual([
        {
            classrooms: [{ code: 'MAT0025', number: '03', semester: '2026.2' }],
            removed: [{ code: 'FGA0108', number: '01', semester: '2026.2' }]
        }
    ]);
    expect(view.getByText('Retirada').closest('ul > li')?.textContent).toContain('FGA0108');
    expect(view.getAllByText('Em processamento')).toHaveLength(1);
});

test('adicionar de novo pela busca desfaz a remoção ainda não confirmada', async () => {
    const { view, click } = setup([sent(discreta)]);
    await click('Remover da grade: FGA0108, turma 01');
    expect(view.getByRole('button', { name: 'Atualizar matrícula' })).toBeTruthy();
    await click('Adicionar à grade: FGA0108, turma 01');
    expect(view.getByText('Em processamento')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Atualizar matrícula' })).toBeNull();
    expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta)]);
});

test.each(['celular', 'desktop'])(
    'reabre o comprovante após retirar a última turma no %s',
    async (device) => {
        const { view, click } = setup([sent(discreta)], device === 'desktop');
        await click('Remover da grade: FGA0108, turma 01');
        await click('Atualizar matrícula');
        expect(view.getByRole('alertdialog').textContent).toContain(
            'Você fica sem turmas solicitadas neste semestre.'
        );
        await click('Confirmar');
        expect(await view.findByRole('heading', { name: 'Atualização enviada' })).toBeTruthy();
        await click('Concluir');
        await click('Ver comprovante');
        expect(await view.findByRole('button', { name: 'Baixar comprovante' })).toBeTruthy();
        expect(view.getByText('Retirada')).toBeTruthy();
        expect(requests).toHaveLength(1);
    }
);

test('re-adicionar turma retirada antes do SIGAA sincronizar permite solicitar de novo', async () => {
    const staleSigaa: Classroom[] = [
        {
            id: 'sigaa-1',
            number: discreta.number,
            semester: discreta.semester,
            current: true,
            professors: [],
            subject: { code: discreta.code, name: discreta.name, hours: discreta.hours },
            status: 'pending_enrollment'
        }
    ];
    const { view, click } = setup([{ ...discreta, removed_at: SUBMITTED_AT }], true, staleSigaa);
    await click('Adicionar à grade: FGA0108, turma 01');
    expect(view.queryByText('Em processamento')).toBeNull();
    expect(view.getByRole('button', { name: 'Fazer matrícula' })).toBeTruthy();

    await click('Remover da grade: FGA0108, turma 01');
    expect(view.queryByText('Em processamento')).toBeNull();
    expect(view.getByRole('button', { name: 'Ver comprovante' })).toBeTruthy();

    await click('Adicionar à grade: FGA0108, turma 01');
    await click('Fazer matrícula');
    await click('Confirmar');
    expect(await view.findByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    expect(requests).toEqual([
        {
            classrooms: [{ code: 'FGA0108', number: '01', semester: '2026.2' }],
            removed: []
        }
    ]);
});
