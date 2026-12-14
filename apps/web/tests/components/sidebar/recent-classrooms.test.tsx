import { afterEach, expect, test } from 'bun:test';

import { recentClassrooms } from '#/lib/recent-classrooms';

import { useDom } from '../../helpers/dom';
import { sidebarPage } from './helpers';

const dom = useDom();
let page: ReturnType<typeof sidebarPage> | undefined;
afterEach(() => {
    dom.testing.cleanup();
    page?.client.clear();
    recentClassrooms.clear();
});

async function render(url: string, user?: Parameters<typeof sidebarPage>[1]) {
    page = sidebarPage(url, user);
    await page.router.load();
    return dom.testing.render(page.element);
}

const recents = (view: Awaited<ReturnType<typeof render>>) =>
    view.queryByRole('region', { name: 'Turmas recentes' });

test('abrir uma turma a coloca nas recentes como página atual, com Turmas marcando o local', async () => {
    const view = await render('/turmas/night?tab=members');
    const section = await view.findByRole('region', { name: 'Turmas recentes' });
    const link = dom.testing.within(section).getByRole('link');
    expect(link.getAttribute('href')).toBe('/turmas/night');
    expect(link.textContent).toBe('MAT2000Disciplina de Noite');
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(view.getByRole('link', { name: 'Turmas' }).getAttribute('aria-current')).toBe('true');
});

test('a turma reaberta volta ao topo e só as últimas 4 ficam', async () => {
    recentClassrooms.set(
        ['a', 'b', 'night', 'c'].map((id) => ({ id, code: id.toUpperCase(), name: `Turma ${id}` }))
    );
    const view = await render('/turmas/night?tab=members');
    await dom.testing.waitFor(() =>
        expect(
            dom.testing
                .within(recents(view)!)
                .getAllByRole('link')
                .map((link) => link.getAttribute('href'))
        ).toEqual(['/turmas/night', '/turmas/a', '/turmas/b', '/turmas/c'])
    );
    await dom.testing.act(() =>
        page!.router.navigate({
            to: '/turmas/$id',
            params: { id: 'morning' },
            search: { tab: 'members' }
        })
    );
    await dom.testing.waitFor(() =>
        expect(
            dom.testing
                .within(recents(view)!)
                .getAllByRole('link')
                .map((link) => link.getAttribute('href'))
        ).toEqual(['/turmas/morning', '/turmas/night', '/turmas/a', '/turmas/b'])
    );
});

test('visitante não vê turmas recentes salvas no aparelho', async () => {
    recentClassrooms.set([{ id: 'night', code: 'MAT2000', name: 'Disciplina de noite' }]);
    const view = await render('/', null);
    expect(recents(view)).toBeNull();
    expect(view.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/perfil');
});
