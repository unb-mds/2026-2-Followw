import type { PublicCourse } from '@followw/core/queries/courses.ts';
import type { CourseCurriculum } from '@followw/core/queries/curriculum.ts';
import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test } from 'bun:test';

import type { CourseSummaryProps } from '#/components/curriculum/CourseSummary';

import { CourseSummary } from '#/components/curriculum/CourseSummary';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const course: PublicCourse = {
    id: 42,
    sigaa_id: 100,
    name: 'ENGENHARIA DE SOFTWARE',
    shift: 'DIURNO',
    unit: { id: 1, code: 'FCTE', name: 'FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA' },
    degree: 'Bacharelado'
};
const matrix: CourseCurriculum = {
    active: true,
    sigaa_id: 2,
    code: '0123',
    course_id: 42,
    entry_semester: '2026.2',
    valid_from: '2024.1',
    matrix: 'ENGENHARIA DE SOFTWARE/FCTE - Bacharelado - Presencial - D',
    shift: 'D',
    degree: 'Bacharelado',
    modality: 'Presencial',
    total_workload: null,
    required_workload: null,
    optional_min_workload: null,
    complementary_min_workload: null,
    elective_max_workload: null,
    periods: [
        { period: 1, subjects: [{ code: 'A', name: 'Base', hours: 60 }] },
        { period: 2, subjects: [{ code: 'B', name: 'Prática', hours: 30 }] }
    ],
    complementary: []
};
let client: QueryClient;
let middleware: Middleware;
let requests: string[];
beforeEach(() => {
    client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    client.setQueryData(courseQueryOptions(course.id).queryKey, course);
    client.setQueryData(curriculumQueryOptions(course.id, '2026.2').queryKey, matrix);
    requests = [];
    middleware = {
        onRequest: ({ request }) => {
            requests.push(new URL(request.url).pathname);
            return Response.json({ detail: 'Indisponível' }, { status: 503 });
        }
    };
    apiClient.use(middleware);
});
afterEach(() => {
    dom.testing.cleanup();
    client.clear();
    apiClient.eject(middleware);
});
function renderSummary(props: CourseSummaryProps = { course, entrySemester: '2026.2' }) {
    return dom.testing.render(
        <QueryClientProvider client={client}>
            <CourseSummary {...props} />
        </QueryClientProvider>
    );
}

test('exibe a matriz ao lado do nome do curso e omite a unidade', () => {
    const page = renderSummary();
    expect(page.getByRole('heading', { name: 'ENGENHARIA DE SOFTWARE' })).toBeDefined();
    expect(page.getByText('Matriz 2024.1').parentElement?.previousElementSibling?.tagName).toBe(
        'H2'
    );
    expect(page.queryByText('FCTE')).toBeNull();
    expect(page.getByText('Diurno · Presencial')).toBeDefined();
    expect(page.getByText('Bacharelado')).toBeDefined();
    expect(page.queryByText('Faculdade de Ciências e Tecnologias em Engenharia')).toBeNull();
    expect(page.getByText('2 semestres · 2 matérias obrigatórias')).toBeDefined();
    expect(page.queryByText(matrix.matrix)).toBeNull();
    expect(requests).toEqual([]);
});

test('mostra apenas a vigência no seletor, inclusive para matriz inativa', () => {
    client.setQueryData(curriculumQueryOptions(course.id, '2026.2').queryKey, {
        ...matrix,
        active: false,
        alternatives: [matrix, { ...matrix, sigaa_id: 3, code: '0124' }]
    });
    const page = renderSummary({ course, entrySemester: '2026.2', onMatrixChange: () => {} });
    expect(page.getByRole('combobox', { name: 'Escolher matriz curricular' })).toBeTruthy();
    expect(page.getByText('Matriz 2024.1')).toBeTruthy();
    expect(page.queryByText('Matriz inativa')).toBeNull();
});

test('mantém o seletor ao abrir uma trilha com uma única matriz', () => {
    const selected = { ...matrix, track: 'Primeira trilha' };
    const other = { ...matrix, sigaa_id: 3, code: '0124', track: 'Segunda trilha' };
    client.setQueryData(curriculumQueryOptions(course.id, '2026.2', selected.sigaa_id).queryKey, {
        ...selected,
        alternatives: [selected, other]
    });
    const page = renderSummary({
        course,
        entrySemester: '2026.2',
        matrixId: selected.sigaa_id,
        onMatrixChange: () => {}
    });
    expect(page.getByRole('combobox', { name: 'Escolher matriz curricular' })).toBeTruthy();
});

test('consulta a matriz do curso exibido sem reaproveitar a de outro curso', async () => {
    const other = { ...course, id: 99, name: 'ADMINISTRAÇÃO', shift: 'NOTURNO' };
    client.setQueryData(courseQueryOptions(other.id).queryKey, other);
    const page = renderSummary({ course: other, entrySemester: '2026.2' });
    await dom.testing.waitFor(() =>
        expect(requests).toEqual(['/api/public/courses/99/curriculum'])
    );
    expect(page.getByText('Noturno')).toBeDefined();
    expect(page.queryByText('Bacharelado')).toBeNull();
});

test('sem semestre nem catálogo exibe apenas o que está disponível', () => {
    client.removeQueries({ queryKey: courseQueryOptions(course.id).queryKey });
    const page = renderSummary({ course: { ...course, shift: null }, entrySemester: null });
    expect(page.getByText('Turno não informado')).toBeDefined();
    expect(page.queryByText('Unidade não informada')).toBeNull();
    expect(page.queryByText(/semestres/)).toBeNull();
    expect(requests).toEqual([]);
});

test('turno da matriz cobre o curso sem turno no catálogo', () => {
    const page = renderSummary({ course: { ...course, shift: null }, entrySemester: '2026.2' });
    expect(page.getByText('Diurno · Presencial')).toBeDefined();
});

test('contagem inclui somente matérias únicas que aparecem no fluxo', () => {
    client.setQueryData(curriculumQueryOptions(course.id, '2026.2').queryKey, {
        ...matrix,
        periods: [
            { period: 0, subjects: [{ code: 'FORA', name: 'Fora dos semestres' }] },
            {
                period: 1,
                subjects: [
                    { code: 'A', name: 'Base' },
                    { code: 'SEM_NOME', name: null },
                    { code: 'VAZIO', name: '   ' }
                ]
            },
            {
                period: 2,
                subjects: [
                    { code: 'A', name: 'Base repetida' },
                    { code: 'B', name: 'Prática' }
                ]
            }
        ],
        complementary: [{ code: 'OPT', name: 'Optativa fora do fluxo' }]
    });
    const page = renderSummary();
    expect(page.getByText('2 semestres · 2 matérias obrigatórias')).toBeDefined();
});

test('matriz vazia usa o singular e o plural corretos', () => {
    client.setQueryData(curriculumQueryOptions(course.id, '2026.2').queryKey, {
        ...matrix,
        periods: [{ period: 1, subjects: [{ code: 'A', name: 'Base' }] }]
    });
    const page = renderSummary();
    expect(page.getByText('1 semestre · 1 matéria obrigatória')).toBeDefined();
});

test('exibe estado de carregamento e falha das matérias concluídas na integralização', async () => {
    const page = renderSummary({ course, entrySemester: '2026.2', progress: 'estimate' });
    expect(page.getByText('Calculando integralização…')).toBeDefined();
    await page.findByText('Histórico indisponível para estimar a integralização.');
    expect(requests).toEqual(['/api/me/subjects']);
});

test('avisa quando a matriz não possui carga horária publicada', () => {
    client.setQueryData(completedSubjectsQueryOptions.queryKey, {
        A: { status: 'approved', hours: 60 }
    });
    const page = renderSummary({ course, entrySemester: '2026.2', progress: 'estimate' });
    expect(
        page.getByText('Carga horária da matriz indisponível para estimar a integralização.')
    ).toBeDefined();
});
