import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { afterEach, expect, test } from 'bun:test';

import { STORAGE_PREFIX } from '#/lib/local-storage';
import { recentClassrooms, resetRecentReorder } from '#/lib/recent-classrooms';

import { useDom } from '../../helpers/dom';
import { sidebarPage } from './helpers';

const dom = useDom();
let page: ReturnType<typeof sidebarPage> | undefined;
afterEach(() => {
    dom.testing.cleanup();
    page?.client.clear();
    recentClassrooms.clear();
    resetRecentReorder();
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

test('ao carregar a página a turma aberta vai ao topo e uma nova entra no lugar da mais antiga', async () => {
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

test('abrir uma turma já salva depois de carregada não muda a ordem', async () => {
    recentClassrooms.set(
        ['night', 'a', 'b', 'c'].map((id) => ({ id, code: id.toUpperCase(), name: `Turma ${id}` }))
    );
    const view = await render('/turmas/night?tab=members');
    const hrefs = () =>
        dom.testing
            .within(recents(view)!)
            .getAllByRole('link')
            .map((link) => link.getAttribute('href'));
    await dom.testing.waitFor(() => expect(hrefs()[0]).toBe('/turmas/night'));
    await dom.testing.act(() =>
        page!.router.navigate({
            to: '/turmas/$id',
            params: { id: 'b' },
            search: { tab: 'members' }
        })
    );
    await dom.testing.waitFor(() =>
        expect(
            dom.testing
                .within(recents(view)!)
                .getAllByRole('link')
                .find((link) => link.getAttribute('href') === '/turmas/b')
                ?.getAttribute('aria-current')
        ).toBe('page')
    );
    expect(hrefs()).toEqual(['/turmas/night', '/turmas/a', '/turmas/b', '/turmas/c']);
});

test('visitante não vê turmas recentes salvas no aparelho', async () => {
    recentClassrooms.set([{ id: 'night', code: 'MAT2000', name: 'Disciplina de noite' }]);
    const view = await render('/', null);
    expect(recents(view)).toBeNull();
    expect(view.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/perfil');
});

test('turma que saiu da lista do usuário não aparece nas recentes', async () => {
    recentClassrooms.set([
        { id: 'antiga', code: 'MAT0001', name: 'Turma antiga' },
        { id: 'night', code: 'MAT2000', name: 'Disciplina de noite' }
    ]);
    const view = await render('/');
    const section = await view.findByRole('region', { name: 'Turmas recentes' });
    expect(
        dom.testing
            .within(section)
            .getAllByRole('link')
            .map((link) => link.getAttribute('href'))
    ).toEqual(['/turmas/night']);
});

test('valor salvo com formato inválido é ignorado', async () => {
    const first = await render('/');
    first.unmount();
    localStorage.setItem(`${STORAGE_PREFIX}recent-classrooms`, JSON.stringify([{ id: 1 }, null]));
    const view = await render('/');
    expect(view.getByRole('link', { name: 'Perfil' })).toBeDefined();
    expect(recents(view)).toBeNull();
});

test('clicar numa turma da sidebar a partir da home não reordena a lista', async () => {
    recentClassrooms.set(
        ['a', 'b', 'night', 'c'].map((id) => ({ id, code: id.toUpperCase(), name: `Turma ${id}` }))
    );
    const view = await render('/');
    const section = await view.findByRole('region', { name: 'Turmas recentes' });
    const hrefs = () =>
        dom.testing
            .within(section)
            .getAllByRole('link')
            .map((link) => link.getAttribute('href'));
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(dom.testing.within(section).getByText('B'));
    });
    await dom.testing.waitFor(() =>
        expect(
            dom.testing
                .within(section)
                .getAllByRole('link')
                .find((link) => link.getAttribute('href') === '/turmas/b')
                ?.getAttribute('aria-current')
        ).toBe('page')
    );
    expect(hrefs()).toEqual(['/turmas/a', '/turmas/b', '/turmas/night', '/turmas/c']);
});

test('sem turmas salvas a sidebar não consulta a lista de turmas', async () => {
    page = sidebarPage('/');
    page.client.removeQueries({ queryKey: allClassroomsQueryOptions.queryKey });
    await page.router.load();
    dom.testing.render(page.element);
    expect(page.client.isFetching({ queryKey: allClassroomsQueryOptions.queryKey })).toBe(0);
});
