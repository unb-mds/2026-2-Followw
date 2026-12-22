import { previewPersona } from '@followw/core/lib/wrapped.ts';
import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { PersonaDeck } from '#/components/wrapped/PersonaDeck';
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

test('mudar de story não renderiza os slides distantes', async () => {
    let renders = 0;
    const third: Story = {
        ...stories[2],
        get className() {
            renders++;
            return stories[2].className;
        }
    };
    await renderPlayer([stories[0], stories[1], third]);
    const initial = renders;
    expect(initial).toBeGreaterThan(0);
    await press('ArrowDown');
    expect(renders).toBe(initial);
    await press('ArrowDown');
    expect(renders).toBeGreaterThan(initial);
});

test('o feed é limitado à altura visível no celular', async () => {
    const page = await renderPlayer();
    const feed = page.getByRole('feed');

    expect(feed.parentElement?.parentElement?.classList.contains('max-sm:max-h-dvh')).toBe(true);
    expect(feed.classList.contains('h-full')).toBe(true);
    expect(page.getAllByRole('article').every((card) => card.classList.contains('h-full'))).toBe(
        true
    );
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

test('stories com scrollHint mostram Deslize para cima quando há próximo story', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([
        first,
        { ...second, scrollHint: true, shareDisabled: true },
        { ...third, scrollHint: true }
    ]);

    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');
    expect(page.getByText('Deslize para cima')).toBeTruthy();
    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();

    await press('ArrowDown');
    expect(current(page)).toBe('Terceira');
    expect(page.queryByText('Deslize para cima')).toBeNull();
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

test('o compartilhar aparece como pílula compacta na parte de baixo', async () => {
    const [first, second, third] = stories;
    const page = await renderPlayer([{ ...first, shareAfter: 0 }, second, third]);
    const button = await page.findByRole('button', { name: 'Compartilhar' });

    expect(button.className).toContain('px-4');
    expect(button.className).toContain('py-2');
    expect(button.className).toContain('text-sm');
    expect(button.querySelector('span')?.className).toContain('leading-none');
    expect(button.querySelector('span')?.className).toContain('translate-y-px');
    // no primeiro story fica acima do "Deslize para cima"
    expect(button.closest('.bottom-24')).not.toBeNull();
    expect(button.querySelector('.sr-only')).toBeNull();
});

test('o compartilhar some ao abrir uma personalidade bloqueada', async () => {
    const foguete = previewPersona('foguete');
    const page = await renderPlayer([
        {
            ...stories[0],
            shareAfter: 0,
            render: ({ setShareAllowed }) => (
                <PersonaDeck
                    unlocked={[foguete]}
                    selected={foguete.key}
                    year={2026}
                    onShareAllowedChange={setShareAllowed}
                />
            )
        }
    ]);

    expect(page.getByRole('button', { name: 'Compartilhar' })).toBeDefined();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próxima personalidade' }));
    expect(page.getByText('Não desbloqueado')).toBeDefined();
    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
});

test('a flag desliga o compartilhar mesmo com tempo de animação', async () => {
    const [first, ...rest] = stories;
    const page = await renderPlayer([{ ...first, shareAfter: 0, shareDisabled: true }, ...rest]);

    expect(page.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
});

test('desmonta o story anterior após a rolagem assentar e ignora atalhos com modificadores', async () => {
    const page = await renderPlayer();
    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');

    const firstArticle = page.getAllByRole('article')[0];
    expect(firstArticle.hasAttribute('inert')).toBe(true);

    dom.testing.fireEvent(page.getByRole('feed'), new window.Event('scrollend'));
    await dom.testing.waitFor(() => expect(page.queryByText('Recomeçar Primeira')).toBeNull());

    dom.testing.act(() => {
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true }));
    });
    expect(current(page)).toBe('Segunda');
});

test('ao encerrar a rolagem preserva o conteúdo ativo e ao voltar anima de novo', async () => {
    let renders = 0;
    const second: Story = {
        ...stories[1],
        render: (controls) => {
            renders++;
            return stories[1].render(controls);
        }
    };
    const page = await renderPlayer([stories[0], second, stories[2]]);
    await press('ArrowDown');
    const initial = renders;
    expect(initial).toBeGreaterThan(0);

    dom.testing.fireEvent(page.getByRole('feed'), new window.Event('scrollend'));
    await dom.testing.waitFor(() => expect(page.queryByText('Recomeçar Primeira')).toBeNull());
    expect(renders).toBe(initial);

    await press('ArrowUp');
    const beforeReturn = renders;
    await press('ArrowDown');
    expect(renders).toBeGreaterThan(beforeReturn);
});

test('não intercepta setas horizontais no story de personalidades', async () => {
    const personaStory: Story = { ...stories[1], id: 'persona' };
    const page = await renderPlayer([stories[0], personaStory, stories[2]]);
    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');

    await press('ArrowRight');
    await press('ArrowLeft');
    expect(current(page)).toBe('Segunda');
});

test('setas verticais em controle rolável só navegam de story quando chegam na ponta', async () => {
    const scrollableStory: Story = {
        ...stories[1],
        id: 'badges',
        render: () => (
            <ul data-wrapped-control="">
                <li>
                    <button type="button">Carta</button>
                </li>
            </ul>
        )
    };
    const page = await renderPlayer([stories[0], scrollableStory, stories[2]]);
    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');

    const list = page.getByRole('list');
    const card = page.getByRole('button', { name: 'Carta' });
    let scrollTop = 0;
    Object.defineProperties(list, {
        clientHeight: { configurable: true, get: () => 200 },
        scrollHeight: { configurable: true, get: () => 400 },
        scrollTop: {
            configurable: true,
            get: () => scrollTop,
            set: (value: number) => {
                scrollTop = value;
            }
        }
    });

    const pressOnCard = async (key: string) => {
        dom.testing.act(() => {
            card.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
        });
        await dom.testing.waitFor(() => {});
    };

    // no topo, seta para baixo fica na lista e seta para cima volta de story
    await pressOnCard('ArrowDown');
    expect(current(page)).toBe('Segunda');

    await pressOnCard('ArrowUp');
    expect(current(page)).toBe('Primeira');

    // no fim da lista, seta para baixo avança de story
    await press('ArrowDown');
    expect(current(page)).toBe('Segunda');
    const reopenedList = page.getByRole('list');
    const reopenedCard = page.getByRole('button', { name: 'Carta' });
    scrollTop = 200;
    Object.defineProperties(reopenedList, {
        clientHeight: { configurable: true, get: () => 200 },
        scrollHeight: { configurable: true, get: () => 400 },
        scrollTop: {
            configurable: true,
            get: () => scrollTop,
            set: (value: number) => {
                scrollTop = value;
            }
        }
    });

    dom.testing.act(() => {
        reopenedCard.dispatchEvent(
            new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
        );
    });
    await dom.testing.waitFor(() => {});
    expect(current(page)).toBe('Segunda');

    dom.testing.act(() => {
        reopenedCard.dispatchEvent(
            new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
        );
    });
    await dom.testing.waitFor(() => {});
    expect(current(page)).toBe('Terceira');
});
