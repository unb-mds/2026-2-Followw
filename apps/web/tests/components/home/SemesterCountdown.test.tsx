import {
    createRootRoute,
    createRouter,
    createMemoryHistory,
    RouterContextProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import { SemesterSection } from '#/components/home/SemesterSection';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const router = () => createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const renderSection = (today: string) =>
    dom.testing.render(
        <RouterContextProvider router={router()}>
            <SemesterSection today={today} loggedIn={false} />
        </RouterContextProvider>
    );

test('o calendário abre uma nova rota sem expandir datas na home', () => {
    const view = renderSection('2026-12-01');
    const calendar = view.getByRole('link', { name: 'Calendário' });
    expect(calendar.getAttribute('href')).toBe('/calendario');
    expect(calendar.hasAttribute('aria-expanded')).toBe(false);
    expect(view.getByRole('heading', { name: 'Semestre', level: 2 })).toBeTruthy();
    expect(view.getByRole('heading', { name: '13 dias' })).toBeTruthy();
    expect(view.getByText('2026.2')).toBeTruthy();
    expect(view.queryByRole('heading', { name: 'Próximas datas' })).toBeNull();
    expect(view.queryByText('Término do Período de Aulas')).toBeNull();
});

test('usa o singular quando falta um dia para o fim das aulas', () => {
    const view = renderSection('2026-12-13');
    expect(view.getByRole('heading', { name: '1 dia' })).toBeTruthy();
});

test('exibe zero no último dia de aulas', () => {
    const view = renderSection('2026-12-14');
    expect(view.getByRole('heading', { name: '0 dias' })).toBeTruthy();
    expect(view.getByText('Último dia de aulas')).toBeTruthy();
});

test('atualiza a porcentagem de progresso conforme o semestre avança', () => {
    const view = renderSection('2026-12-01');
    const progress = () => view.getByRole('progressbar', { name: 'Progresso do período de aulas' });
    expect(progress().getAttribute('value')).toBe('90');
    view.rerender(
        <RouterContextProvider router={router()}>
            <SemesterSection today="2026-12-14" loggedIn={false} />
        </RouterContextProvider>
    );
    expect(progress().getAttribute('value')).toBe('100');
});

test('alterna entre os dias restantes e a porcentagem do período de aulas', () => {
    const view = renderSection('2026-12-01');
    const toggle = view.getByRole('button', { name: 'Mostrar porcentagem do período de aulas' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    dom.testing.fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(view.getByRole('heading', { name: '90%' })).toBeTruthy();
    expect(view.getByText('do período de aulas')).toBeTruthy();
    dom.testing.fireEvent.pointerOut(toggle, { pointerType: 'mouse' });
    expect(toggle.closest('[data-preview-progress]')?.getAttribute('data-preview-progress')).toBe(
        'true'
    );
    expect(view.queryByText('até o fim das aulas')).toBeNull();

    dom.testing.fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(view.getByRole('heading', { name: '13 dias' })).toBeTruthy();
    expect(view.getByText('até o fim das aulas')).toBeTruthy();
});

test('mostra a prévia com o mouse e oculta ao sair do card', () => {
    const view = renderSection('2026-12-02');
    const toggle = view.getByRole('button', { name: 'Mostrar porcentagem do período de aulas' });
    const preview = () =>
        toggle.closest('[data-preview-progress]')?.getAttribute('data-preview-progress');

    expect(preview()).toBe('false');
    dom.testing.fireEvent.pointerOver(toggle, { pointerType: 'mouse' });
    expect(preview()).toBe('true');
    dom.testing.fireEvent.pointerOut(toggle, { pointerType: 'mouse' });
    expect(preview()).toBe('false');
    dom.testing.fireEvent.pointerOver(toggle, { pointerType: 'touch' });
    expect(preview()).toBe('false');
});

test('repete a animação da porcentagem sem voltar para a contagem de dias', () => {
    const view = renderSection('2026-12-02');
    const toggle = view.getByRole('button', { name: 'Mostrar porcentagem do período de aulas' });
    const replayName = 'Repetir animação do progresso';

    expect(view.queryByRole('button', { name: replayName })).toBeNull();
    dom.testing.fireEvent.click(toggle);
    const replay = view.getByRole('button', { name: replayName });
    const card = replay.closest('[data-hovering-progress]');
    expect(card?.getAttribute('data-hovering-progress')).toBe('false');
    dom.testing.fireEvent.pointerOver(toggle, { pointerType: 'mouse' });
    expect(card?.getAttribute('data-hovering-progress')).toBe('true');

    dom.testing.fireEvent.click(replay);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(view.getByRole('heading', { name: '90%' })).toBeTruthy();
    dom.testing.fireEvent.pointerOut(replay, { pointerType: 'mouse' });
    expect(card?.getAttribute('data-hovering-progress')).toBe('false');
});

test.each([
    ['2026-12-16', '26 dias', 'até o início das aulas de verão'],
    ['2026-12-20', '22 dias', 'até o início das aulas de verão'],
    ['2027-01-10', '1 dia', 'até o início das aulas de verão'],
    ['2027-02-18', '25 dias', 'até o início das aulas'],
    ['2026-07-19', '22 dias', 'até o início das aulas'],
    ['2026-07-22', '19 dias', 'até o início das aulas']
] as const)(
    'aponta para o próximo início de aulas fora do período letivo em %s',
    (today, heading, label) => {
        const view = renderSection(today);
        expect(view.getByRole('heading', { name: heading })).toBeTruthy();
        expect(view.getByText(label)).toBeTruthy();
        expect(view.queryByRole('progressbar')).toBeNull();
        expect(
            view.queryByRole('button', { name: 'Mostrar porcentagem do período de aulas' })
        ).toBeNull();
    }
);

test('volta a contar até o fim das aulas durante o período de verão', () => {
    const view = renderSection('2027-01-11');
    expect(view.getByRole('heading', { name: '37 dias' })).toBeTruthy();
    expect(view.getByText('até o fim das aulas')).toBeTruthy();
    expect(view.getByRole('progressbar', { name: 'Progresso do período de aulas' })).toBeTruthy();
});

test('expande o atalho do calendário quando não há próximo período de aulas', () => {
    const view = renderSection('2028-02-16');
    const calendar = view.getByRole('link', { name: 'Calendário' });
    expect(calendar.className).toContain('col-span-full');
    expect(view.queryByRole('heading', { level: 3 })).toBeNull();
});
