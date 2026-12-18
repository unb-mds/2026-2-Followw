import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterContextProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { WrappedExperience } from '#/components/wrapped/WrappedExperience';
import { WrappedOpening } from '#/components/wrapped/WrappedOpening';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const intro: Story = {
    id: 'intro',
    label: 'Seu 2026 na UnB',
    file: 'wrapped-2026-abertura',
    className: 'bg-wrapped-cover text-white',
    render: () => <WrappedOpening year={2026} firstName="Maria" />
};

test('a abertura entra depois que o carregamento termina de sair', async () => {
    const { render, waitFor } = dom.testing;
    const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
    const view = (stories: Story[] | null) => (
        <RouterContextProvider router={router}>
            <WrappedExperience
                year={2026}
                progress={{ synced: 4, total: 9, grades_synced: false }}
                stories={stories}
            />
        </RouterContextProvider>
    );
    const page = render(view(null));

    expect(page.getByRole('progressbar')).toBeDefined();
    expect(page.container.querySelector('.wrapped-cover-pattern[data-animated]')).toBeNull();
    page.rerender(view([intro]));
    expect(page.queryByRole('feed')).toBeNull();
    expect(page.container.querySelector('.wrapped-cover-pattern[data-animated]')).toBeNull();

    await waitFor(() => expect(page.getByRole('feed')).toBeDefined(), { timeout: 2000 });
    expect(page.queryByRole('progressbar')).toBeNull();
    expect(page.getByRole('heading', { name: 'Oi, Maria.' })).toBeDefined();
    expect(page.container.querySelectorAll('.wrapped-cover-pattern[data-animated]')).toHaveLength(
        1
    );
});
