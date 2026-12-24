import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { announcementsQueryOptions } from '@followw/core/queries/announcements.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRouter
} from '@tanstack/react-router';
import { beforeEach, expect, test } from 'bun:test';

import { localStorageRepository } from '#/lib/local-storage';
import { meQueryOptions } from '#/queries/me';

import { useDom } from '../helpers/dom';

const dom = useDom();

beforeEach(() => localStorage.clear());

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

async function renderAnnouncements(first = { id: '1', title: 'Primeiro', message: 'Mensagem' }) {
    const { AnnouncementDialog } = await import('#/components/AnnouncementDialog');
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(announcementsQueryOptions.queryKey, [
        first,
        { id: '2', title: 'Segundo', message: 'Outra mensagem' }
    ]);
    const { render, fireEvent, act } = dom.testing;
    const app = (
        <QueryClientProvider client={client}>
            <AnnouncementDialog />
        </QueryClientProvider>
    );
    const page = render(app);
    const dismiss = () => act(async () => fireEvent.click(page.getByText('Entendi')));
    return { page, dismiss, app, client };
}

test('mostra um aviso por vez e lembra os já fechados', async () => {
    const { page, dismiss, app, client } = await renderAnnouncements();
    expect(await page.findByText('Primeiro')).toBeTruthy();
    await dismiss();
    expect(await page.findByText('Segundo')).toBeTruthy();
    await dismiss();
    expect(page.queryByRole('dialog')).toBeNull();
    page.unmount();
    expect(dom.testing.render(app).queryByRole('dialog')).toBeNull();
    client.clear();
});

test.each(['Fechar', 'Escape'])('dispensa o aviso por %s e lembra a escolha', async (method) => {
    const { page, app, client } = await renderAnnouncements();
    const { fireEvent, act, render } = dom.testing;
    const close = await page.findByRole('button', { name: 'Fechar' });
    await act(async () => {
        if (method === 'Escape') fireEvent.keyDown(close, { key: 'Escape' });
        else fireEvent.click(close);
    });
    expect(await page.findByText('Segundo')).toBeTruthy();
    page.unmount();
    expect(await render(app).findByText('Segundo')).toBeTruthy();
    client.clear();
});

test('exibe o aviso nos limites de tamanho e permite avançar', async () => {
    const first = { id: '1', title: 'A'.repeat(120), message: 'B'.repeat(2000) };
    const { page, dismiss, client } = await renderAnnouncements(first);
    const dialog = await page.findByRole('dialog', { name: first.title });
    expect(dialog.textContent).toContain(first.message);
    await dismiss();
    expect(await page.findByText('Segundo')).toBeTruthy();
    client.clear();
});

test('permite dispensar os avisos mesmo com o armazenamento bloqueado', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
            throw new DOMException('Bloqueado', 'SecurityError');
        }
    });
    try {
        const { page, dismiss, client } = await renderAnnouncements();
        expect(await page.findByText('Primeiro')).toBeTruthy();
        await dismiss();
        expect(await page.findByText('Segundo')).toBeTruthy();
        await dismiss();
        expect(page.queryByRole('dialog')).toBeNull();
        client.clear();
    } finally {
        if (descriptor) Object.defineProperty(window, 'localStorage', descriptor);
        else Reflect.deleteProperty(window, 'localStorage');
    }
});

test('acompanha dispensas em outra aba sem sobrescrevê-las', async () => {
    const { page, dismiss, client } = await renderAnnouncements();
    expect(await page.findByText('Primeiro')).toBeTruthy();
    const key = `${STORAGE_KEYS.SEEN_ANNOUNCEMENT}:1`;
    localStorageRepository.set(key, true);
    await dom.testing.act(async () => {
        window.dispatchEvent(new window.Event('storage'));
    });
    expect(await page.findByText('Segundo')).toBeTruthy();
    await dismiss();
    expect(localStorageRepository.get(key)).toBe(true);
    expect(page.queryByRole('dialog')).toBeNull();
    client.clear();
});
