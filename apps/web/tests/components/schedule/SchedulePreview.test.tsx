import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';
import type { Middleware } from 'openapi-fetch';

import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test';
import { useLayoutEffect } from 'react';

import { getContext } from '#/integrations/tanstack-query/root-provider';
import { localStorageRepository } from '#/lib/local-storage';
import { clearSession, startSession } from '#/queries/auth';
import { meQueryOptions } from '#/queries/me';

let AddToSchedule: typeof import('#/components/schedule/AddToSchedule').AddToSchedule;
let SchedulePreview: typeof import('#/components/schedule/SchedulePreview').SchedulePreview;
let Toaster: typeof import('#/components/ui/toast').Toaster;

import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let restoreLayoutEffect: () => Promise<void>;
beforeAll(async () => {
    const { useIsoLayoutEffect } = await import('@base-ui/utils/useIsoLayoutEffect');
    await mock.module('@base-ui/utils/useIsoLayoutEffect', () => ({
        useIsoLayoutEffect: useLayoutEffect
    }));
    restoreLayoutEffect = async () => {
        await mock.module('@base-ui/utils/useIsoLayoutEffect', () => ({ useIsoLayoutEffect }));
    };
    ({ AddToSchedule } = await import('#/components/schedule/AddToSchedule'));
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
    ({ Toaster } = await import('#/components/ui/toast'));
});
afterAll(() => restoreLayoutEffect());
afterEach(() => {
    dom.testing.cleanup();
    localStorage.clear();
});

// A carga máxima vem do /me, como na página.
function render(ui: React.ReactNode, maxHours: number | null = null) {
    const { queryClient } = getContext();
    const profile: typeof user = { ...user, period_max_workload: maxHours };
    queryClient.setQueryData(meQueryOptions.queryKey, profile);
    return dom.testing.render(
        <QueryClientProvider client={queryClient}>
            <Toaster>{ui}</Toaster>
        </QueryClientProvider>
    );
}

function setup(alternative: Partial<SubjectClassroom> = {}) {
    return render(
        <>
            <SchedulePreview />
            <AddToSchedule subject={subject} classroom={classroom} />
            <AddToSchedule
                subject={{ ...subject, code: 'FGA0001' }}
                classroom={{ ...classroom, ...alternative }}
            />
        </>
    );
}

const button = (view: ReturnType<typeof setup>, name: string) => view.getByRole('button', { name });

describe('montagem da grade semanal', () => {
    test('preserva o ícone durante a transformação de adicionar para remover e de volta', () => {
        const view = setup();
        const add = button(view, 'Adicionar à grade: FGA0108, turma 01');
        const icon = add.querySelector('svg');
        expect(add.getAttribute('aria-pressed')).toBe('false');
        dom.testing.fireEvent.click(add);
        const remove = button(view, 'Remover da grade: FGA0108, turma 01');
        expect(remove).toBe(add);
        expect(remove.querySelector('svg')).toBe(icon);
        expect(remove.getAttribute('aria-pressed')).toBe('true');
        dom.testing.fireEvent.click(remove);
        expect(button(view, 'Adicionar à grade: FGA0108, turma 01').querySelector('svg')).toBe(
            icon
        );
        expect(add.getAttribute('aria-pressed')).toBe('false');
    });

    test.each(['logout', 'login', 'sessão expirada'])(
        'limpa a grade salva e montada ao mudar a sessão (%s) sem herdar conflitos',
        async (change) => {
            const { fireEvent, act } = dom.testing;
            const { queryClient } = getContext();
            const view = setup();
            localStorageRepository.set(STORAGE_KEYS.THEME, 'dark');
            fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
            expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(1);
            const middleware: Middleware = {
                onRequest: () => Response.json({ registration: 'outra-conta' })
            };
            apiClient.use(middleware);
            try {
                await act(async () => {
                    if (change === 'login') await startSession(queryClient);
                    else if (change === 'logout') await clearSession(queryClient);
                    else {
                        await queryClient
                            .query({
                                queryKey: ['get', '/classrooms'],
                                queryFn: () => Promise.reject(new ApiError(401, 'expirada'))
                            })
                            .catch(() => {});
                    }
                });
            } finally {
                apiClient.eject(middleware);
                queryClient.clear();
            }
            expect(localStorage.getItem('followw:schedule')).toBeNull();
            expect(localStorageRepository.get(STORAGE_KEYS.THEME)).toBe('dark');
            expect(view.queryByRole('toolbar')).toBeNull();
            fireEvent.click(button(view, 'Adicionar à grade: FGA0001, turma 01'));
            expect(view.queryByText('Não foi possível adicionar à grade')).toBeNull();
            expect(button(view, 'Remover da grade: FGA0001, turma 01')).toBeTruthy();
            view.unmount();
            const restored = setup();
            expect(
                button(restored, 'Conflito de horário com FGA0001: FGA0108, turma 01')
            ).toBeTruthy();
        }
    );

    test('bloqueia turmas acima da carga máxima por período do curso', async () => {
        const { fireEvent } = dom.testing;
        const view = render(
            <>
                <SchedulePreview />
                <AddToSchedule subject={subject} classroom={classroom} />
                <AddToSchedule
                    subject={{ ...subject, code: 'FGA0001' }}
                    classroom={{ ...classroom, schedule: '24M12' }}
                />
                <AddToSchedule
                    subject={{ ...subject, code: 'FGA0002', hours: 30 }}
                    classroom={{ ...classroom, schedule: '6M12' }}
                />
                <AddToSchedule
                    subject={{ ...subject, code: 'FGA0003' }}
                    classroom={{ ...classroom, semester: '2027.1' }}
                />
            </>,
            100
        );
        const add = (code: string) => button(view, `Adicionar à grade: ${code}, turma 01`);
        fireEvent.click(add('FGA0108'));
        fireEvent.click(add('FGA0001'));
        expect(view.getByText(/ultrapassa a carga horária máxima de 100h/)).toBeTruthy();
        expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(1);
        expect(add('FGA0002').hasAttribute('disabled')).toBe(false);
        expect(add('FGA0003').hasAttribute('disabled')).toBe(false);
        fireEvent.click(add('FGA0002'));
        fireEvent.click(button(view, 'Remover da grade: FGA0108, turma 01'));
        expect(add('FGA0001').hasAttribute('disabled')).toBe(false);
        fireEvent.click(add('FGA0001'));
        fireEvent.click(button(view, 'Ver grade'));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByText('90h de 100h')).toBeTruthy();
    });

    test.each(['24M12', null])(
        'avisa sobre matéria repetida mesmo sem conflito de horário: %s',
        (schedule) => {
            const { fireEvent } = dom.testing;
            const view = render(
                <>
                    <AddToSchedule subject={subject} classroom={classroom} />
                    <AddToSchedule
                        subject={subject}
                        classroom={{ ...classroom, number: '02', schedule }}
                    />
                </>
            );
            expect(
                button(view, 'Adicionar à grade: FGA0108, turma 02').hasAttribute('disabled')
            ).toBe(false);
            fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
            fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 02'));
            expect(view.getByText(/já está na grade do semestre 2026.2, na turma 01/)).toBeTruthy();
            expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(1);
            fireEvent.click(button(view, 'Remover da grade: FGA0108, turma 01'));
            fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 02'));
            expect(
                button(view, 'Remover da grade: FGA0108, turma 02').getAttribute('aria-pressed')
            ).toBe('true');
        }
    );

    test('semestres distintos não geram choques entre si', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ semester: '2027.1' });
        for (const code of ['FGA0108', 'FGA0001']) {
            fireEvent.click(
                view.getByRole('button', { name: `Adicionar à grade: ${code}, turma 01` })
            );
        }
        fireEvent.click(view.getByRole('button', { name: 'Ver grade' }));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getAllByRole('region', { name: /^Grade semanal/ })).toHaveLength(2);
        expect(view.queryByText('Choque de horário')).toBeNull();
    });

    test('abre a grade num diálogo e permite remover', async () => {
        const { fireEvent } = dom.testing;
        const view = setup();
        expect(view.queryByText('Minha grade semanal')).toBeNull();
        fireEvent.click(view.getByRole('button', { name: 'Adicionar à grade: FGA0108, turma 01' }));
        expect(view.queryByText('Minha grade semanal')).toBeNull();
        fireEvent.click(view.getByRole('button', { name: 'Ver grade' }));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByRole('button', { name: 'Baixar imagem' }).hasAttribute('disabled')).toBe(
            false
        );
        for (const day of ['Ter', 'Qui'])
            expect(
                view.getByRole('figure', { name: new RegExp(`${day}, 14:00–15:50: .*FGA0108`) })
            ).toBeTruthy();
        const card = dom.testing.within(view.getByRole('listitem'));
        const code = card.getByText('FGA0108');
        const name = card.getByRole('heading', { name: 'Matemática Discreta 2' });
        const time = card.getByText('Ter, Qui · 14:00–15:50');
        expect(code.compareDocumentPosition(name)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        expect(name.compareDocumentPosition(time)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        expect(card.queryByText('2026.2')).toBeNull();
        fireEvent.click(
            view.getAllByRole('button', { name: 'Remover da grade: FGA0108, turma 01' })[0]
        );
        expect(view.queryByRole('region', { name: /^Grade semanal/ })).toBeNull();
        expect(view.queryByRole('button', { name: 'Baixar imagem' })).toBeNull();
        expect(view.getByRole('heading', { name: 'Monte sua grade' })).toBeTruthy();
        expect(
            view.getByText('Abra uma matéria e use o botão + para adicionar uma turma.')
        ).toBeTruthy();
    });

    test('troca o + pelo relógio amarelo só enquanto há conflito de horário', () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '3T3' });
        const other = button(view, 'Adicionar à grade: FGA0001, turma 01');
        expect(other.querySelector('.lucide-plus')).toBeTruthy();
        fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
        expect(other.getAttribute('aria-label')).toBe(
            'Conflito de horário com FGA0108: FGA0001, turma 01'
        );
        expect(other.querySelector('.lucide-clock')).toBeTruthy();
        expect(other.className).toContain('text-warning');
        fireEvent.click(button(view, 'Remover da grade: FGA0108, turma 01'));
        expect(button(view, 'Adicionar à grade: FGA0001, turma 01')).toBe(other);
        expect(other.querySelector('.lucide-plus')).toBeTruthy();
    });

    test('sem choque de horário ou em outro semestre, o + continua', () => {
        for (const alternative of [{ schedule: '24M12' }, { semester: '2027.1' }]) {
            const view = setup(alternative);
            dom.testing.fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
            expect(button(view, 'Adicionar à grade: FGA0001, turma 01')).toBeTruthy();
            view.unmount();
            localStorage.clear();
        }
    });

    test('avisa sobre sobreposição parcial e permite adicionar após remover o conflito', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '3T3' });
        fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
        const blocked = button(view, 'Conflito de horário com FGA0108: FGA0001, turma 01');
        expect(blocked.hasAttribute('disabled')).toBe(false);
        fireEvent.click(blocked);
        expect(view.getByText(/O horário de .*FGA0001.* conflita com .*FGA0108/)).toBeTruthy();
        expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(1);
        fireEvent.click(blocked);
        expect(view.getAllByText('Não foi possível adicionar à grade')).toHaveLength(1);
        fireEvent.click(await view.findByRole('button', { name: 'Fechar aviso' }));
        expect(
            view.getByText('Não foi possível adicionar à grade').closest('[data-ending-style]') !==
                null
        ).toBe(true);
        fireEvent.click(button(view, 'Remover da grade: FGA0108, turma 01'));
        expect(blocked.hasAttribute('disabled')).toBe(false);
        fireEvent.click(blocked);
        fireEvent.click(view.getByRole('button', { name: 'Ver grade' }));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByRole('region', { name: 'Grade semanal 2026.2' }).textContent).toContain(
            'FGA0001'
        );
        expect(
            view.getByRole('region', { name: 'Grade semanal 2026.2' }).textContent
        ).not.toContain('FGA0108');
    });

    test('barra aparece com turmas selecionadas e limpar esvazia a grade', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '24M12' });
        expect(view.queryByRole('toolbar')).toBeNull();
        fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
        expect(view.getByRole('toolbar', { name: 'Turmas selecionadas' }).textContent).toContain(
            '1 turma'
        );
        fireEvent.click(button(view, 'Adicionar à grade: FGA0001, turma 01'));
        expect(view.getByRole('toolbar').textContent).toContain('2 turmas');
        fireEvent.click(button(view, 'Limpar seleção'));
        await dom.testing.waitForElementToBeRemoved(() => view.queryByRole('toolbar'));
        expect(localStorage.getItem('followw:schedule')).toBeNull();
    });

    test('salva a grade no localStorage e restaura ao remontar', () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '24M12' });
        fireEvent.click(button(view, 'Adicionar à grade: FGA0108, turma 01'));
        fireEvent.click(button(view, 'Adicionar à grade: FGA0001, turma 01'));
        expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(2);
        view.unmount();
        const restored = setup({ schedule: '24M12' });
        expect(
            button(restored, 'Remover da grade: FGA0108, turma 01').getAttribute('aria-pressed')
        ).toBe('true');
        fireEvent.click(button(restored, 'Remover da grade: FGA0001, turma 01'));
        expect(JSON.parse(localStorage.getItem('followw:schedule')!)).toHaveLength(1);
    });

    test('fechar e reabrir mantém seleção', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '35T4' });
        for (const code of ['FGA0108', 'FGA0001'])
            fireEvent.click(
                view.getByRole('button', { name: `Adicionar à grade: ${code}, turma 01` })
            );
        const trigger = view.getByRole('button', { name: 'Ver grade' });
        fireEvent.click(trigger);
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByRole('region', { name: 'Grade semanal 2026.2' }).textContent).toContain(
            'FGA0001'
        );
        fireEvent.click(view.getByRole('button', { name: 'Fechar grade semanal' }));
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(trigger);
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByRole('region', { name: 'Grade semanal 2026.2' }).textContent).toContain(
            'FGA0001'
        );
    });

    test('horários adjacentes não conflitam e a grade exibe segunda a sábado', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ schedule: '35T4 17N1' });
        for (const code of ['FGA0108', 'FGA0001'])
            fireEvent.click(
                view.getByRole('button', { name: `Adicionar à grade: ${code}, turma 01` })
            );
        fireEvent.click(view.getByRole('button', { name: 'Ver grade' }));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.queryByText('Choque de horário')).toBeNull();
        const grid = view.getByRole('region', { name: 'Grade semanal 2026.2' });
        const columns = dom.testing.within(grid).getAllByText(/^(Seg|Ter|Qua|Qui|Sex|Sáb|Dom)$/);
        expect(columns.map((column) => column.textContent)).toEqual([
            'Seg',
            'Ter',
            'Qua',
            'Qui',
            'Sex',
            'Sáb'
        ]);
        expect(view.getByRole('figure', { name: /Sáb, 19:00–19:50: .*FGA0001/ })).toBeTruthy();
        expect(view.queryByRole('figure', { name: /Dom/ })).toBeNull();
    });

    test('turma sem horário fica na lista e semestres diferentes têm grades separadas', async () => {
        const { fireEvent } = dom.testing;
        const view = setup({ semester: '2027.1', schedule: null });
        for (const code of ['FGA0108', 'FGA0001'])
            fireEvent.click(
                view.getByRole('button', { name: `Adicionar à grade: ${code}, turma 01` })
            );
        fireEvent.click(view.getByRole('button', { name: 'Ver grade' }));
        await view.findByRole('dialog', { name: 'Minha grade semanal' });
        expect(view.getByText('FGA0001 · T01: horário a definir.')).toBeTruthy();
        expect(view.getByRole('heading', { name: 'Planejamento · 2027.1' })).toBeTruthy();
        const classesOf = (semester: string) =>
            dom.testing
                .within(view.getByRole('list', { name: `Turmas de ${semester}` }))
                .getAllByRole('listitem');
        expect(classesOf('2027.1')).toHaveLength(1);
        expect(classesOf('2027.1')[0].textContent).toContain('FGA0001');
        expect(view.getAllByRole('region', { name: /^Grade semanal/ })).toHaveLength(2);
        expect(view.queryByText('Choque de horário')).toBeNull();
    });
});
