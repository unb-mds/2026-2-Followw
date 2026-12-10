import type { CatalogSubject, Requirements } from '@followw/core/queries/subjects.ts';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { RequirementList } from '#/components/search/RequirementList';
import { TurmaDetails } from '#/components/search/TurmaDetails';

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
    }
);

test.each(['prerequisites', 'corequisites'] as const)(
    '%s sem alternativa com oferta não exibe a seção',
    (field) => {
        const markup = renderDetails({ [field]: requirements, [`offered_${field}`]: [] });
        expect(markup).not.toContain('Nome antigo');
        expect(markup).not.toContain('Nome atual');
        expect(markup).not.toContain(
            field === 'prerequisites' ? 'Pré-requisitos' : 'Correquisitos'
        );
    }
);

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
