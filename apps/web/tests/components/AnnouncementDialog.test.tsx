import type { Middleware } from 'openapi-fetch';

import { announcementsQueryOptions } from '@followw/core/queries/announcements.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRouter
} from '@tanstack/react-router';
import { afterEach, expect, test } from 'bun:test';

import { meQueryOptions } from '#/queries/me';

import { useDom } from '../helpers/dom';

const dom = useDom();

let middleware: Middleware | undefined;

afterEach(() => {
    if (middleware) apiClient.eject(middleware);
    middleware = undefined;
});

test('não inicia a consulta de avisos sem uma conta conectada', async () => {
    const { Route } = await import('#/routes/_app');
    const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    client.setQueryData(meQueryOptions.queryKey, null);
    const router = createRouter({
        routeTree: createRootRoute({ component: Route.options.component }),
        history: createMemoryHistory({ initialEntries: ['/'] })
    });
    await router.load();
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    );
    expect(await page.findByRole('main')).toBeTruthy();
    expect(client.getQueryState(announcementsQueryOptions.queryKey)).toBeUndefined();
    client.clear();
});

type Media = { type: 'image' | 'video'; url: string; alt: string };

const CLOSE = { label: 'Entendi', url: null as string | null };
const FIRST = {
    id: '1',
    title: 'Primeiro',
    message: 'Mensagem',
    media: null as Media | null,
    buttons: [CLOSE]
};

async function renderAnnouncements(first = FIRST, status = 204) {
    const { AnnouncementDialog } = await import('#/components/AnnouncementDialog');
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(announcementsQueryOptions.queryKey, [
        first,
        { id: '2', title: 'Segundo', message: 'Outra mensagem', media: null, buttons: [CLOSE] }
    ]);
    const reads: string[] = [];
    middleware = {
        onRequest: ({ request }) => {
            reads.push(`${request.method} ${new URL(request.url).pathname}`);
            return new Response(null, { status });
        }
    };
    apiClient.use(middleware);
    const { render, fireEvent, act } = dom.testing;
    const router = createRouter({
        routeTree: createRootRoute({ component: AnnouncementDialog }),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        defaultNotFoundComponent: () => null
    });
    await router.load();
    const app = (
        <QueryClientProvider client={client}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    );
    const page = render(app);
    const dismiss = () => act(async () => fireEvent.click(page.getByText('Entendi')));
    return { page, dismiss, app, client, reads, router };
}

test('mostra um aviso por vez e marca cada um como lido', async () => {
    const { page, dismiss, app, client, reads } = await renderAnnouncements();
    expect(await page.findByText('Primeiro')).toBeTruthy();
    await dismiss();
    expect(await page.findByText('Segundo')).toBeTruthy();
    await dismiss();
    await dom.testing.waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
    await dom.testing.waitFor(() =>
        expect(reads.toSorted()).toEqual([
            'POST /api/announcements/1/read',
            'POST /api/announcements/2/read'
        ])
    );
    page.unmount();
    expect(dom.testing.render(app).queryByRole('dialog')).toBeNull();
    client.clear();
});

test.each(['Fechar', 'Escape'])('dispensa o aviso por %s', async (method) => {
    const { page, client, reads } = await renderAnnouncements();
    const { fireEvent, act, waitFor } = dom.testing;
    const close = await page.findByRole('button', { name: 'Fechar' });
    await act(async () => {
        if (method === 'Escape') fireEvent.keyDown(close, { key: 'Escape' });
        else fireEvent.click(close);
    });
    expect(await page.findByText('Segundo')).toBeTruthy();
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});

test('fecha o aviso mesmo se a leitura não for registrada', async () => {
    const { page, dismiss, client } = await renderAnnouncements(FIRST, 503);
    await dismiss();
    expect(await page.findByText('Segundo')).toBeTruthy();
    expect(page.queryByText('Primeiro')).toBeNull();
    client.clear();
});

test('exibe o aviso nos limites de tamanho e permite avançar', async () => {
    const first = { ...FIRST, title: 'A'.repeat(120), message: 'B'.repeat(2000) };
    const { page, dismiss, client } = await renderAnnouncements(first);
    const dialog = await page.findByRole('dialog', { name: first.title });
    expect(dialog.textContent).toContain(first.message);
    await dismiss();
    expect(await page.findByText('Segundo')).toBeTruthy();
    client.clear();
});

test('mostra a imagem do aviso com a descrição', async () => {
    const media = { type: 'image' as const, url: 'https://cdn.test/a.webp', alt: 'Capa' };
    const { page, client } = await renderAnnouncements({ ...FIRST, media });
    expect((await page.findByRole('img', { name: 'Capa' })).getAttribute('src')).toBe(media.url);
    client.clear();
});

test('toca o vídeo do aviso sozinho e sem som', async () => {
    const media = { type: 'video' as const, url: '/avisos/a.mp4', alt: 'Demonstração' };
    const { page, client } = await renderAnnouncements({ ...FIRST, media });
    const video = await page.findByLabelText('Demonstração');
    expect(video.getAttribute('src')).toBe(media.url);
    expect(video).toMatchObject({ autoplay: true, muted: true });
    client.clear();
});

test('link externo abre em nova aba com o ícone e marca o aviso como lido', async () => {
    const url = 'https://www.instagram.com/followwunb/';
    const buttons = [
        { label: 'Agora não', url: null },
        { label: 'Seguir', url }
    ];
    const { page, client, reads } = await renderAnnouncements({ ...FIRST, buttons });
    const { act, fireEvent, waitFor } = dom.testing;
    const link = await page.findByRole('link', { name: 'Seguir (abre em nova aba)' });
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.querySelector('svg')).toBeTruthy();
    expect(page.getByRole('button', { name: 'Agora não' }).querySelector('svg')).toBeNull();
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => fireEvent.click(link));
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});

test('link interno navega no app, sem ícone, e marca o aviso como lido', async () => {
    const buttons = [{ label: 'Ver cardápio', url: '/ru?meal=lunch' }];
    const { page, client, reads, router } = await renderAnnouncements({ ...FIRST, buttons });
    const { act, fireEvent, waitFor } = dom.testing;
    const link = await page.findByRole('link', { name: 'Ver cardápio' });
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.querySelector('svg')).toBeNull();
    await act(async () => fireEvent.click(link));
    expect(router.history.location.href).toBe('/ru?meal=lunch');
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});

test('mostra a mensagem em markdown e ignora HTML', async () => {
    const message =
        'Veja **as novidades**:\n\n- Um\n- Dois\n\n[Site](https://unb.br)\n\n<b>cru</b><script>x</script>';
    const { page, client } = await renderAnnouncements({ ...FIRST, message });
    const dialog = await page.findByRole('dialog', { name: 'Primeiro' });
    expect(dialog.querySelector('strong')?.textContent).toBe('as novidades');
    expect(page.getAllByRole('listitem')).toHaveLength(2);
    expect(page.getByRole('link', { name: 'Site' }).getAttribute('target')).toBe('_blank');
    expect(dialog.querySelector('b, script')).toBeNull();
    client.clear();
});

test('link interno na mensagem navega no app e marca o aviso como lido', async () => {
    const message = 'Abra o [cardápio](/ru?meal=lunch).';
    const { page, client, reads, router } = await renderAnnouncements({ ...FIRST, message });
    const { act, fireEvent, waitFor } = dom.testing;
    const link = await page.findByRole('link', { name: 'cardápio' });
    await act(async () => fireEvent.click(link));
    expect(router.history.location.href).toBe('/ru?meal=lunch');
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});

test('botão com URL malformada cai para fechar o aviso sem quebrar a tela', async () => {
    const buttons = [{ label: 'Abrir', url: 'https://[' }];
    const { page, client, reads } = await renderAnnouncements({ ...FIRST, buttons });
    const { act, fireEvent, waitFor } = dom.testing;
    const button = await page.findByRole('button', { name: 'Abrir' });
    await act(async () => fireEvent.click(button));
    expect(await page.findByText('Segundo')).toBeTruthy();
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});

test('clique com Alt em link interno não intercepta a navegação do navegador', async () => {
    const buttons = [{ label: 'Ver cardápio', url: '/ru?meal=lunch' }];
    const { page, client, reads, router } = await renderAnnouncements({ ...FIRST, buttons });
    const { act, fireEvent, waitFor } = dom.testing;
    const link = await page.findByRole('link', { name: 'Ver cardápio' });
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => fireEvent.click(link, { altKey: true }));
    expect(router.history.location.href).toBe('/');
    await waitFor(() => expect(reads).toEqual(['POST /api/announcements/1/read']));
    client.clear();
});
