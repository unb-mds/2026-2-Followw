import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { Route } from '#/routes/_app/avaliacao-institucional';
import { Route as QuestionnaireRoute } from '#/routes/_app/avaliacao-institucional_.$id';

import { fakeQueryClient, runLoader } from '../helpers/route';

const open = { response_starts_on: '2000-01-01', response_ends_on: '2999-12-31', answered: false };

function loadEvaluations(ids: readonly number[], overrides: Partial<typeof open> = {}) {
    return runLoader(Route, {
        context: {
            queryClient: fakeQueryClient((key) =>
                key[1] === '/me'
                    ? { registration: '251000000' }
                    : ids.map((sigaa_id) => ({ sigaa_id, ...open, ...overrides }))
            )
        },
        location: { href: '/avaliacao-institucional' }
    });
}

test('abre direto o questionário quando há uma única avaliação disponível', async () => {
    expect(await loadEvaluations([7]).catch((error: unknown) => error)).toMatchObject({
        options: {
            to: '/avaliacao-institucional/$id',
            params: { id: 7 },
            replace: true
        }
    });
});

test.each([
    { name: 'respondida', overrides: { answered: true } },
    { name: 'com o período encerrado', overrides: { response_ends_on: '2000-02-01' } },
    { name: 'com o período ainda não iniciado', overrides: { response_starts_on: '2999-01-01' } }
])('não abre direto uma única avaliação $name', async ({ overrides }) => {
    expect(await loadEvaluations([7], overrides)).toBeUndefined();
});

test.each([{ ids: [] }, { ids: [7, 8] }])('exibe a lista para %p', async ({ ids }) => {
    expect(await loadEvaluations(ids)).toBeUndefined();
});

test('abre a confirmação sem consultar o questionário quando a lista já indica resposta', async () => {
    const queries: unknown[] = [];
    const queryClient = fakeQueryClient((key) => {
        queries.push(key[1]);
        if (key[1] === '/me') return { registration: '251000000' };
        throw new Error('Não deve consultar o questionário respondido');
    });
    const cache = new QueryClient();
    cache.setQueryData(evaluationsQueryOptions.queryKey, [
        {
            sigaa_id: 7,
            semester: '2026.2',
            title: 'Avaliação docente',
            respondent_profile: null,
            distance_learning: false,
            ...open,
            answered: true
        }
    ]);
    queryClient.getQueryData = cache.getQueryData.bind(cache);
    await runLoader(QuestionnaireRoute, {
        context: { queryClient },
        location: { href: '/avaliacao-institucional/7' },
        params: { id: 7 }
    });
    expect(queries).not.toContain('/me/institutional-evaluations/{evaluation_id}');
    cache.clear();
});
