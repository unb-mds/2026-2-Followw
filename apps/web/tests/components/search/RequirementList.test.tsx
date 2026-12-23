import type { CatalogSubject, Requirements } from '@followw/core/queries/subjects.ts';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterContextProvider,
    createRootRoute,
    createRouter,
    createMemoryHistory
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import { RequirementList } from '#/components/search/RequirementList';
import { TurmaDetails } from '#/components/search/TurmaDetails';

import { useDom } from '../../helpers/dom';
import { renderWithRouter } from '../../helpers/router';

const requirements: Requirements = [
    [{ code: 'OLD', subject: { code: 'OLD', name: 'Nome antigo' } }],
    [{ code: 'CURRENT', subject: { code: 'CURRENT', name: 'Nome atual' } }]
];

const renderDetails = (subject: Partial<CatalogSubject>) =>
    renderWithRouter(
        <QueryClientProvider client={new QueryClient()}>
            <TurmaDetails
                subject={{ code: 'TARGET', name: 'Disciplina', classrooms: [], ...subject }}
                classroom={{ number: '01', semester: '2026.2', professors: [] }}
            />
        </QueryClientProvider>
    );

test.each(['prerequisites', 'corequisites'] as const)(
    '%s exibe só as alternativas com oferta informadas pela API',
    (field) => {
        const markup = renderDetails({
            [field]: requirements,
            [`offered_${field}`]: [requirements[1]]
        });
        expect(markup).toContain('Nome atual');
        expect(markup).not.toContain('Nome antigo');
        expect(markup).not.toContain('Alternativa 1');
        expect(markup.includes('Ver outras alternativas')).toBe(field === 'prerequisites');
    }
);

test('preserva o grupo inteiro de FGA0083 sem oferta recente', () => {
    const codes = ['MAT0031', 'FGA0147', 'FGA0157'];
    const markup = renderDetails({
        code: 'FGA0083',
        prerequisites: [codes.map((code) => ({ code }))],
        offered_prerequisites: []
    });
    for (const code of codes) expect(markup).toContain(code);
    expect(markup).not.toContain('Ver outras alternativas');
});

test('oculta correquisitos sem alternativa com oferta', () => {
    const markup = renderDetails({ corequisites: requirements, offered_corequisites: [] });
    expect(markup).not.toContain('Nome antigo');
    expect(markup).not.toContain('Nome atual');
    expect(markup).not.toContain('Correquisitos');
});

test.each(['prerequisites', 'corequisites'] as const)(
    '%s preserva todas as alternativas e as matérias exigidas em conjunto',
    (field) => {
        const markup = renderDetails({
            [field]: [requirements[0], [...requirements[1], { code: 'SEM_OFERTA', subject: null }]]
        });
        expect(markup).toContain('Nome antigo');
        expect(markup).toContain('Nome atual');
        expect(markup).toContain('SEM_OFERTA');
        expect(markup).toContain('Uma alternativa completa é suficiente.');
        expect(markup).toContain('Alternativa 2 · Todas as disciplinas deste grupo');
    }
);

test('não agrupa códigos com nomes iguais e preserva combinações completas', () => {
    const markup = renderWithRouter(
        <RequirementList
            requirements={[
                [{ code: 'A', subject: { code: 'A', name: 'Mesmo nome' } }, { code: 'C' }],
                [{ code: 'B', subject: { code: 'B', name: 'Mesmo nome' } }]
            ]}
        />
    );
    expect(markup.match(/Mesmo nome/g)).toHaveLength(2);
    expect(markup).toContain('Alternativa 1 · Todas as disciplinas deste grupo');
    expect(markup).toContain('Alternativa 2');
    expect(markup).not.toContain('Códigos aceitos:');
});

test('agrupa equivalentes recíprocas nas duas listas sem criar uma alternativa extra', () => {
    const a = { code: 'FCE0206', name: 'Epidemiologia', same_name_equivalents: ['DSC0095'] };
    const b = { code: 'DSC0095', name: 'Epidemiologia', same_name_equivalents: ['FCE0206'] };
    const markup = renderDetails({
        prerequisites: [[{ code: a.code, subject: a }], [{ code: b.code, subject: b }]],
        offered_prerequisites: [[{ code: b.code, subject: b }]],
        unlocks: [a, b]
    });
    expect(markup.match(/Epidemiologia/g)).toHaveLength(2);
    expect(markup).toContain('href="/buscar?q=DSC0095"');
    expect(markup).not.toContain('Ver outras alternativas');
    expect(markup).not.toContain('2 matérias');
});

test('equivalência de uma matéria não elimina as outras exigências de cada alternativa', () => {
    const a = { code: 'AAA0001', name: 'Mesmo nome', same_name_equivalents: ['BBB0002'] };
    const b = { code: 'BBB0002', name: 'Mesmo nome', same_name_equivalents: ['AAA0001'] };
    const markup = renderDetails({
        prerequisites: [
            [{ code: a.code, subject: a }, { code: 'MAT0001' }],
            [{ code: b.code, subject: b }, { code: 'MAT0002' }]
        ]
    });
    expect(markup).toContain('3 matérias');
    expect(markup).toContain('Alternativa 2');
    expect(markup).toContain('MAT0001');
    expect(markup).toContain('MAT0002');
});

test('distingue homônimas pelo código sem esconder matérias exigidas em conjunto', () => {
    const a = { code: 'ENE0181', name: 'Eletrônica 1' };
    const b = { code: 'ENE0302', name: 'Eletrônica 1' };
    const markup = renderDetails({
        prerequisites: [
            [
                { code: a.code, subject: a },
                { code: b.code, subject: b }
            ]
        ],
        unlocks: [a, b]
    });
    for (const item of [a, b]) {
        expect(markup.split(`Eletrônica 1\u00a0·\u00a0${item.code}`)).toHaveLength(3);
    }
    expect(markup).toContain('Todas as disciplinas abaixo são necessárias.');
});

test('equivalências exibem apenas a seleção com oferta informada pela API', () => {
    const markup = renderDetails({
        equivalences: requirements,
        offered_equivalences: [requirements[1]]
    });
    expect(markup).toContain('Equivalências');
    expect(markup).not.toContain('Nome antigo');
    expect(markup).toContain('Nome atual');
});

test('oculta a seção de equivalências quando nenhuma alternativa tem turmas', () => {
    const markup = renderDetails({ equivalences: requirements, offered_equivalences: [] });
    expect(markup).not.toContain('Equivalências');
    expect(markup).not.toContain('Nome antigo');
    expect(markup).not.toContain('Nome atual');
});

const dom = useDom();
test('mostra e esconde só as outras alternativas, sem mexer na lista que já aparece', () => {
    const groups = ['APC', 'ICC', 'CB'].map((code) => [{ code: 'MAT0031' }, { code }]);
    const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
    const page = dom.testing.render(
        <RouterContextProvider router={router}>
            <QueryClientProvider client={new QueryClient()}>
                <TurmaDetails
                    subject={{
                        code: 'FGA',
                        name: 'SINAIS E SISTEMAS PARA ENGENHARIA',
                        classrooms: [],
                        prerequisites: groups,
                        offered_prerequisites: groups.slice(0, 2)
                    }}
                    classroom={{ number: '01', semester: '2026.2', professors: [] }}
                />
            </QueryClientProvider>
        </RouterContextProvider>
    );
    const details = page.getByText('3 matérias').closest('details')!;
    const before = details.outerHTML;
    dom.testing.fireEvent.click(page.getByText('Ver outras alternativas'));
    expect(details.outerHTML).toBe(before);
    const other = page.getByText('Alternativa 3 · Todas as disciplinas deste grupo');
    expect(details.contains(other)).toBe(false);
    expect(other.parentElement!.textContent).toContain('CB');
    const button = page.getByText('Ocultar outras alternativas');
    expect(button.compareDocumentPosition(other)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    dom.testing.fireEvent.click(button);
    expect(page.queryByText(/^Alternativa 3/)).toBeNull();
    expect(details.outerHTML).toBe(before);
    page.unmount();
});
