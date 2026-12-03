import { buildWrapped } from '@followw/core/lib/wrapped.ts';
import {
    classroom,
    frequency,
    lesson,
    presences,
    sources
} from '@followw/core/tests/lib/wrapped/helpers.ts';
import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { buildStories } from '#/components/wrapped/stories';

const ids = (wrapped: ReturnType<typeof buildWrapped>) =>
    buildStories(wrapped).map((story) => story.id);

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
        expect(ids(buildWrapped(sources()))).toEqual(['intro', 'empty']);
    });

    test('pula as histórias sem dados para contar', () => {
        expect(ids(buildWrapped(sources({ classrooms: [classroom('a')] })))).toEqual([
            'intro',
            'subjects',
            'persona',
            'summary'
        ]);
    });

    test('com faltas conta o dia mais difícil e as matérias menos queridas', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    ['a', frequency([...presences(5), lesson('2026-06-01', 'falta')])]
                ])
            })
        );

        expect(ids(wrapped)).toEqual(
            expect.arrayContaining(['attendance', 'weekday', 'least-loved', 'most-loved'])
        );
        expect(ids(wrapped)).not.toContain('perfect');
    });

    test('sem nenhuma falta celebra a presença perfeita', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([['a', frequency(presences(5))]])
            })
        );

        expect(ids(wrapped)).toContain('perfect');
        expect(ids(wrapped)).not.toContain('least-loved');
        expect(ids(wrapped)).not.toContain('weekday');
    });

    test('só o resumo espera o toque para seguir', () => {
        const stories = buildStories(buildWrapped(sources({ classrooms: [classroom('a')] })));

        expect(stories.filter((story) => story.duration == null).map((story) => story.id)).toEqual([
            'summary'
        ]);
    });

    test('todo story com conteúdo pode ser compartilhado, menos o resumo', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([['a', frequency(presences(5))]])
            })
        );

        expect(
            buildStories(wrapped)
                .filter((story) => story.shareAfter == null)
                .map((story) => story.id)
        ).toEqual(['summary']);
    });

    test('o resumo oferece compartilhar e baixar a imagem', async () => {
        const summary = buildStories(buildWrapped(sources({ classrooms: [classroom('a')] }))).find(
            (story) => story.id === 'summary'
        );
        const markup = await renderStory(summary?.render({ restart: () => {} }));

        expect(markup).toContain('Maria');
        expect(markup).toContain('Compartilhar imagem');
        expect(markup).toContain('Baixar PNG');
        expect(markup).toContain('Ver de novo');
    });
});
