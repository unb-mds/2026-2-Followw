import type { components } from '@followw/core/queries/schema.gen.ts';
import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { subjectStatisticsQueryOptions } from '@followw/core/queries/subject-statistics.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterContextProvider,
    createMemoryHistory,
    createRootRoute,
    createRouter
} from '@tanstack/react-router';
import { afterEach, beforeAll, expect, spyOn, test } from 'bun:test';

import { SubjectStatistics } from '#/components/search/SubjectStatistics';
import { meQueryOptions, type UserProfile } from '#/queries/me';

import { useDom } from '../../helpers/dom';
import { professorRef } from '../../helpers/professor';

const dom = useDom();
beforeAll(async () => {
    await import('#/components/StatisticsChart');
});

const classroom: SubjectClassroom = {
    number: '01',
    semester: '2026.2',
    professors: [professorRef('Ana')]
};
const options = subjectStatisticsQueryOptions('FGA0003', classroom);
const data: components['schemas']['SubjectStatistics'] = {
    overall: {
        semester: null,
        classrooms: 3,
        shares: [
            { situation: 'aprovado', percentage: 70 },
            { situation: 'reprovado_por_faltas', percentage: 30 },
            { situation: 'trancado', percentage: 0 }
        ]
    },
    semesters: [
        {
            semester: '2026.1',
            classrooms: 2,
            shares: [
                { situation: 'aprovado', percentage: 90 },
                { situation: 'reprovado_por_faltas', percentage: 10 }
            ]
        },
        {
            semester: '2025.2',
            classrooms: 1,
            shares: [
                { situation: 'aprovado', percentage: 25 },
                { situation: 'reprovado_por_faltas', percentage: 70 },
                { situation: 'trancado', percentage: 5 }
            ]
        }
    ]
};

const user: UserProfile = {
    name: 'Discente',
    registration: '1',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: '2024.1',
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

afterEach(async () => {
    await dom.testing.act(async () => {
        dom.testing.cleanup();
        await new Promise((resolve) => setTimeout(resolve, 20));
    });
});

function render(
    statistics: components['schemas']['SubjectStatistics'],
    profile: UserProfile | null = user
) {
    const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    client.setQueryData(meQueryOptions.queryKey, profile);
    client.setQueryData(options.queryKey, statistics);
    const router = createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory()
    });
    return dom.testing.render(
        <RouterContextProvider router={router}>
            <QueryClientProvider client={client}>
                <SubjectStatistics code="FGA0003" classroom={classroom} />
            </QueryClientProvider>
        </RouterContextProvider>
    );
}

test('consulta usa o codigo e a turma de referencia', () => {
    expect(options.queryKey).toEqual([
        'get',
        '/public/subjects/{code}/statistics',
        {
            params: { path: { code: 'FGA0003' }, query: { semester: '2026.2', number: '01' } }
        }
    ]);
});

test('seleciona a media geral inicialmente e oculta situacoes zeradas em cada periodo', async () => {
    const bounds = spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new window.DOMRect(0, 0, 320, 208)
    );
    const dimensions = Object.getOwnPropertyDescriptors(HTMLElement.prototype);
    Object.defineProperties(HTMLElement.prototype, {
        clientWidth: { configurable: true, get: () => 320 },
        clientHeight: { configurable: true, get: () => 208 }
    });
    try {
        const page = render(data);
        const buttons = page.getAllByRole('button');
        expect(buttons.map((button) => button.textContent)).toEqual([
            'Média geral',
            '2026.1',
            '2025.2'
        ]);
        expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
            'true',
            'false',
            'false'
        ]);
        await dom.testing.waitFor(() => expect(page.getByText('70%')).toBeTruthy());
        expect(page.getByText('Média de 3 turmas')).toBeTruthy();
        expect(page.getByText('Reprovado por faltas')).toBeTruthy();
        expect(page.queryByText('Trancado')).toBeNull();
        expect(page.queryByText('0%')).toBeNull();
        expect(page.queryByText(/Média simples de/)).toBeNull();
        expect(page.queryByText(/A cobertura pode ser parcial/)).toBeNull();
        await dom.testing.waitFor(() => expect(page.container.querySelector('svg')).not.toBeNull());

        dom.testing.fireEvent.click(page.getByRole('button', { name: '2026.1' }));
        await dom.testing.waitFor(() => expect(page.getByText('90%')).toBeTruthy());
        expect(page.getByText('Média de 2 turmas')).toBeTruthy();
        expect(page.getByText('10%')).toBeTruthy();
        expect(page.getByRole('button', { name: '2026.1' }).getAttribute('aria-pressed')).toBe(
            'true'
        );

        dom.testing.fireEvent.click(page.getByRole('button', { name: '2025.2' }));
        expect(page.queryByText(/Média de|turma/)).toBeNull();
        expect(page.getByText('Trancado')).toBeTruthy();
        expect(page.getByText('5%')).toBeTruthy();

        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Média geral' }));
        expect(page.getByText('Média de 3 turmas')).toBeTruthy();
        expect(page.queryByText('Trancado')).toBeNull();
        expect(page.getByRole('button', { name: 'Média geral' }).getAttribute('aria-pressed')).toBe(
            'true'
        );
    } finally {
        bounds.mockRestore();
        for (const key of ['clientWidth', 'clientHeight'] as const) {
            const descriptor = dimensions[key];
            if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
            else Reflect.deleteProperty(HTMLElement.prototype, key);
        }
    }
});

test('sem turmas consolidadas oculta a media geral e abre o primeiro semestre', async () => {
    const page = render({
        overall: { semester: null, classrooms: 0, shares: [] },
        semesters: [
            {
                semester: '2026.2',
                classrooms: 1,
                shares: [
                    { situation: 'matriculado', percentage: 95 },
                    { situation: 'trancado', percentage: 5 }
                ]
            }
        ]
    });
    const buttons = page.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['2026.2']);
    expect(buttons[0]?.getAttribute('aria-pressed')).toBe('true');
    await dom.testing.waitFor(() => expect(page.getByText('95%')).toBeTruthy());
    expect(page.getByText('Matriculado')).toBeTruthy();
    expect(page.queryByText(/Média de|turma/)).toBeNull();
});

test('sem dados mostra a mensagem em vez de botoes e grafico', () => {
    const page = render({ overall: { semester: null, classrooms: 0, shares: [] }, semesters: [] });
    expect(
        page.getByText(
            'Não há estatísticas de semestres anteriores para esta matéria com os mesmos docentes.'
        )
    ).toBeTruthy();
    expect(page.queryAllByRole('button')).toHaveLength(0);
    expect(page.container.querySelector('svg')).toBeNull();
});

test('sem login pede para entrar em vez de mostrar as estatisticas', () => {
    const page = render(data, null);
    const link = page.getByRole('link', { name: 'Faça login' });
    expect(link.getAttribute('href')).toBe('/login');
    expect(page.getByText(/para ver as estatísticas anteriores/)).toBeTruthy();
    expect(page.queryAllByRole('button')).toHaveLength(0);
    expect(page.queryByText('Carregando estatísticas...')).toBeNull();
});
