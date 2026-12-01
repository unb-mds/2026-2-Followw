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
    const calendar = view.getByRole('link', { name: 'Calendário acadêmico' });
    expect(calendar.getAttribute('href')).toBe('/calendario-academico');
    expect(calendar.hasAttribute('aria-expanded')).toBe(false);
    expect(view.getByRole('heading', { name: 'Semestre', level: 2 })).toBeTruthy();
    expect(view.getByRole('heading', { name: '13 Dias' })).toBeTruthy();
    expect(view.getByText('2026.2')).toBeTruthy();
    expect(view.queryByRole('heading', { name: 'Próximas datas' })).toBeNull();
    expect(view.queryByText('Término do Período de Aulas')).toBeNull();
});

test('usa o singular quando falta um dia para o fim das aulas', () => {
    const view = renderSection('2026-12-13');
    expect(view.getByRole('heading', { name: '1 Dia' })).toBeTruthy();
});

test('exibe zero no último dia de aulas', () => {
    const view = renderSection('2026-12-14');
    expect(view.getByRole('heading', { name: '0 Dias' })).toBeTruthy();
    expect(view.getByText('Último dia de aulas')).toBeTruthy();
});

test('atualiza o contorno de progresso conforme o semestre avança', () => {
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
