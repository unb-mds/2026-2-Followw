import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { WrappedPlayer } from '#/components/wrapped/WrappedPlayer';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const stories: Story[] = ['Primeira', 'Segunda', 'Terceira'].map((label) => ({
    id: label,
    label,
    file: label,
    className: '',
    render: ({ restart }) => (
        <button type="button" onClick={restart}>
            Recomeçar {label}
        </button>
    )
}));

async function renderPlayer(list = stories) {
    const router = createRouter({
        routeTree: createRootRoute({ component: () => <WrappedPlayer stories={list} /> }),
        history: createMemoryHistory({ initialEntries: ['/wrapped'] })
    });
    await router.load();
    return dom.testing.render(<RouterProvider router={router} />);
}

type Page = Awaited<ReturnType<typeof renderPlayer>>;

const current = (page: Page) =>
    page.container.querySelector('article[aria-current="true"]')?.getAttribute('aria-label');

async function press(key: string) {
    dom.testing.act(() => {
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key }));
    });
    await dom.testing.waitFor(() => {});
}

test('todos os stories ficam no feed, mas só o da tela é montado', async () => {
    const page = await renderPlayer();

    expect(page.getAllByRole('article')).toHaveLength(3);
    expect(page.getByText('Recomeçar Primeira')).toBeTruthy();
    expect(page.queryByText('Recomeçar Terceira')).toBeNull();
});

test('setas do teclado descem e sobem pelo feed', async () => {
    const page = await renderPlayer();
    expect(current(page)).toBe('Primeira');

    await press('ArrowDown');
    await press('ArrowDown');
    expect(current(page)).toBe('Terceira');

    await press('ArrowDown');
    expect(current(page)).toBe('Terceira');

    await press('ArrowUp');
    expect(current(page)).toBe('Segunda');
});

test('recomeçar volta para o primeiro story', async () => {
    const page = await renderPlayer();
    await press('ArrowDown');
    dom.testing.fireEvent.click(page.getByText('Recomeçar Segunda'));

    await dom.testing.waitFor(() => expect(current(page)).toBe('Primeira'));
});

test('o primeiro story convida a rolar', async () => {
    const page = await renderPlayer();

    expect(page.getByText('Deslize para cima')).toBeTruthy();
});

test('fechar leva de volta ao início', async () => {
    const page = await renderPlayer();

    expect(page.getByRole('link', { name: 'Fechar' }).getAttribute('href')).toBe('/');
});

test('só os stories com tempo de animação oferecem compartilhar', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([first, { ...second, shareAfter: 0 }, third]);
    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();

    await press('ArrowDown');
    expect(await page.findByRole('button', { name: 'Compartilhar' })).toBeTruthy();
});

test('a flag desliga o compartilhar mesmo com tempo de animação', async () => {
    const [first, ...rest] = stories;
    const page = await renderPlayer([{ ...first, shareAfter: 0, shareDisabled: true }, ...rest]);

    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
});
