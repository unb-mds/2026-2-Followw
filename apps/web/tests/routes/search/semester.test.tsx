import { QueryClientProvider } from '@tanstack/react-query';
import { RouterContextProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test';
import { NuqsTestingAdapter, type OnUrlUpdateFunction as OnUrlUpdate } from 'nuqs/adapters/testing';
import { Suspense } from 'react';

import { Route } from '#/routes/_app/buscar';

import { describeSearchPage, makeCourse, makeSearchRouter } from '../../helpers/search-page';

const Header = Route.options.staticData?.header;
const Page = Route.options.component;

describeSearchPage('Semestre da busca', (fixture) => {
    beforeEach(() => setSystemTime(new Date('2026-12-02T12:00:00-03:00')));
    afterEach(() => setSystemTime());

    const renderHeader = (
        searchParams = '',
        { page = false, onUrlUpdate }: { page?: boolean; onUrlUpdate?: OnUrlUpdate } = {}
    ) => {
        if (!Header || !Page) throw new Error('Rota da busca incompleta');
        return fixture.testing.render(
            <QueryClientProvider client={fixture.client}>
                <RouterContextProvider router={makeSearchRouter(false)}>
                    <NuqsTestingAdapter
                        searchParams={searchParams}
                        hasMemory
                        onUrlUpdate={onUrlUpdate}
                    >
                        <Suspense fallback={null}>
                            <Header />
                            {page && <Page />}
                        </Suspense>
                    </NuqsTestingAdapter>
                </RouterContextProvider>
            </QueryClientProvider>
        );
    };

    const selectedTab = (page: ReturnType<typeof renderHeader>) =>
        page.getByRole('tab', { selected: true }).textContent;

    test('o header oferece o semestre mais recente e o de verão em ordem cronológica', () => {
        const page = renderHeader();
        const tabs = page.getAllByRole('tab').map((tab) => tab.textContent);
        expect(tabs).toEqual(['2026.4', '2027.1']);
        expect(selectedTab(page)).toBe('2027.1');
    });

    test('o header marca o verão escolhido pela URL', () => {
        expect(selectedTab(renderHeader('?semester=2026.4'))).toBe('2026.4');
    });

    test('escolher o verão leva o semestre para a URL', async () => {
        const updates: string[] = [];
        const page = renderHeader('', {
            onUrlUpdate: (event) => updates.push(event.queryString)
        });
        fixture.testing.fireEvent.click(page.getByRole('tab', { name: '2026.4' }));
        await fixture.testing.waitFor(() => expect(updates).toEqual(['?semester=2026.4']));
    });

    test('o seletor some nas abas sem matérias', () => {
        expect(renderHeader('?category=courses').queryByRole('tablist')).toBeNull();
    });

    test('o verão escolhido vai para a busca da API', async () => {
        const page = fixture.renderPage('?q=calculo&semester=2026.4');
        await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 1')).toBeDefined());
        expect(fixture.requests[0].searchParams.get('semester')).toBe('2026.4');
    });

    test.each(['', '&semester=2020.1'])(
        'sem semestre válido na URL (%s), a API e a URL recebem o mais recente',
        async (extra) => {
            const page = fixture.renderPage(`?q=calculo${extra}`);
            await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 1')).toBeDefined());
            expect(fixture.requests[0].searchParams.get('semester')).toBe('2027.1');
            await fixture.testing.waitFor(() =>
                expect(fixture.updates.at(-1)?.searchParams.get('semester')).toBe('2027.1')
            );
        }
    );

    test('trocar o semestre refaz a busca, mesmo com o resultado em cache', async () => {
        const page = renderHeader('?q=calculo', { page: true });
        const searches = () =>
            fixture.requests
                .filter((url) => url.pathname === '/api/public/search')
                .map((url) => url.searchParams.get('semester'));
        await fixture.testing.waitFor(() => expect(searches()).toEqual(['2027.1']));
        const choose = async (tab: string, expected: (string | null)[]) => {
            fixture.testing.fireEvent.click(await page.findByRole('tab', { name: tab }));
            await fixture.testing.waitFor(() => expect(searches()).toEqual(expected));
        };
        await choose('2026.4', ['2027.1', '2026.4']);
        await choose('2027.1', ['2027.1', '2026.4', '2027.1']);
        await choose('2026.4', ['2027.1', '2026.4', '2027.1', '2026.4']);
    });

    test('paginar a busca mantém o semestre escolhido nas páginas seguintes e volta à primeira ao trocar', async () => {
        fixture.scheduleResults.set(
            'calculo',
            Array.from({ length: 26 }, (_, index) => ({
                code: `MAT${String(index + 1).padStart(4, '0')}`,
                name: `Cálculo ${index + 1}`,
                classrooms: [{ number: '01', semester: '2026.4', professors: [] }]
            }))
        );
        const page = renderHeader('?q=calculo&semester=2026.4', { page: true });
        fixture.testing.fireEvent.click(await page.findByRole('button', { name: 'Mostrar mais' }));
        await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 26')).toBeDefined());
        const subjectsPage2 = fixture.requests.find(
            (url) => url.pathname === '/api/public/subjects' && url.searchParams.get('page') === '2'
        );
        expect(subjectsPage2?.searchParams.get('semester')).toBe('2026.4');

        fixture.testing.fireEvent.click(page.getByRole('tab', { name: '2027.1' }));
        await fixture.testing.waitFor(() => expect(page.queryByText('Cálculo 26')).toBeNull());
        expect(page.getByRole('button', { name: 'Mostrar mais' })).toBeDefined();
    });

    test.each([
        ['courses', 'Engenharia Civil 1'],
        ['professors', 'Carlos Silva'],
        ['internships', 'Ofertas de Estágio do SIGAA']
    ])('na aba %s sem matérias, não injeta semester na URL', async (category, text) => {
        fixture.courses = [makeCourse(1)];
        const page = fixture.renderPage(`?category=${category}`);
        await fixture.testing.waitFor(() => expect(page.getByText(text)).toBeDefined());
        expect(fixture.updates).toEqual([]);
    });
});
