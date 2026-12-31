import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';
import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import {
    type VacationReceipt,
    vacationReceiptOptions,
    vacationRestrictionsOptions
} from '@followw/core/queries/enrollments.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    setSystemTime,
    test
} from 'bun:test';

import { DesktopContext } from '#/components/DesktopContext';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let SchedulePreview: typeof import('#/components/schedule/SchedulePreview').SchedulePreview;
let restore: () => Promise<void>;
let activeClient: ReturnType<typeof getContext>['queryClient'] | undefined;

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
});
afterAll(() => restore());

const discreta: PlannedClass = {
    ...classroom,
    semester: '2026.4',
    code: subject.code,
    name: subject.name ?? '',
    hours: 60,
    professors: [{ siape: null, name: 'ANA RIBEIRO', photo: null, email: null }]
};
const calculo: PlannedClass = {
    ...discreta,
    code: 'MAT0025',
    name: 'Cálculo 1',
    number: '03',
    schedule: '24M12'
};

type EnrollmentBody = {
    classrooms?: { code: string; number: string; semester: string }[];
    removed?: { code: string; number: string; semester: string }[];
};

const requests: { path: string; body: EnrollmentBody | null }[] = [];
let classroomsRequests = 0;
let receiptData: VacationReceipt;
let respond: () => Response | Promise<Response>;
let respondReceipt: () => Response;
const middleware: Middleware = {
    async onRequest({ request }) {
        const path = new URL(request.url).pathname;
        if (path === '/api/me/enrollments/vacation') return Response.json(receiptData);
        if (path === '/api/me/enrollments/vacation/restrictions') return Response.json([]);
        if (path === '/api/classrooms') {
            classroomsRequests += 1;
            return Response.json([]);
        }
        const text = await request.text();
        requests.push({ path, body: text ? JSON.parse(text) : null });
        if (path.endsWith('/receipt')) return respondReceipt();
        return respond();
    }
};
const SUBMITTED_AT = '2026-12-23T14:32:00-03:00';
const sent = (item: PlannedClass) => ({ ...item, submitted_at: SUBMITTED_AT });
const accepted = () => {
    const body = requests.at(-1)?.body;
    const added = (body?.classrooms ?? []).map((item) => ({
        subject_code: item.code,
        subject_name: item.code === calculo.code ? calculo.name : discreta.name,
        number: item.number,
        schedule: item.code === calculo.code ? calculo.schedule : discreta.schedule,
        room: null,
        professors: [],
        status: 'pending' as const
    }));
    receiptData = { semester: '2026.4', classrooms: [...receiptData.classrooms, ...added] };
    return Response.json({ submitted_at: SUBMITTED_AT, ...body }, { status: 201 });
};

beforeEach(() => {
    setSystemTime(new Date('2026-12-23T12:00:00-03:00'));
    classroomsRequests = 0;
    receiptData = { semester: '2026.4', classrooms: [] };
    respond = accepted;
    respondReceipt = () =>
        new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    apiClient.use(middleware);
});
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    apiClient.eject(middleware);
    activeClient?.clear();
    activeClient = undefined;
    plannedSchedule.clear();
    requests.length = 0;
});

function setup({
    desktop = false,
    account = user,
    classrooms = [],
    planned = [discreta, calculo],
    receipt = { semester: '2026.4', classrooms: [] }
}: {
    desktop?: boolean;
    account?: typeof user | null;
    classrooms?: Classroom[];
    planned?: PlannedClass[];
    receipt?: VacationReceipt;
} = {}) {
    const { queryClient } = getContext();
    activeClient = queryClient;
    receiptData = receipt;
    queryClient.setQueryData(meQueryOptions.queryKey, account);
    queryClient.setQueryData(allClassroomsQueryOptions.queryKey, classrooms);
    queryClient.setQueryData(vacationReceiptOptions.queryKey, receipt);
    queryClient.setQueryData(vacationRestrictionsOptions.queryKey, []);
    plannedSchedule.set(planned);
    const view = dom.testing.render(
        <QueryClientProvider client={queryClient}>
            <DesktopContext value={desktop}>
                <SchedulePreview />
            </DesktopContext>
        </QueryClientProvider>
    );
    const click = async (name: string) =>
        dom.testing.fireEvent.click(await view.findByRole('button', { name }));
    return { view, click, queryClient };
}

describe('solicitação de matrícula pela grade', () => {
    test('pede confirmação direto da barra, mostra o resultado e invalida o cache de turmas', async () => {
        const { view, click } = setup();
        await click('Fazer matrícula');
        const confirmation = await view.findByRole('alertdialog', {
            name: 'Solicitar matrícula em 2 turmas?'
        });
        expect(confirmation.textContent).toContain('São 120h em 2026.4.');
        expect(requests).toHaveLength(0);

        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests).toEqual([
            {
                path: '/api/me/enrollments',
                body: {
                    classrooms: [
                        { code: 'FGA0108', number: '01', semester: '2026.4' },
                        { code: 'MAT0025', number: '03', semester: '2026.4' }
                    ],
                    removed: []
                }
            }
        ]);
        expect(view.getAllByText('Em processamento')).toHaveLength(2);
        expect(view.getByText(/^Enviada em 23\/12\/2026,? 14:32$/)).toBeTruthy();
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo)]);
        await dom.testing.waitFor(() => expect(classroomsRequests).toBeGreaterThanOrEqual(1));
    });

    test('a grade também pede confirmação, e cancelar a confirmação não envia nada', async () => {
        const { view, click } = setup();
        await click('Ver grade');
        const dialog = await view.findByRole('dialog', { name: 'Minha grade semanal' });
        dom.testing.fireEvent.click(
            dom.testing.within(dialog).getByRole('button', { name: 'Fazer matrícula' })
        );
        await view.findByRole('alertdialog');
        await click('Cancelar');
        expect(requests).toHaveLength(0);
        expect(plannedSchedule.getSnapshot()).toHaveLength(2);
    });

    test('abre o comprovante para imprimir', async () => {
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        await click('Abrir comprovante');
        const preview = await view.findByRole('dialog', { name: 'Comprovante de matrícula' });
        expect(preview.querySelector('iframe')?.src).toStartWith('blob:');
        expect(requests.at(-1)?.path).toBe('/api/me/enrollments/receipt');
    });

    test('avisa quando o comprovante chega vazio', async () => {
        respondReceipt = () => new Response('');
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        await click('Abrir comprovante');
        expect((await view.findByRole('alert')).textContent).toContain('abrir o comprovante');
        expect(view.queryByTitle('Comprovante de matrícula')).toBeNull();
    });

    test('permite reabrir o resultado depois de concluir', async () => {
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        await click('Concluir');
        const isClosed = () =>
            view.queryByRole('dialog', { hidden: true })?.hasAttribute('data-closed') ?? true;
        expect(isClosed()).toBe(true);
        await click('Ver comprovante');
        await dom.testing.waitFor(() => expect(isClosed()).toBe(false));
        expect(await view.findByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('mostra Ver comprovante para solicitação vinda só do SIGAA, sem submitted_at local', async () => {
        const { view, click } = setup({
            desktop: true,
            planned: [],
            receipt: {
                semester: '2026.4',
                classrooms: [
                    {
                        subject_code: 'FGA0030',
                        subject_name: 'Banco de dados',
                        number: '1',
                        professors: [],
                        status: 'pending' as const
                    }
                ]
            }
        });
        await click('Ver comprovante');
        expect(await view.findByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
        expect(view.getByText(/1 turma em 2026\.4\./)).toBeTruthy();
        expect(view.queryByText(/somando 0h/)).toBeNull();
        expect(view.queryByText(/^Enviada em/)).toBeNull();
    });

    test('no desktop o fluxo acontece no painel da grade', async () => {
        const { view, click } = setup({ desktop: true });
        await click('Fazer matrícula');
        expect(view.queryByRole('dialog')).toBeNull();
        expect(view.getByRole('alertdialog')).toBeTruthy();
        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        await click('Concluir');
        expect(view.getByRole('heading', { name: 'Planejamento · 2026.4' })).toBeTruthy();
        await click('Ver comprovante');
        expect(view.getByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('com turmas de vários semestres, envia só as do que está em matrícula', async () => {
        const { view, click } = setup({ desktop: true });
        const regular = { ...calculo, semester: '2027.1' };
        await dom.testing.act(async () => plannedSchedule.set([discreta, regular]));
        await click('Fazer matrícula');
        const confirmation = view.getByRole('alertdialog', {
            name: 'Solicitar matrícula em 1 turma?'
        });
        expect(confirmation.textContent).toContain('São 60h em 2026.4.');
        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests[0].body).toEqual({
            classrooms: [{ code: 'FGA0108', number: '01', semester: '2026.4' }],
            removed: []
        });
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), regular]);
        await click('Concluir');
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        await click('Ver comprovante');
        expect(view.getByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('o comprovante fica na grade do semestre enviado', async () => {
        const { queryClient } = getContext();
        activeClient = queryClient;
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
        queryClient.setQueryData(vacationReceiptOptions.queryKey, receiptData);
        queryClient.setQueryData(vacationRestrictionsOptions.queryKey, []);
        const next = { ...calculo, semester: '2027.1' };
        plannedSchedule.set([discreta, next]);
        const preview = (semester: string) => (
            <QueryClientProvider client={queryClient}>
                <DesktopContext value>
                    <SchedulePreview semester={semester} />
                </DesktopContext>
            </QueryClientProvider>
        );
        const view = dom.testing.render(preview('2027.1'));
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        view.rerender(preview('2026.4'));
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Fazer matrícula' }));
        dom.testing.fireEvent.click(await view.findByRole('button', { name: 'Confirmar' }));
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        view.rerender(preview('2027.1'));
        expect(view.queryByRole('heading', { name: 'Solicitação enviada' })).toBeNull();
        expect(view.getByRole('heading', { name: 'Planejamento · 2027.1' })).toBeTruthy();
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), next]);
    });
});
