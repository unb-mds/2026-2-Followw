import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { searchQueryOptions } from '@followw/core/queries/search.ts';
import { subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test';

import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { describeSearchPage, electiveStudent, makeCourse, turma } from '../../helpers/search-page';

const planned = (code: string, semester: string) => ({
    ...turma('01', '24M12'),
    code,
    name: code,
    hours: 60,
    semester
});

describeSearchPage('Semestre da busca', (fixture) => {
    beforeEach(() => setSystemTime(new Date('2026-12-02T12:00:00-03:00')));
    afterEach(() => {
        setSystemTime();
        plannedSchedule.clear();
    });

    const selectedTab = (page: ReturnType<typeof fixture.renderPage>) =>
        page.getByRole('tab', { selected: true }).textContent;

    test.each([
        ['2026-12-19', '2025.1', 4],
        ['2026-12-20', '2025.1', 4],
        ['2026-12-22', '2025.2', 3],
        ['2027-01-15', '2026.2', 1],
        ['2027-02-23', '2025.1', 5]
    ] as const)(
        'colore as recomendações em %s para ingresso em %s',
        async (date, entry, period) => {
            setSystemTime(new Date(`${date}T12:00:00-03:00`));
            fixture.client.setQueryData(meQueryOptions.queryKey, {
                ...electiveStudent,
                entry_semester: entry
            });
            fixture.client.setQueryData(completedSubjectsQueryOptions.queryKey, {
                MAT0008: { status: 'approved', hours: 60 }
            });
            fixture.recommended = [period, period + 1, 8].map((p) => ({
                code: `MAT000${p}`,
                name: `Cálculo ${p}`,
                curriculum_period: p,
                classrooms: [turma('01', '24M12')]
            }));
            const page = fixture.renderPage('?category=classrooms');
            expect((await page.findByText(`${period}º semestre`)).className).toContain(
                'text-destructive'
            );
            expect(page.getByText(`${period + 1}º semestre`).className).toContain('text-primary');
            expect(page.getByText('8º semestre').className).toContain('text-accent-blue');
        }
    );

    test('cada semestre tem sua grade, e limpar uma mantém as outras', async () => {
        plannedSchedule.set([
            planned('MAT0001', '2027.1'),
            planned('MAT0002', '2027.1'),
            planned('MAT0003', '2026.4')
        ]);
        const page = fixture.renderPage('?category=classrooms&semester=2027.1');
        const count = () =>
            page.queryAllByRole('toolbar', { name: 'Turmas selecionadas' }).at(-1)?.textContent;
        const { fireEvent, waitFor } = fixture.testing;
        await waitFor(() => expect(count()).toContain('2 turmas'));
        fireEvent.click(page.getByRole('tab', { name: '2026.4' }));
        await waitFor(() => expect(count()).toContain('1 turma'));
        fireEvent.click(page.getByRole('button', { name: 'Limpar seleção' }));
        expect(plannedSchedule.getSnapshot().map(({ code }) => code)).toEqual([
            'MAT0001',
            'MAT0002'
        ]);
        fireEvent.click(page.getByRole('tab', { name: '2027.1' }));
        await waitFor(() => expect(count()).toContain('2 turmas'));
    });

    test('no verão não marca como atrasado quem ingressa no próximo semestre', async () => {
        setSystemTime(new Date('2027-02-22T12:00:00-03:00'));
        fixture.client.setQueryData(meQueryOptions.queryKey, {
            ...electiveStudent,
            entry_semester: '2027.1'
        });
        fixture.recommended = [
            {
                code: 'MAT0001',
                name: 'Cálculo 1',
                curriculum_period: 1,
                classrooms: [turma('01', '24M12')]
            }
        ];
        const page = fixture.renderPage('?category=classrooms');
        const badge = await page.findByText('1º semestre');
        expect(badge.className).not.toContain('text-destructive');
        expect(badge.className).not.toContain('text-primary');
    });

    test('o cabeçalho oferece os três semestres', () => {
        const page = fixture.renderPage('?category=classrooms');
        const tabs = page.getAllByRole('tab').map((tab) => tab.textContent);
        expect(tabs).toEqual(['2026.2', '2026.4', '2027.1']);
        expect(selectedTab(page)).toBe('2026.2');
        expect(
            page.getByRole('tablist', { name: 'Semestre das turmas' }).closest('header')
        ).toBeTruthy();
    });

    test('com a matrícula do verão aberta, o 2º semestre sai e o link antigo abre o verão', () => {
        setSystemTime(new Date('2026-12-22T07:00:00-03:00'));
        const page = fixture.renderPage('?semester=2026.2');
        expect(page.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
            '2026.4',
            '2027.1'
        ]);
        expect(selectedTab(page)).toBe('2026.4');
    });

    test('o seletor marca o verão escolhido pela URL', () => {
        expect(selectedTab(fixture.renderPage('?semester=2026.4'))).toBe('2026.4');
    });

    test('escolher o verão leva o semestre para a URL', async () => {
        const page = fixture.renderPage();
        fixture.testing.fireEvent.click(page.getByRole('tab', { name: '2026.4' }));
        await fixture.testing.waitFor(() =>
            expect(fixture.updates.map(({ queryString }) => queryString)).toEqual([
                '?semester=2026.4'
            ])
        );
    });

    test('o seletor some nas abas sem matérias', () => {
        expect(fixture.renderPage('?category=courses').queryByRole('tablist')).toBeNull();
    });

    test.each(['2026.2', '2026.4'])(
        'o semestre %s escolhido vai para a busca da API',
        async (semester) => {
            const page = fixture.renderPage(`?q=calculo&semester=${semester}`);
            await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 1')).toBeDefined());
            expect(
                fixture.requests
                    .find((url) => url.pathname === '/api/public/search')
                    ?.searchParams.get('semester')
            ).toBe(semester);
        }
    );

    test.each([
        ['2026-12-23', '', '2026.4'],
        ['2027-02-17', '&semester=2020.1', '2026.4'],
        ['2027-02-18', '', '2027.1'],
        ['2027-04-01', '', '2027.1'],
        ['2027-07-17', '', '2027.2'],
        ['2027-12-16', '', '2027.2'],
        ['2027-12-17', '', '2027.4']
    ])(
        'em %s, sem escolha válida (%s), envia %s à API sem reescrever a URL',
        async (date, extra, expected) => {
            setSystemTime(new Date(`${date}T12:00:00-03:00`));
            const page = fixture.renderPage(`?q=calculo${extra}`);
            await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 1')).toBeDefined());
            expect(
                fixture.requests
                    .find((url) => url.pathname === '/api/public/search')
                    ?.searchParams.get('semester')
            ).toBe(expected);
            expect(fixture.updates).toEqual([]);
        }
    );

    test('trocar o semestre reaproveita o cache e preserva outras buscas', async () => {
        const otherKeys = [
            searchQueryOptions('computacao', undefined, false, '2026.4').queryKey,
            searchQueryOptions('calculo', ['courses']).queryKey,
            subjectsQueryOptions({
                q: 'computacao',
                semester: '2026.4',
                offered: true,
                page: 2
            }).queryKey
        ];
        for (const key of otherKeys) fixture.client.setQueryData(key, {});
        const page = fixture.renderPage('?q=calculo&semester=2027.1');
        const searches = () =>
            fixture.requests
                .filter((url) => url.pathname === '/api/public/search')
                .map((url) => url.searchParams.get('semester'));
        await fixture.testing.waitFor(() => expect(searches()).toEqual(['2027.1']));
        const choose = async (tab: string, expected: (string | null)[]) => {
            fixture.testing.fireEvent.click(await page.findByRole('tab', { name: tab }));
            await fixture.testing.waitFor(() => expect(searches()).toEqual(expected));
            expect(selectedTab(page)).toBe(tab);
        };
        await choose('2026.4', ['2027.1', '2026.4']);
        for (const key of otherKeys) {
            expect(fixture.client.getQueryState(key)?.isInvalidated).toBe(false);
        }
        await choose('2027.1', ['2027.1', '2026.4']);
        await choose('2026.4', ['2027.1', '2026.4']);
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
        const page = fixture.renderPage('?q=calculo&semester=2026.4');
        fixture.testing.fireEvent.click(await page.findByRole('button', { name: 'Mostrar mais' }));
        await fixture.testing.waitFor(() => expect(page.getByText('Cálculo 26')).toBeDefined());
        const subjectsPage2 = fixture.requests.find(
            (url) => url.pathname === '/api/public/subjects' && url.searchParams.get('page') === '2'
        );
        expect(subjectsPage2?.searchParams.get('semester')).toBe('2026.4');

        fixture.testing.fireEvent.click(page.getByRole('tab', { name: '2027.1' }));
        await fixture.testing.waitFor(() => {
            expect(page.queryByText('Cálculo 26')).toBeNull();
            expect(page.getByRole('button', { name: 'Mostrar mais' })).toBeDefined();
        });
    });

    test.each([
        ['courses', 'Engenharia Civil 1'],
        ['professors', 'Carlos Silva'],
        ['internships', 'Ofertas de estágio do SIGAA']
    ])('na aba %s sem matérias, não injeta semester na URL', async (category, text) => {
        fixture.courses = [makeCourse(1)];
        const page = fixture.renderPage(`?category=${category}`);
        await fixture.testing.waitFor(() => expect(page.getByText(text)).toBeDefined());
        expect(fixture.updates).toEqual([]);
    });
});
