import { expect, test } from 'bun:test';

import { Route } from '#/routes/_app/avaliacao-institucional';

import { fakeQueryClient, runLoader } from '../helpers/route';

const open = { response_starts_on: '2000-01-01', response_ends_on: '2999-12-31', answered: false };

function loadEvaluations(
    ids: readonly number[],
    view?: 'list',
    overrides: Partial<typeof open> = {}
) {
    return runLoader(Route, {
        context: {
            queryClient: fakeQueryClient((key) =>
                key[1] === '/me'
                    ? { registration: '251000000' }
                    : ids.map((sigaa_id) => ({ sigaa_id, ...open, ...overrides }))
            )
        },
        location: { href: '/avaliacao-institucional' },
        deps: { view }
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

test('exibe a lista ao voltar do questionário mesmo com uma única avaliação', async () => {
    expect(await loadEvaluations([7], 'list')).toBeUndefined();
});

test.each([
    { name: 'respondida', overrides: { answered: true } },
    { name: 'com o período encerrado', overrides: { response_ends_on: '2000-02-01' } },
    { name: 'com o período ainda não iniciado', overrides: { response_starts_on: '2999-01-01' } }
])('não abre direto uma única avaliação $name', async ({ overrides }) => {
    expect(await loadEvaluations([7], undefined, overrides)).toBeUndefined();
});

test.each([{ ids: [] }, { ids: [7, 8] }])('exibe a lista para %p', async ({ ids }) => {
    expect(await loadEvaluations(ids)).toBeUndefined();
});
