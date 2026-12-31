import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';
import type { Middleware } from 'openapi-fetch';

import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import {
    type VacationReceipt,
    vacationReceiptOptions,
    vacationRestrictionsOptions
} from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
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
import { Toaster } from '#/components/ui/toast';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import { localStorageRepository } from '#/lib/local-storage';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let SchedulePreview: typeof import('#/components/schedule/SchedulePreview').SchedulePreview;
let AddToSchedule: typeof import('#/components/schedule/AddToSchedule').AddToSchedule;
let restore: () => Promise<void>;
let activeClient: ReturnType<typeof getContext>['queryClient'] | undefined;

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ AddToSchedule } = await import('#/components/schedule/AddToSchedule'));
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
});
afterAll(() => restore());

const vacationClassroom = { ...classroom, semester: '2026.4' };
const discreta: PlannedClass = {
    ...vacationClassroom,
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
let receiptData: VacationReceipt;
let respond: () => Response | Promise<Response>;
const middleware: Middleware = {
    async onRequest({ request }) {
        const path = new URL(request.url).pathname;
        if (path === '/api/me/enrollments/vacation') return Response.json(receiptData);
        if (path === '/api/me/enrollments/vacation/restrictions') return Response.json([]);
        if (path === '/api/classrooms') return Response.json([]);
        const text = await request.text();
        requests.push({ path, body: text ? JSON.parse(text) : null });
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
    receiptData = { semester: '2026.4', classrooms: [] };
    respond = accepted;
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

const inSigaa = (item: PlannedClass, status: Classroom['status']): Classroom => ({
    id: item.code,
    number: item.number,
    semester: item.semester,
    current: true,
    professors: [],
    subject: { code: item.code, name: item.name },
    status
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
            <Toaster>
                <DesktopContext value={desktop}>
                    <SchedulePreview />
                </DesktopContext>
            </Toaster>
        </QueryClientProvider>
    );
    const click = async (name: string) =>
        dom.testing.fireEvent.click(await view.findByRole('button', { name }));
    return { view, click };
}

describe('erros, travas e períodos da matrícula', () => {
    test.each([
        'Você já solicitou matrícula nesta turma.',
        'Segundo o SIGAA, você já cursou uma turma de férias neste período.'
    ])('mostra a recusa da API sem repetir a solicitação — %s', async (detail) => {
        respond = () => {
            throw new ApiError(422, detail);
        };
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        expect((await view.findByRole('alert')).textContent).toBe(detail);
        expect(requests).toHaveLength(1);
    });

    const discretaReceipt: VacationReceipt = {
        semester: '2026.4',
        classrooms: [
            {
                subject_code: discreta.code,
                subject_name: discreta.name,
                number: '01',
                professors: [],
                status: 'pending' as const
            }
        ]
    };

    test('envio parcial marca somente a turma confirmada e mantém o título de atualização', async () => {
        respond = () =>
            Response.json({
                submitted_at: SUBMITTED_AT,
                classrooms: [],
                removed: [{ code: discreta.code, number: '1', semester: discreta.semester }],
                partial_error: 'Choque de horários.'
            });
        const { view, click } = setup({
            desktop: true,
            planned: [{ ...sent(discreta), removing: true }, calculo],
            receipt: discretaReceipt
        });
        await click('Atualizar matrícula');
        await click('Confirmar');
        expect((await view.findByRole('alert')).textContent).toContain('Choque de horários.');
        expect(
            view.getByRole('alertdialog', { name: 'Atualizar matrícula em 2026.4?' })
        ).toBeTruthy();
        expect(plannedSchedule.getSnapshot()).toEqual([calculo]);
        expect(view.queryByText('Solicitação enviada')).toBeNull();
    });

    test.each([false, true])(
        'expiração de sessão no meio do lote preserva o aviso em toast e fecha o diálogo (desktop=%s)',
        async (desktop) => {
            respond = () =>
                Response.json({
                    submitted_at: SUBMITTED_AT,
                    classrooms: [],
                    removed: [{ code: discreta.code, number: '1', semester: discreta.semester }],
                    partial_error:
                        'Sua sessão no SIGAA expirou. Faça login novamente para continuar.',
                    session_expired: true
                });
            const { view, click } = setup({
                desktop,
                planned: [{ ...sent(discreta), removing: true }, calculo],
                receipt: discretaReceipt
            });
            await click('Atualizar matrícula');
            await click('Confirmar');
            expect(await view.findByText('Sessão expirada durante a matrícula')).toBeTruthy();
            expect(
                view.getByText(/Retiradas confirmadas: 1\. Solicitações confirmadas: 0\./)
            ).toBeTruthy();
            expect(view.queryByRole('alertdialog')).toBeNull();
            expect(activeClient?.getQueryData(meQueryOptions.queryKey)).toBeNull();
        }
    );

    test.each([
        [200, /Retiradas confirmadas: 1\. Solicitações confirmadas: 0\. Choque de horários\./],
        [409, /Matrículas em processamento/],
        [422, /Choque de horários/],
        [502, /Confira o SIGAA antes de tentar novamente/]
    ] as const)(
        'prazo encerrado durante o envio preserva o aviso e a sessão (HTTP %i)',
        async (status, aviso) => {
            setSystemTime(new Date('2026-12-28T23:59:58-03:00'));
            const pending = Promise.withResolvers<Response>();
            respond = () => pending.promise;
            const { view, click } = setup({
                desktop: true,
                planned: [{ ...sent(discreta), removing: true }, calculo],
                receipt: discretaReceipt
            });
            await click('Atualizar matrícula');
            await click('Confirmar');
            await dom.testing.waitFor(() => expect(requests).toHaveLength(1));
            setSystemTime(new Date('2026-12-29T00:00:02-03:00'));
            await dom.testing.act(async () => {
                if (status !== 200) {
                    const detail =
                        status === 409 ? 'Matrículas em processamento' : 'Choque de horários';
                    pending.reject(new ApiError(status, detail));
                    return;
                }
                pending.resolve(
                    Response.json({
                        submitted_at: '2026-12-29T00:00:01-03:00',
                        classrooms: [],
                        removed: [
                            { code: discreta.code, number: '1', semester: discreta.semester }
                        ],
                        partial_error: 'Choque de horários.',
                        session_expired: false
                    })
                );
            });
            expect(await view.findByText('Matrícula encerrada durante o envio')).toBeTruthy();
            expect(view.getByText(aviso)).toBeTruthy();
            expect(view.queryByRole('alertdialog')).toBeNull();
            expect(activeClient?.getQueryData(meQueryOptions.queryKey)).toEqual(user);
        }
    );

    test('falha 502 mantém a grade e permite tentar de novo', async () => {
        respond = () => {
            throw new ApiError(502, 'SIGAA is unavailable');
        };
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        expect((await view.findByRole('alert')).textContent).toBe(
            'Não foi possível confirmar o envio. Confira o SIGAA antes de tentar novamente.'
        );
        expect(plannedSchedule.getSnapshot()).toHaveLength(2);
        respond = accepted;
        await click('Confirmar');
        expect(await view.findByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('durante o envio não fecha a confirmação nem envia duas vezes em clique duplo', async () => {
        const pending = Promise.withResolvers<Response>();
        respond = () => pending.promise;
        const { view, click } = setup();
        await click('Fazer matrícula');
        const confirmButton = await view.findByRole('button', { name: 'Confirmar' });
        dom.testing.fireEvent.click(confirmButton);
        dom.testing.fireEvent.click(confirmButton);
        const sending = await view.findByRole('button', { name: 'Enviando…' });
        expect(sending.hasAttribute('disabled')).toBe(true);
        dom.testing.fireEvent.keyDown(view.getByRole('alertdialog'), { key: 'Escape' });
        expect(view.getByRole('alertdialog').hasAttribute('data-open')).toBe(true);
        const late = { ...calculo, code: 'FIS0001' };
        await dom.testing.act(async () => {
            plannedSchedule.set([discreta, calculo, late]);
            pending.resolve(accepted());
        });
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests).toHaveLength(1);
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo), late]);
    });

    test('fora do período ou em semestre regular, a grade não oferece a matrícula', async () => {
        setSystemTime(new Date('2026-12-29T12:00:00-03:00'));
        const { view, click } = setup();
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        await click('Ver grade');
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        expect(view.getByRole('button', { name: 'Baixar imagem' })).toBeTruthy();

        dom.testing.cleanup();
        setSystemTime(new Date('2026-07-28T12:00:00-03:00'));
        const regular = setup({ planned: [{ ...discreta, semester: '2026.2' }] });
        expect(regular.view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
    });

    test('com a matrícula fechada, a turma em processamento fica travada até o resultado', async () => {
        const { view, click } = setup({ desktop: true });
        await click('Fazer matrícula');
        await click('Confirmar');
        await click('Concluir');
        setSystemTime(new Date('2026-12-29T12:00:00-03:00'));

        const late = { ...calculo, code: 'FIS0001' };
        await dom.testing.act(async () =>
            plannedSchedule.set([...plannedSchedule.getSnapshot(), late])
        );
        expect(view.getAllByText('Em processamento')).toHaveLength(2);
        expect(view.getAllByRole('button', { name: /^Remover da grade/ })).toHaveLength(1);
        await click('Limpar');
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo)]);

        // Após o resultado sem retorno do comprovante, a turma antiga não volta como rascunho.
        setSystemTime(new Date('2027-01-05T12:00:00-03:00'));
        receiptData = { semester: '2026.4', classrooms: [] };
        activeClient?.setQueryData(vacationReceiptOptions.queryKey, receiptData);
        await dom.testing.act(async () =>
            plannedSchedule.set([sent(discreta), sent(calculo), late])
        );
        await click('Fazer matrícula');
        expect(
            view.getByRole('alertdialog', { name: 'Solicitar matrícula em 1 turma?' })
        ).toBeTruthy();
    });

    test('turma em curso no SIGAA não sai da grade nem entra na solicitação', async () => {
        const { view, click } = setup({
            desktop: true,
            classrooms: [inSigaa(discreta, 'cursando')]
        });
        expect(view.getByText('Cursando')).toBeTruthy();
        expect(view.getAllByRole('button', { name: /^Remover da grade/ })).toHaveLength(1);
        await click('Fazer matrícula');
        expect(
            view.getByRole('alertdialog', { name: 'Solicitar matrícula em 1 turma?' })
        ).toBeTruthy();
        await click('Cancelar');
        await click('Limpar');
        expect(plannedSchedule.getSnapshot()).toEqual([discreta]);
    });

    test('turma em curso entra na grade sem ter sido planejada', async () => {
        const { view } = setup({
            desktop: true,
            classrooms: [inSigaa({ ...discreta, code: 'FIS0001', name: 'Física 1' }, 'cursando')]
        });
        expect(view.getByRole('heading', { name: 'Física 1' })).toBeTruthy();
        expect(view.queryByRole('button', { name: /^Remover da grade: FIS0001/ })).toBeNull();
        expect(plannedSchedule.getSnapshot()).toEqual([discreta, calculo]);
    });

    test('na busca, com a matrícula fechada, a turma em processamento aparece travada', () => {
        setSystemTime(new Date('2026-12-29T12:00:00-03:00'));
        const { queryClient } = getContext();
        activeClient = queryClient;
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
        plannedSchedule.set([sent(discreta)]);
        const view = dom.testing.render(
            <QueryClientProvider client={queryClient}>
                <AddToSchedule subject={subject} classroom={vacationClassroom} />
            </QueryClientProvider>
        );
        const button = view.getByRole('button', { name: 'Em processamento: FGA0108, turma 01' });
        expect(button.hasAttribute('disabled')).toBe(true);
    });

    test('visitante monta a grade, mas não vê a matrícula', async () => {
        const { view, click } = setup({ account: null });
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        await click('Ver grade');
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
    });

    test('ignora dados corrompidos no localStorage sem quebrar a grade', () => {
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, { broken: true });
        plannedSchedule.clear();
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, { broken: true });
        // Limpa snapshot em memória ao desmontar; uma nova leitura cai no fallback vazio.
        expect(plannedSchedule.getSnapshot()).toEqual([]);
        const { view } = setup({ desktop: true, planned: [] });
        expect(view.getByRole('heading', { name: 'Monte sua grade' })).toBeTruthy();
    });
});
