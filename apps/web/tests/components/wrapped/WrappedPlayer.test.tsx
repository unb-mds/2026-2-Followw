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

const current = (page: Awaited<ReturnType<typeof renderPlayer>>) =>
    page.container.querySelector('[aria-roledescription="história"]')?.getAttribute('aria-label');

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
    expect(await page.findByText('Recomeçar Terceira')).toBeTruthy();

    await press('ArrowRight');
    expect(page.queryByText('Recomeçar Terceira')).toBeTruthy();

    await press('ArrowLeft');
    expect(await page.findByText('Recomeçar Segunda')).toBeTruthy();
});

test('recomeçar volta para a primeira história', async () => {
    const page = await renderPlayer();
    await press('ArrowRight');
    const button = await page.findByText('Recomeçar Segunda');
    dom.testing.fireEvent.click(button);

    expect(await page.findByText('Recomeçar Primeira')).toBeTruthy();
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
