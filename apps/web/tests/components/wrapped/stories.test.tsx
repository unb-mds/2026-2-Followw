import type { Wrapped, WrappedSubject } from '@followw/core/lib/wrapped.ts';

import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { buildStories } from '#/components/wrapped/stories';

const EMPTY: Wrapped = {
    year: 2026,
    firstName: 'Maria',
    photo: null,
    course: 'Engenharia de Software',
    subjects: { count: 0, hours: 0, semesters: [], units: [] },
    attendance: null,
    leastLoved: [],
    mostLoved: null,
    professors: [],
    classmates: null,
    posts: null,
    grades: null,
    persona: { key: 'constante', title: 'Ritmo Constante', description: 'Sem alarde.' }
};

const ONE_SUBJECT: Wrapped = {
    ...EMPTY,
    subjects: { count: 1, hours: 60, semesters: ['2026.2'], units: [{ name: 'FCTE', count: 1 }] }
};

const subject = (absences: number): WrappedSubject => ({
    id: 'a',
    code: 'A1',
    name: 'Disciplina A1',
    presences: 5,
    absences,
    absenceRate: absences / (5 + absences)
});

function attending(absences: number): Wrapped {
    return {
        ...ONE_SUBJECT,
        attendance: {
            lessons: 5 + absences,
            presences: 5,
            absences,
            cancelled: 0,
            hours: 10,
            percentage: Math.round(500 / (5 + absences)),
            morning: 0,
            night: 0,
            longestStreak: 5,
            weekdays: [1, 2, 3, 4, 5, 6].map((weekday) => ({
                weekday,
                presences: 1,
                absences: weekday === 1 ? absences : 0
            })),
            toughestWeekday: absences ? 1 : null
        },
        leastLoved: absences ? [subject(absences)] : [],
        mostLoved: subject(absences)
    };
}

const ids = (wrapped: Wrapped) => buildStories(wrapped).map((story) => story.id);

async function renderStory(node: React.ReactNode) {
    const router = createRouter({
        routeTree: createRootRoute({ component: () => node }),
        history: createMemoryHistory({ initialEntries: ['/wrapped'] })
    });
    await router.load();
    return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe('histórias do Wrapped', () => {
    test('sem turmas no ano mostra só a abertura e o aviso', () => {
        expect(ids(EMPTY)).toEqual(['intro', 'empty']);
    });

    test('pula as histórias sem dados para contar', () => {
        expect(ids(ONE_SUBJECT)).toEqual(['intro', 'subjects', 'persona', 'summary']);
    });

    test('com faltas conta o dia mais difícil e as matérias menos queridas', () => {
        const wrapped = attending(1);

        expect(ids(wrapped)).toEqual(
            expect.arrayContaining(['attendance', 'weekday', 'least-loved', 'most-loved'])
        );
        expect(ids(wrapped)).not.toContain('perfect');
    });

    test('sem nenhuma falta celebra a presença perfeita', () => {
        const wrapped = attending(0);

        expect(ids(wrapped)).toContain('perfect');
        expect(ids(wrapped)).not.toContain('least-loved');
        expect(ids(wrapped)).not.toContain('weekday');
    });

    test('só o resumo espera o toque para seguir', () => {
        const stories = buildStories(ONE_SUBJECT);

        expect(stories.filter((story) => story.duration == null).map((story) => story.id)).toEqual([
            'summary'
        ]);
    });

    test('todo story com conteúdo pode ser compartilhado, menos o resumo', () => {
        const wrapped = attending(0);

        expect(
            buildStories(wrapped)
                .filter((story) => story.shareAfter == null)
                .map((story) => story.id)
        ).toEqual(['summary']);
    });

    test('o resumo oferece compartilhar e baixar a imagem', async () => {
        const summary = buildStories(ONE_SUBJECT).find((story) => story.id === 'summary');
        const markup = await renderStory(summary?.render({ restart: () => {} }));

        expect(markup).toContain('Maria');
        expect(markup).toContain('Compartilhar imagem');
        expect(markup).toContain('Baixar PNG');
        expect(markup).toContain('Ver de novo');
    });
});
