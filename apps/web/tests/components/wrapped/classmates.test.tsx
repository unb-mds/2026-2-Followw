import { previewPersona, type Wrapped, type WrappedPerson } from '@followw/core/lib/wrapped.ts';
import { expect, test } from 'bun:test';

import { buildStories } from '#/components/wrapped/stories';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const person = (index: number): WrappedPerson => ({
    key: String(index),
    name: ['Ana da Silva', 'Caio de Souza', 'Lia Melo', 'João Santos', 'Rui Lima', 'Rita Alves'][
        index - 1
    ],
    photo: null,
    classrooms: 7 - index,
    hours: 0,
    subjects: []
});

const wrapped: Wrapped = {
    year: 2026,
    campusYear: null,
    firstName: 'Maria',
    photo: null,
    course: null,
    period: null,
    subjects: { count: 1, hours: 60, semesters: ['2026.2'] },
    attendance: null,
    leastLoved: [],
    mostLoved: null,
    professors: [],
    classmates: { total: 42, top: [1, 2, 3, 4, 5, 6].map(person) },
    grades: null,
    integralization: null,
    courseProgress: null,
    persona: previewPersona('constante'),
    unlockedPersonas: [previewPersona('constante')],
    badges: [],
    badgeClaimed: false
};

function renderClassmates(introFinished = false, total = 42) {
    const story = buildStories({ ...wrapped, classmates: { ...wrapped.classmates!, total } }).find(
        (item) => item.id === 'classmates'
    )!;
    return dom.testing.render(<>{story.render({ restart: () => {}, introFinished })}</>);
}

test('começa pelo total de colegas e chama para os parceiros de turma', () => {
    const page = renderClassmates();

    expect(page.container.textContent).toContain('42');
    expect(page.container.textContent).toContain('parceira de turma');
    expect(page.container.querySelector('ol')).toBeNull();
});

test('mostra o top 5 com nome e sobrenome após a introdução', () => {
    const page = renderClassmates(true);
    const items = page.container.querySelectorAll('ol li');

    expect(items).toHaveLength(5);
    expect(items[0].textContent).toContain('Ana Silva');
    expect(items[0].textContent).toContain('6 turmas em comum');
    expect(page.container.textContent).not.toContain('dividiu sala com');
});

test('o resumo mostra os três primeiros parceiros numerados com nome e sobrenome', () => {
    const story = buildStories(wrapped).find((item) => item.id === 'summary')!;
    const page = dom.testing.render(<>{story.render({ restart: () => {} })}</>);

    expect(page.getByText('Parceiros de turma')).toBeDefined();
    expect(page.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        '1 Ana Silva',
        '2 Caio Souza',
        '3 Lia Melo'
    ]);
    expect(page.queryByText('Menos gostou de ir')).toBeNull();
});
