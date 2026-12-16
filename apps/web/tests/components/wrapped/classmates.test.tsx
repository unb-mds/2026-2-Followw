import type { Wrapped, WrappedPerson } from '@followw/core/lib/wrapped.ts';

import { expect, test } from 'bun:test';

import { buildStories } from '#/components/wrapped/stories';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const person = (index: number): WrappedPerson => ({
    key: String(index),
    name: `Pessoa ${index} da Silva`,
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
    subjects: { count: 1, hours: 60, semesters: ['2026.2'], units: [] },
    attendance: null,
    leastLoved: [],
    mostLoved: null,
    professors: [],
    classmates: { total: 42, top: [1, 2, 3, 4, 5, 6].map(person) },
    posts: null,
    grades: null,
    courseProgress: null,
    persona: { key: 'constante', title: 'Ritmo Constante', description: 'Sem alarde.' }
};

function renderClassmates() {
    const story = buildStories(wrapped).find((item) => item.id === 'classmates')!;
    return dom.testing.render(<>{story.render({ restart: () => {} })}</>);
}

test('começa pelo total de colegas e chama para os parceiros de turma', () => {
    const page = renderClassmates();

    expect(page.container.textContent).toContain('42');
    expect(page.container.textContent).toContain('parceira de turma');
    expect(page.container.querySelector('ol')).toBeNull();
});

test('depois troca para o top 5 em lista, na ordem da API', async () => {
    const page = renderClassmates();

    // a primeira cena fica uns 4 s na tela, como num vídeo
    const items = await dom.testing.waitFor(
        () => {
            const list = page.container.querySelectorAll('ol li');
            expect(list).toHaveLength(5);
            return list;
        },
        { timeout: 7000 }
    );
    expect(items[0].textContent).toContain('Pessoa Silva');
    expect(items[0].textContent).toContain('6 turmas em comum');
    expect(page.container.textContent).not.toContain('Você dividiu sala com');
}, 10_000);
