import type { Wrapped, WrappedBadge } from '@followw/core/lib/wrapped.ts';
import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';
import type { Middleware } from 'openapi-fetch';

import { previewPersona } from '@followw/core/lib/wrapped.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { type WrappedSummary, wrappedQueryOptions } from '@followw/core/queries/wrapped.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';

import { buildStories } from '#/components/wrapped/stories';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();

let BadgePicker: typeof import('#/components/wrapped/BadgePicker').BadgePicker;
let restoreLayoutEffect: (() => Promise<void>) | undefined;

beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ BadgePicker } = await import('#/components/wrapped/BadgePicker'));
});

afterAll(async () => {
    await restoreLayoutEffect?.();
});

const badge = (key: string, name: string): WrappedBadge => ({
    key,
    name,
    description: `Descrição de ${name}`,
    imageUrl: `https://cdn.followw.app/badges/${key}.svg`,
    iconUrl: `https://cdn.followw.app/badges/${key}-icon.svg`
});
const FOGUETE = badge('foguete', 'Foguete');
const SABADO = badge('sabado', 'Lenda do Sábado');
const OWNED: OwnedBadge = { ...FOGUETE, claimedAt: '2026-12-17T12:00:00Z' };

const WRAPPED: Wrapped = {
    year: 2026,
    campusYear: null,
    firstName: 'Maria',
    photo: null,
    course: null,
    period: null,
    subjects: { count: 1, hours: 60, semesters: ['2026.2'] },
    attendance: null,
    leastLoved: [],
    mostLoved: null,
    professors: [],
    classmates: null,
    grades: null,
    integralization: null,
    courseProgress: null,
    persona: previewPersona('foguete'),
    unlockedPersonas: [previewPersona('foguete'), previewPersona('sabado')],
    badges: [FOGUETE, SABADO],
    badgeClaimed: false
};

const ids = (wrapped: Wrapped, claimedBadge?: OwnedBadge) =>
    buildStories(wrapped, { claimedBadge }).map((story) => story.id);

test('a grade de emblemas vem logo depois das personalidades', () => {
    const order = ids(WRAPPED);

    expect(order.slice(order.indexOf('persona'), order.indexOf('persona') + 3)).toEqual([
        'persona',
        'badges',
        'summary'
    ]);
});

test('sem emblema disponível ou já resgatado, a grade não aparece', () => {
    expect(ids({ ...WRAPPED, badges: [] })).not.toContain('badges');
    expect(ids({ ...WRAPPED, badgeClaimed: true })).not.toContain('badges');
});

test('o emblema resgatado continua no Wrapped mesmo sem opções de resgate', () => {
    const reopened = { ...WRAPPED, badgeClaimed: true, claimedBadge: OWNED, badges: [] };

    expect(ids(reopened)).toContain('badges');
    expect(ids({ ...reopened, claimedBadge: undefined }, OWNED)).toContain('badges');
});

let requests: Request[];
let middleware: Middleware;
let client: QueryClient;

beforeEach(() => {
    requests = [];
    middleware = {
        onRequest: async ({ request }) => {
            requests.push(request.clone());
            return Response.json(OWNED, { status: 201 });
        }
    };
    apiClient.use(middleware);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
    client.clear();
    apiClient.eject(middleware);
});

function renderPicker(
    onClaimed: (badge: OwnedBadge) => void = () => {},
    onSelect?: (key: string) => void
) {
    return dom.testing.render(
        <QueryClientProvider client={client}>
            <BadgePicker
                badges={WRAPPED.badges}
                year={2026}
                onSelect={onSelect}
                onClaimed={onClaimed}
            />
        </QueryClientProvider>
    );
}

test('mostra as cartas de personalidade na ordem recebida sem depender das imagens do catálogo', () => {
    const multitarefas = badge('multitarefas', 'Multitarefas');
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <BadgePicker
                badges={[FOGUETE, multitarefas, SABADO]}
                year={2026}
                onClaimed={() => {}}
            />
        </QueryClientProvider>
    );

    const list = page.getByRole('list', { name: 'Emblemas desbloqueados' });
    const cards = dom.testing.within(list).getAllByRole('button');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(
        [FOGUETE, multitarefas, SABADO].map(({ name }) => name)
    );
    expect(cards[0].textContent).toContain('Foguete da Integralização');
    expect(cards[0].querySelector('.persona-foil[data-material="ruby"]')).not.toBeNull();
    expect(
        cards[1].querySelector('.persona-foil[data-material="abyss"].text-black')
    ).not.toBeNull();
    expect(Array.from(list.querySelectorAll('img')).map((image) => image.src)).toEqual([
        expect.stringMatching(/wrapped-ruby-flame\.webp$/),
        ...cards.map(() => expect.stringMatching(/^data:image\/svg\+xml/))
    ]);
});

test('o resgate só acontece depois de escolher e confirmar', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const claimed: OwnedBadge[] = [];
    const page = renderPicker((owned) => claimed.push(owned));
    const redeem = page.getByRole('button', { name: 'Resgatar emblema' });

    expect(redeem.hasAttribute('disabled')).toBe(true);
    fireEvent.click(page.getByRole('button', { name: /Foguete/ }));
    expect(page.getByRole('button', { name: /Foguete/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(redeem);
    const dialog = await waitFor(() => page.getByRole('alertdialog'));
    expect(dialog.textContent).toContain('Resgatar Foguete?');
    expect(dialog.querySelector('.persona-foil[data-material="ruby"]')).not.toBeNull();
    expect(dialog.textContent).toContain(
        'Após resgatar, é exibido no perfil e não pode ser alterado por outro emblema deste Wrapped.'
    );
    expect(requests).toHaveLength(0);

    fireEvent.click(page.getByRole('button', { name: 'Resgatar' }));

    await waitFor(() => expect(claimed).toEqual([OWNED]));
    expect(new URL(requests[0].url).pathname).toBe('/api/me/wrapped/badge');
    expect(await requests[0].json()).toEqual({ badge: 'foguete' });
});

test('cancelar a confirmação não resgata nada', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const page = renderPicker();
    fireEvent.click(page.getByRole('button', { name: /Lenda do Sábado/ }));
    fireEvent.click(page.getByRole('button', { name: 'Resgatar emblema' }));
    await waitFor(() => page.getByRole('alertdialog'));

    fireEvent.click(page.getByRole('button', { name: 'Cancelar' }));

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toHaveLength(0);
    expect(page.getByRole('button', { name: 'Resgatar emblema' }).hasAttribute('disabled')).toBe(
        false
    );
});

test('o resgate marca a retrospectiva em cache como já resgatada', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const { queryKey } = wrappedQueryOptions();
    const summary: WrappedSummary = {
        year: 2026,
        campus_year: null,
        subjects: { count: 1, hours: 60, semesters: ['2026.2'] },
        attendance: null,
        least_loved: [],
        most_loved: null,
        professors: [],
        classmates: null,
        grades: null,
        course_progress: null,
        persona: 'foguete',
        unlocked_personas: ['foguete', 'sabado'],
        badges: [FOGUETE, SABADO],
        partial_members: false,
        badge_claimed: false
    };
    client.setQueryData(queryKey, summary);
    const page = renderPicker();
    fireEvent.click(page.getByRole('button', { name: /Foguete/ }));
    fireEvent.click(page.getByRole('button', { name: 'Resgatar emblema' }));
    await waitFor(() => page.getByRole('alertdialog'));

    fireEvent.click(page.getByRole('button', { name: 'Resgatar' }));

    await waitFor(() =>
        expect(client.getQueryData<WrappedSummary>(queryKey)).toMatchObject({
            badge_claimed: true,
            claimed_badge: OWNED
        })
    );
});

test('depois do resgate, o story mostra o emblema e avisa que ele está no perfil', () => {
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <BadgePicker badges={WRAPPED.badges} year={2026} claimed={OWNED} onClaimed={() => {}} />
        </QueryClientProvider>
    );

    expect(page.getByText('Resgate confirmado')).toBeDefined();
    expect(page.getByText('Foguete')).toBeDefined();
    expect(page.getByText('Emblema resgatado! Ele já está no seu perfil.')).toBeDefined();
    expect(page.queryByRole('button', { name: 'Resgatar emblema' })).toBeNull();
});

test('o card resgatado inclina ao clicar e o arrasto não conta como clique', () => {
    const { render, fireEvent } = dom.testing;
    const page = render(
        <QueryClientProvider client={client}>
            <BadgePicker badges={[]} year={2026} claimed={OWNED} onClaimed={() => {}} />
        </QueryClientProvider>
    );
    const card = page.getByRole('button', { name: 'Inclinar Foguete' });
    card.setPointerCapture = () => {};

    expect(card.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(card, { detail: 1 });
    expect(card.getAttribute('aria-pressed')).toBe('true');

    fireEvent.pointerDown(card, { pointerId: 1, isPrimary: true, button: 0, clientX: 30 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 75, clientY: 10 });
    fireEvent.pointerUp(card, { pointerId: 1 });
    fireEvent.click(card, { detail: 1 });
    expect(card.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(card, { detail: 0 });
    expect(card.getAttribute('aria-pressed')).toBe('false');
});

test('mostra carregamento no diálogo de confirmação e impede duplo clique durante o resgate', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const gate = Promise.withResolvers<void>();
    apiClient.eject(middleware);
    middleware = {
        onRequest: async ({ request }) => {
            requests.push(request.clone());
            await gate.promise;
            return Response.json(OWNED, { status: 201 });
        }
    };
    apiClient.use(middleware);

    const claimed: OwnedBadge[] = [];
    const page = renderPicker((owned) => claimed.push(owned));
    fireEvent.click(page.getByRole('button', { name: /Foguete/ }));
    fireEvent.click(page.getByRole('button', { name: 'Resgatar emblema' }));
    await waitFor(() => page.getByRole('alertdialog'));

    const confirm = page.getByRole('button', { name: 'Resgatar' });
    fireEvent.click(confirm);
    await waitFor(() =>
        expect(page.getByRole('button', { name: /Resgatando/ }).hasAttribute('disabled')).toBe(true)
    );
    expect(page.getByRole('button', { name: 'Cancelar' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(page.getByRole('button', { name: /Resgatando/ }));
    expect(requests).toHaveLength(1);

    gate.resolve();
    await waitFor(() => expect(claimed).toEqual([OWNED]));
});

test('com uma carta só, o título pede o resgate e o botão resgata sem confirmação', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const claimed: OwnedBadge[] = [];
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <BadgePicker
                badges={[FOGUETE]}
                year={2026}
                onClaimed={(owned) => claimed.push(owned)}
            />
        </QueryClientProvider>
    );

    expect(page.getByRole('heading').textContent).toBe('Resgate seu emblema de 2026');
    fireEvent.click(page.getByRole('button', { name: 'Resgatar emblema' }));

    await waitFor(() => expect(claimed).toEqual([OWNED]));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(await requests[0].json()).toEqual({ badge: 'foguete' });
});

test.each([
    [
        new ApiError(409, 'O SIGAA está processando as matrículas no momento.'),
        'O SIGAA está processando as matrículas no momento.'
    ],
    [
        new ApiError(409, 'O emblema deste Wrapped já foi resgatado.'),
        'O emblema deste Wrapped já foi resgatado.'
    ],
    [new ApiError(502, 'SIGAA indisponível'), 'Não deu para resgatar agora. Tente de novo.']
])('no conflito do resgate exibe a mensagem devolvida pela API (%s)', async (erro, esperado) => {
    const { fireEvent, waitFor } = dom.testing;
    apiClient.eject(middleware);
    middleware = {
        onRequest: () => {
            throw erro;
        }
    };
    apiClient.use(middleware);

    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <BadgePicker badges={[FOGUETE]} year={2026} onClaimed={() => {}} />
        </QueryClientProvider>
    );

    fireEvent.click(page.getByRole('button', { name: 'Resgatar emblema' }));

    await waitFor(() => expect(page.getByRole('alert').textContent).toBe(esperado));
});

test('o resumo mantém o emblema escolhido ao navegar por outras personalidades', () => {
    const { fireEvent } = dom.testing;
    let selected: Wrapped['persona']['key'] | undefined;
    const render = () =>
        buildStories(WRAPPED, {
            selected,
            onSelect: (key) => {
                selected = key;
            }
        });

    const badgeStory = render().find((story) => story.id === 'badges')!;
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            {badgeStory.render({ restart: () => {} })}
        </QueryClientProvider>
    );

    fireEvent.click(page.getByRole('button', { name: /Lenda do Sábado/ }));

    expect(selected).toBe('sabado');
    expect(requests).toHaveLength(0);

    const personaStory = render().find((story) => story.id === 'persona')!;
    const deck = dom.testing.render(personaStory.render({ restart: () => {} }));
    fireEvent.click(deck.getByRole('button', { name: 'Personalidade anterior' }));
    expect(dom.testing.within(deck.container).getByText(WRAPPED.persona.title)).toBeDefined();
    expect(selected).toBe('sabado');

    const summaryStory = render().find((story) => story.id === 'summary')!;
    const summary = dom.testing.render(
        <QueryClientProvider client={client}>
            {summaryStory.render({ restart: () => {} })}
        </QueryClientProvider>
    );
    expect(dom.testing.within(summary.container).getByText('Lenda do Sábado')).toBeDefined();
});

test('a grade de emblemas não bloqueia o encadeamento de rolagem do story', () => {
    const page = renderPicker();
    const list = page.getByRole('list', { name: 'Emblemas desbloqueados' });

    expect(list.className).toContain('overflow-y-auto');
    expect(list.className).not.toContain('overscroll-contain');
    expect(list.className).toContain('content-center-safe');
});
