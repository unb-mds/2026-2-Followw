import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';
import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions, type Classroom } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
    setSystemTime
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
let AddToSchedule: typeof import('#/components/schedule/AddToSchedule').AddToSchedule;
let restore: () => Promise<void>;

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ AddToSchedule } = await import('#/components/schedule/AddToSchedule'));
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
});
afterAll(() => restore());

const discreta: PlannedClass = {
    ...classroom,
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

const requests: { path: string; body: Record<string, unknown> | null }[] = [];
let respond: () => Response | Promise<Response>;
let respondReceipt: () => Response;
const middleware: Middleware = {
    async onRequest({ request }) {
        const path = new URL(request.url).pathname;
        const text = await request.text();
        requests.push({ path, body: text ? JSON.parse(text) : null });
        if (path.endsWith('/receipt')) return respondReceipt();
        return respond();
    }
};
const SUBMITTED_AT = '2026-07-28T14:32:00-03:00';
const sent = ({ removed_at: _removed, readding: _readding, ...item }: PlannedClass) => ({
    ...item,
    submitted_at: SUBMITTED_AT
});
const accepted = () =>
    Response.json({ submitted_at: SUBMITTED_AT, ...requests.at(-1)?.body }, { status: 201 });

beforeEach(() => {
    setSystemTime(new Date('2026-07-28T12:00:00-03:00'));
    respond = accepted;
    respondReceipt = () =>
        new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    apiClient.use(middleware);
});
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    apiClient.eject(middleware);
    getContext().queryClient.clear();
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
    classrooms = []
}: { desktop?: boolean; account?: typeof user | null; classrooms?: Classroom[] } = {}) {
    const { queryClient } = getContext();
    queryClient.setQueryData(meQueryOptions.queryKey, account);
    queryClient.setQueryData(allClassroomsQueryOptions.queryKey, classrooms);
    plannedSchedule.set([discreta, calculo]);
    const view = dom.testing.render(
        <QueryClientProvider client={queryClient}>
            <DesktopContext value={desktop}>
                <SchedulePreview />
            </DesktopContext>
        </QueryClientProvider>
    );
    const click = async (name: string) =>
        dom.testing.fireEvent.click(await view.findByRole('button', { name }));
    return { view, click };
}

describe('solicitação de matrícula pela grade', () => {
    test('pede confirmação direto da barra e mostra o resultado no modal', async () => {
        const { view, click } = setup();
        await click('Fazer matrícula');
        const confirmation = await view.findByRole('alertdialog', {
            name: 'Solicitar matrícula em 2 turmas?'
        });
        expect(confirmation.textContent).toContain('São 120h em 2026.2.');
        expect(requests).toHaveLength(0);

        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests).toEqual([
            {
                path: '/api/me/enrollments',
                body: {
                    classrooms: [
                        { code: 'FGA0108', number: '01', semester: '2026.2' },
                        { code: 'MAT0025', number: '03', semester: '2026.2' }
                    ],
                    removed: []
                }
            }
        ]);
        expect(view.getAllByText('Em processamento')).toHaveLength(2);
        expect(view.getByText(/^Enviada em 28\/07\/2026,? 14:32$/)).toBeTruthy();
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo)]);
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
        // O happy-dom não conclui a animação de saída: vale o estado do modal.
        const isClosed = () =>
            view.queryByRole('dialog', { hidden: true })?.hasAttribute('data-closed') ?? true;
        expect(isClosed()).toBe(true);
        await click('Ver comprovante');
        await dom.testing.waitFor(() => expect(isClosed()).toBe(false));
        expect(await view.findByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('mostra a recusa específica da API sem repetir a solicitação', async () => {
        const detail = 'Você já solicitou matrícula nesta turma.';
        respond = () => {
            throw new ApiError(422, detail);
        };
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        expect((await view.findByRole('alert')).textContent).toBe(detail);
        expect(requests).toHaveLength(1);
    });

    test('envio parcial marca somente a turma confirmada e avisa o aluno', async () => {
        respond = () =>
            Response.json({
                submitted_at: SUBMITTED_AT,
                classrooms: [{ code: calculo.code, number: '3', semester: calculo.semester }],
                removed: [],
                partial_error: 'Choque de horários.'
            });
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        expect((await view.findByRole('alert')).textContent).toContain('Choque de horários.');
        expect(plannedSchedule.getSnapshot()).toEqual([discreta, sent(calculo)]);
        expect(view.queryByText('Solicitação enviada')).toBeNull();
    });

    test('falha no envio mantém a grade e permite tentar de novo', async () => {
        respond = () => Response.json({ detail: 'SIGAA fora do ar' }, { status: 502 });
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

    test('durante o envio não fecha a confirmação nem envia duas vezes', async () => {
        const pending = Promise.withResolvers<Response>();
        respond = () => pending.promise;
        const { view, click } = setup();
        await click('Fazer matrícula');
        await click('Confirmar');
        const sending = await view.findByRole('button', { name: 'Enviando…' });
        expect(sending.hasAttribute('disabled')).toBe(true);
        dom.testing.fireEvent.keyDown(view.getByRole('alertdialog'), { key: 'Escape' });
        expect(view.getByRole('alertdialog').hasAttribute('data-open')).toBe(true);
        // Uma turma adicionada durante o envio continua na grade.
        const late = { ...calculo, code: 'FIS0001' };
        await dom.testing.act(async () => {
            plannedSchedule.set([discreta, calculo, late]);
            pending.resolve(accepted());
        });
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests).toHaveLength(1);
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo), late]);
    });

    test('no desktop o fluxo acontece no painel da grade', async () => {
        const { view, click } = setup({ desktop: true });
        await click('Fazer matrícula');
        expect(view.queryByRole('dialog')).toBeNull();
        expect(view.getByRole('alertdialog')).toBeTruthy();
        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        await click('Concluir');
        expect(view.getByRole('heading', { name: 'Planejamento · 2026.2' })).toBeTruthy();
        await click('Ver comprovante');
        expect(view.getByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('fora do período de matrícula, a grade não oferece a matrícula', async () => {
        setSystemTime(new Date('2026-07-30T12:00:00-03:00'));
        const { view, click } = setup();
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        await click('Ver grade');
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        expect(view.getByRole('button', { name: 'Baixar imagem' })).toBeTruthy();
    });

    test('com turmas de vários semestres, envia só as do que está em matrícula', async () => {
        const { view, click } = setup({ desktop: true });
        const summer = { ...calculo, semester: '2026.4' };
        await dom.testing.act(async () => plannedSchedule.set([discreta, summer]));
        await click('Fazer matrícula');
        const confirmation = view.getByRole('alertdialog', {
            name: 'Solicitar matrícula em 1 turma?'
        });
        expect(confirmation.textContent).toContain('São 60h em 2026.2.');
        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests[0].body).toEqual({
            classrooms: [{ code: 'FGA0108', number: '01', semester: '2026.2' }],
            removed: []
        });
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), summer]);
        await click('Concluir');
        expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
        await click('Ver comprovante');
        expect(view.getByRole('heading', { name: 'Solicitação enviada' })).toBeTruthy();
    });

    test('o comprovante fica na grade do semestre enviado', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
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
        view.rerender(preview('2026.2'));
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Fazer matrícula' }));
        dom.testing.fireEvent.click(await view.findByRole('button', { name: 'Confirmar' }));
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        view.rerender(preview('2027.1'));
        expect(view.queryByRole('heading', { name: 'Solicitação enviada' })).toBeNull();
        expect(view.getByRole('heading', { name: 'Planejamento · 2027.1' })).toBeTruthy();
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), next]);
    });

    test('com a matrícula fechada, a turma em processamento não sai da grade até o resultado', async () => {
        const { view, click } = setup({ desktop: true });
        await click('Fazer matrícula');
        await click('Confirmar');
        await click('Concluir');
        setSystemTime(new Date('2026-07-30T12:00:00-03:00'));

        const late = { ...calculo, code: 'FIS0001' };
        await dom.testing.act(async () =>
            plannedSchedule.set([...plannedSchedule.getSnapshot(), late])
        );
        expect(view.getAllByText('Em processamento')).toHaveLength(2);
        expect(view.getAllByRole('button', { name: /^Remover da grade/ })).toHaveLength(1);
        await click('Limpar');
        expect(plannedSchedule.getSnapshot()).toEqual([sent(discreta), sent(calculo)]);

        setSystemTime(new Date('2026-07-31T12:01:00-03:00'));
        await dom.testing.act(async () => plannedSchedule.set([sent(discreta), sent(calculo)]));
        expect(view.queryByText('Em processamento')).toBeNull();
        expect(view.queryByRole('heading', { name: 'Planejamento · 2026.2' })).toBeNull();

        // Na rematrícula, solicitações antigas não voltam a ser enviadas sem seleção explícita.
        setSystemTime(new Date('2026-08-03T12:00:00-03:00'));
        respond = () =>
            Response.json(
                { submitted_at: '2026-08-03T12:00:00-03:00', classrooms: [late], removed: [] },
                { status: 201 }
            );
        await dom.testing.act(async () =>
            plannedSchedule.set([sent(discreta), sent(calculo), late])
        );
        await click('Fazer matrícula');
        expect(
            view.getByRole('alertdialog', { name: 'Solicitar matrícula em 1 turma?' })
        ).toBeTruthy();
        await click('Confirmar');
        await view.findByRole('heading', { name: 'Solicitação enviada' });
        expect(requests.at(-1)?.body).toEqual({
            classrooms: [{ code: 'FIS0001', number: '03', semester: '2026.2' }],
            removed: []
        });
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
        setSystemTime(new Date('2026-07-30T12:00:00-03:00'));
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
        plannedSchedule.set([sent(discreta)]);
        const view = dom.testing.render(
            <QueryClientProvider client={queryClient}>
                <AddToSchedule subject={subject} classroom={classroom} />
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
});
