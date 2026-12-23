import type { AcademicState, FlowSubject } from '@followw/core/lib/curriculum/types.ts';

import { normalizeCurriculum } from '@followw/core/lib/curriculum/model.ts';
import { curriculum, type RawSubject } from '@followw/core/tests/helpers/curriculum.ts';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider
} from '@tanstack/react-router';
import { afterEach, expect, test } from 'bun:test';

import { SubjectDetails } from '#/components/curriculum/SubjectDetails';
import { Dialog } from '#/components/ui/dialog';
import { parseRouterSearch, stringifyRouterSearch, validateSearch } from '#/lib/search-params';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const matrix = (subject: RawSubject) =>
    curriculum(
        {
            sigaa_id: 1,
            code: '01',
            course_id: 42,
            entry_semester: '2024.2',
            valid_from: '2024.1',
            matrix: 'Teste',
            shift: null,
            periods: [
                {
                    period: 1,
                    subjects: [
                        { code: 'A', name: 'CÁLCULO 1' },
                        { code: 'C', name: 'PROGRAMAÇÃO' }
                    ]
                },
                { period: 2, subjects: [subject] }
            ]
        },
        { EXTERNA: 'ÁLGEBRA LINEAR' }
    );
const flowSubject = (raw: RawSubject): FlowSubject =>
    normalizeCurriculum(matrix(raw)).byCode.get(raw.code)!;
const subject = flowSubject({
    code: 'B',
    name: 'ESTRUTURAS DE DADOS 1',
    prerequisites: [['A', 'EXTERNA'], ['C']],
    equivalences: [['C']]
});
afterEach(() => dom.testing.cleanup());
async function renderDetails(item = subject, state?: AcademicState, unlocks?: FlowSubject[]) {
    const root = createRootRoute({ component: Outlet });
    const flow = createRoute({
        getParentRoute: () => root,
        path: '/cursos/$id',
        component: () => (
            <Dialog>
                <SubjectDetails subject={item} state={state} unlocks={unlocks} />
            </Dialog>
        )
    });
    const search = createRoute({
        getParentRoute: () => root,
        path: '/buscar',
        validateSearch,
        component: () => <p>Resultados das turmas</p>
    });
    const router = createRouter({
        routeTree: root.addChildren([flow, search]),
        history: createMemoryHistory({
            initialEntries: ['/cursos/42?category=courses&q=original']
        }),
        parseSearch: parseRouterSearch,
        stringifySearch: stringifyRouterSearch
    });
    await router.load();
    const page = dom.testing.render(<RouterProvider router={router} />);
    return { ...page, router };
}

test('lista as relações por alternativa, sem código e apenas pelos nomes do catálogo', async () => {
    const page = await renderDetails(subject, 'enrolled');
    await page.findByText('Alternativa 1 · Todas as disciplinas deste grupo');
    const [prerequisites] = page.getAllByRole('definition');
    const items = [...prerequisites.querySelectorAll('li li')].map((item) => item.textContent);
    expect(items).toEqual(['Cálculo 1', 'Álgebra Linear', 'Programação']);
    expect(page.getByText('Alternativa 2')).toBeDefined();
    expect(page.getByRole('heading', { name: 'Estruturas de Dados 1' })).toBeDefined();
    expect(page.getByText('Equivalências')).toBeDefined();
    expect(page.queryByText('Equivalências específicas')).toBeNull();
    expect(page.queryByText('Correquisitos')).toBeNull();
    expect(page.container.textContent).not.toContain('EXTERNA');
    expect(page.getByRole('button', { name: 'Fechar detalhes da matéria' })).toBeDefined();
});

test('exibe equivalências específicas separadas quando o currículo possui', async () => {
    const page = await renderDetails({
        ...subject,
        specific_equivalences: [
            [{ code: 'MAT0038', subject: { code: 'MAT0038', name: 'TEORIA DOS NÚMEROS' } }]
        ]
    });
    expect(page.getByText('Equivalências')).toBeDefined();
    expect(page.getByText('Equivalências específicas')).toBeDefined();
    expect(page.getByText('Teoria dos Números')).toBeDefined();
});

test('expande e recolhe só as outras alternativas, abaixo da que já aparece', async () => {
    const page = await renderDetails({
        ...subject,
        offered_prerequisites: [subject.prerequisites![1]]
    });
    expect(page.queryByText('Álgebra Linear')).toBeNull();
    const button = page.getByRole('button', { name: 'Ver outras alternativas' });
    dom.testing.fireEvent.click(button);
    expect(page.getByText('Álgebra Linear')).toBeDefined();
    expect(page.getByText('Cálculo 1')).toBeDefined();
    expect(page.container.textContent).toMatch(
        /Programação.*Ocultar outras alternativas.*Alternativa 2.*Cálculo 1/
    );
    expect(page.queryByText('Alternativa 1')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    dom.testing.fireEvent.click(button);
    expect(page.queryByText('Álgebra Linear')).toBeNull();
});

test('agrupa só equivalências gerais recíprocas e diferencia as demais pelo código', async () => {
    const one = {
        ...subject,
        name: 'MESMO NOME',
        code: 'AAA0001',
        equivalences: [[{ code: 'BBB0002' }]]
    };
    const two = { ...one, code: 'BBB0002', equivalences: [[{ code: 'AAA0001' }]] };
    const three = {
        ...one,
        code: 'CCC0003',
        equivalences: null,
        specific_equivalences: [[{ code: 'AAA0001' }]]
    };
    const page = await renderDetails(
        {
            ...subject,
            equivalences: null,
            prerequisites: [[{ code: one.code, subject: one }], [{ code: two.code, subject: two }]]
        },
        undefined,
        [one, two, three]
    );
    expect([...page.container.querySelectorAll('ul > li')].map((item) => item.textContent)).toEqual(
        [
            'Mesmo Nome\u00a0·\u00a0AAA0001',
            'Mesmo Nome\u00a0·\u00a0BBB0002',
            'Mesmo Nome\u00a0·\u00a0AAA0001',
            'Mesmo Nome\u00a0·\u00a0CCC0003'
        ]
    );
});

test('lista as matérias que ela desbloqueia', async () => {
    const page = await renderDetails(flowSubject({ code: 'A', name: 'CÁLCULO 1' }), undefined, [
        subject,
        flowSubject({ code: 'D', name: 'CÁLCULO 2' })
    ]);
    expect(page.getByText('Desbloqueia')).toBeDefined();
    expect(page.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Estruturas de Dados 1',
        'Cálculo 2'
    ]);
});

test('usa o código do requisito quando o nome não está no catálogo', async () => {
    const page = await renderDetails(
        flowSubject({
            code: 'B',
            name: 'ESTRUTURAS DE DADOS 1',
            prerequisites: [['DESCONHECIDA']],
            corequisites: [],
            equivalences: null
        })
    );
    expect(page.queryByText('Pré-requisitos')).toBeTruthy();
    expect(page.queryByText('Correquisitos')).toBeNull();
    expect(page.queryByText('Equivalências')).toBeNull();
    expect(page.queryByText('Desbloqueia')).toBeNull();
    expect(page.container.textContent).toContain('DESCONHECIDA');
});

test('exibe o grupo conjunto dentro e fora da matriz e a alternativa separada', async () => {
    const page = await renderDetails(
        flowSubject({
            code: 'B',
            name: 'ESTRUTURAS DE DADOS 1',
            prerequisites: [['A', 'EXTERNA'], ['C']],
            equivalences: [['A'], ['C']],
            offered_equivalences: [['A']]
        })
    );
    expect(page.getByText('Programação')).toBeDefined();
    expect(page.getAllByText('Cálculo 1')).toHaveLength(2);
    expect(page.container.textContent).toContain('Álgebra Linear');
});

test('omite o estado acadêmico ao consultar uma matéria de outro curso', async () => {
    const page = await renderDetails(flowSubject({ code: 'A', name: 'CÁLCULO 1' }));
    expect(page.getByText('1º semestre')).toBeDefined();
    expect(page.container.textContent).not.toMatch(
        /Concluída|Em curso|Pendente|Atrasada|Histórico indisponível/
    );
});

test('visualizar turmas abre a busca pelo código da matéria sem herdar o filtro anterior', async () => {
    const page = await renderDetails();
    const link = page.getByRole('link', { name: 'Visualizar turmas' });
    dom.testing.fireEvent.click(link, { button: 0 });
    await dom.testing.waitFor(() => expect(page.router.state.location.pathname).toBe('/buscar'));
    expect(page.router.state.location.search).toEqual({ q: 'B', category: 'classrooms' });
    expect(page.queryByRole('link', { name: 'Visualizar turmas' })).toBeNull();
});
