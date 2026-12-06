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

// sem duração: com as animações instantâneas dos testes, o tempo não avança sozinho
const stories: Story[] = ['Primeira', 'Segunda', 'Terceira'].map((label) => ({
    id: label,
    label,
    file: label,
    duration: null,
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
    page.container.querySelector('[aria-roledescription="história"]')?.getAttribute('aria-label');

/** A história na tela depois que a anterior termina de sair. */
async function shown(page: Page) {
    await dom.testing.waitFor(
        () =>
            expect(
                page.container.querySelectorAll('[aria-roledescription="história"]')
            ).toHaveLength(1),
        { timeout: 3000 }
    );
    return current(page);
}

// espera a troca terminar: o happy-dom rejeita animações nativas canceladas no meio
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

async function press(key: string) {
    dom.testing.act(() => {
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key }));
    });
    await settle();
}

test('setas do teclado avançam e voltam entre as histórias', async () => {
    const page = await renderPlayer();
    expect(current(page)).toBe('1 de 3: Primeira');

    await press('ArrowRight');
    await press('ArrowRight');
    expect(await shown(page)).toBe('3 de 3: Terceira');

    await press('ArrowRight');
    expect(await shown(page)).toBe('3 de 3: Terceira');

    await press('ArrowLeft');
    expect(await shown(page)).toBe('2 de 3: Segunda');
});

test('recomeçar volta para a primeira história', async () => {
    const page = await renderPlayer();
    await press('ArrowRight');
    expect(await shown(page)).toBe('2 de 3: Segunda');
    dom.testing.fireEvent.click(page.getByText('Recomeçar Segunda'));

    expect(await shown(page)).toBe('1 de 3: Primeira');
});

test('espaço pausa e retoma as histórias', async () => {
    const page = await renderPlayer();
    expect(page.getByRole('button', { name: 'Pausar' })).toBeTruthy();

    await press(' ');
    expect(page.getByRole('button', { name: 'Continuar' })).toBeTruthy();

    await press(' ');
    expect(page.getByRole('button', { name: 'Pausar' })).toBeTruthy();
});

test('fechar leva de volta ao início', async () => {
    const page = await renderPlayer();

    expect(page.getByRole('link', { name: 'Fechar' }).getAttribute('href')).toBe('/');
});

test('só os stories com tempo de animação oferecem compartilhar', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([first, { ...second, shareAfter: 0 }, third]);
    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();

    await press('ArrowRight');
    expect(await page.findByRole('button', { name: 'Compartilhar' })).toBeTruthy();
});
