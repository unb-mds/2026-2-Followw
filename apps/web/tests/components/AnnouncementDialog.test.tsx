import { announcementsQueryOptions } from '@followw/core/queries/announcements.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { useDom } from '../helpers/dom';

const dom = useDom();

test('mostra um aviso por vez e lembra os já fechados', async () => {
    const { AnnouncementDialog } = await import('#/components/AnnouncementDialog');
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(announcementsQueryOptions.queryKey, [
        { id: '1', title: 'Primeiro', message: 'Mensagem' },
        { id: '2', title: 'Segundo', message: 'Outra mensagem' }
    ]);
    const { render, fireEvent, act } = dom.testing;
    const app = (
        <QueryClientProvider client={client}>
            <AnnouncementDialog />
        </QueryClientProvider>
    );
    const page = render(app);
    expect(await page.findByText('Primeiro')).toBeTruthy();
    await act(async () => fireEvent.click(page.getByText('Entendi')));
    expect(await page.findByText('Segundo')).toBeTruthy();
    await act(async () => fireEvent.click(page.getByText('Entendi')));
    page.unmount();
    expect(render(app).queryByRole('dialog')).toBeNull();
    client.clear();
});
