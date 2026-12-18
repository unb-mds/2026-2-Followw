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

async function renderPlayer(list = stories, startDelay?: number) {
    const router = createRouter({
        routeTree: createRootRoute({
            component: () => <WrappedPlayer stories={list} startDelay={startDelay} />
        }),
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

test('o primeiro story só anima depois do slide de entrada', async () => {
    const page = await renderPlayer(stories, 50);

    expect(page.getAllByRole('article')).toHaveLength(3);
    expect(page.queryByText('Recomeçar Primeira')).toBeNull();
    expect(await page.findByText('Recomeçar Primeira')).toBeTruthy();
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

const storyWithIntro: Story = {
    ...stories[1],
    introMs: 4200,
    render: ({ introFinished }) => <p>{introFinished ? 'Parceiros' : 'Introdução'}</p>
};

test('o primeiro avanço pula a introdução e o segundo muda de história', async () => {
    const page = await renderPlayer([stories[0], storyWithIntro, stories[2]]);
    await press('ArrowDown');
    expect(page.getByText('Introdução')).toBeDefined();

    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');
    expect(page.getByText('Parceiros')).toBeDefined();

    await press('ArrowDown');
    expect(current(page)).toBe('Terceira');
});

const wheelDown = () => new window.WheelEvent('wheel', { deltaY: 180, cancelable: true });

test('a rolagem da roda pula a introdução sem avançar com o mesmo gesto', async () => {
    const page = await renderPlayer([stories[0], storyWithIntro, stories[2]]);
    await press('ArrowDown');
    const feed = page.getByRole('feed');
    const first = wheelDown();
    const continued = wheelDown();

    dom.testing.fireEvent(feed, first);
    dom.testing.fireEvent(feed, continued);

    expect(first.defaultPrevented).toBe(true);
    expect(continued.defaultPrevented).toBe(true);
    expect(current(page)).toBe('Segunda');
    expect(page.getByText('Parceiros')).toBeDefined();
});

test('a lista aparece automaticamente ao terminar a introdução', async () => {
    const page = await renderPlayer([{ ...storyWithIntro, introMs: 10 }, stories[2]]);

    expect(await page.findByText('Parceiros')).toBeDefined();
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

test('voltar leva ao início', async () => {
    const page = await renderPlayer();

    expect(page.getByRole('link', { name: 'Voltar' }).getAttribute('href')).toBe('/');
});

test('só os stories com tempo de animação oferecem compartilhar', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([first, { ...second, shareAfter: 0 }, third]);
    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();

    await press('ArrowDown');
    expect(await page.findByRole('button', { name: 'Compartilhar' })).toBeTruthy();
});

test('o compartilhar aparece como ícone pequeno no canto superior direito, sem fundo', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([{ ...first, shareAfter: 0 }, second, third]);
    const button = await page.findByRole('button', { name: 'Compartilhar' });

    expect(button.className).toContain('size-10');
    expect(button.className).toContain('bg-transparent');
    expect(button.className).toContain('top-2');
    expect(button.className).toContain('right-2');
    expect(button.querySelector('.sr-only')?.textContent).toBe('Compartilhar');
});

test('a flag desliga o compartilhar mesmo com tempo de animação', async () => {
    const [first, ...rest] = stories;
    const page = await renderPlayer([{ ...first, shareAfter: 0, shareDisabled: true }, ...rest]);

    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
});
