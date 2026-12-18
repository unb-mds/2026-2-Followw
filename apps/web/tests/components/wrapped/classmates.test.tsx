import { previewPersona, type Wrapped, type WrappedPerson } from '@followw/core/lib/wrapped.ts';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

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

function storyOf(id: 'classmates-count' | 'classmates', total = 42) {
    return buildStories({ ...wrapped, classmates: { ...wrapped.classmates!, total } }).find(
        (item) => item.id === id
    )!;
}

test('a contagem de colegas fica em um story próprio, sem compartilhar e com convite para deslizar', () => {
    const story = storyOf('classmates-count');
    const page = dom.testing.render(<>{story.render({ restart: () => {} })}</>);

    expect(story.shareDisabled).toBe(true);
    expect(story.scrollHint).toBe(true);
    expect(page.container.textContent).toContain('42');
    expect(page.container.textContent).toContain('parceira de verdade');
    expect(page.container.querySelector('ol')).toBeNull();
});

test('a lista de parceiros fica no story seguinte, compartilhável e com o top 5', () => {
    const story = storyOf('classmates');
    const page = dom.testing.render(<>{story.render({ restart: () => {} })}</>);
    const items = page.container.querySelectorAll('ol li');

    expect(story.shareAfter).toBeGreaterThan(0);
    expect(story.shareDisabled).toBeFalsy();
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

test('a abertura antecipa as fotos do perfil, dos professores e apenas dos cinco colegas exibidos', () => {
    const top = [1, 2, 3, 4, 5, 6].map(person);
    for (const item of top) item.photo = `/colega-${item.key}`;
    const [intro] = buildStories({
        ...wrapped,
        photo: '/perfil',
        professors: [{ ...person(1), photo: 'https://example.org/docente' }, person(2)],
        classmates: { total: 42, top }
    });
    const html = renderToStaticMarkup(<>{intro.render({ restart: () => {} })}</>);
    const doc = new window.DOMParser().parseFromString(html, 'text/html');
    const links = doc.querySelectorAll('link[rel="preload"][as="image"]');
    expect(Array.from(links, (link) => link.getAttribute('href'))).toEqual(
        expect.arrayContaining([
            '/perfil',
            '/imagem?url=https%3A%2F%2Fexample.org%2Fdocente',
            '/colega-1',
            '/colega-5'
        ])
    );
    expect(html).not.toContain('/colega-6');
});
