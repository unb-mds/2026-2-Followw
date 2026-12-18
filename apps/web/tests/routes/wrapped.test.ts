import { expect, test } from 'bun:test';

import { Route } from '#/routes/wrapped';

import { fakeQueryClient, runLoader } from '../helpers/route';

test('acesso direto ao Wrapped sem login redireciona para a home', async () => {
    const queryClient = fakeQueryClient(() => null);
    const error = await runLoader(Route, { context: { queryClient } }).catch(
        (reason: unknown) => reason
    );

    expect(error).toMatchObject({ options: { to: '/', replace: true } });
});

test('acesso direto ao Wrapped com login carrega a página', async () => {
    const queryClient = fakeQueryClient(() => ({ registration: '251000000' }));

    const result = await runLoader(Route, { context: { queryClient } });

    expect(result).toBeUndefined();
});
