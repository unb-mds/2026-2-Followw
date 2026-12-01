import { ApiError } from '@followw/core/queries/errors.ts';
import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, test } from 'bun:test';

import { completed, setupEvaluationTest } from './helpers';

const { dom, render, rate, send, toasted } = setupEvaluationTest();

test('falha ao salvar preserva as edições e não repete a gravação automaticamente', async () => {
    const { page, writes } = await render(questionnaire(), () => {
        throw new ApiError(502, 'Falha na conexão com o SIGAA.');
    });
    rate(page, 'Pergunta 1', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await toasted('error', 'Não foi possível salvar o rascunho')).toMatchObject({
        description: 'Falha na conexão com o SIGAA.'
    });
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(page.getByText('Alterações ainda não salvas')).toBeTruthy();
    expect(writes).toHaveLength(1);
});

for (const [status, detail] of [
    [409, 'Avaliação já respondida.'],
    [404, 'Avaliação indisponível para o discente.']
] as const) {
    for (const action of ['Salvar rascunho', 'Enviar avaliação']) {
        test(`${status} ao usar "${action}" relê o questionário para trocar de tela`, async () => {
            const run = await render(completed(), () => {
                throw new ApiError(status, detail);
            });
            const { page, writes } = run;
            rate(page, 'Pergunta 1', 10);
            if (action === 'Salvar rascunho')
                dom.testing.fireEvent.click(page.getByRole('button', { name: action }));
            else await send(page);
            await dom.testing.waitFor(() => expect(run.checks).toBe(1));
            expect(writes).toHaveLength(1);
        });
    }
}

test('envio incerto bloqueia nova gravação até consultar a situação no SIGAA', async () => {
    const run = await render(completed(), () => {
        throw new ApiError(502, 'Resultado do envio não confirmado.');
    });
    const { page, writes } = run;
    await send(page);
    const check = await page.findByRole('button', { name: 'Consultar situação no SIGAA' });
    expect(page.getByRole('button', { name: 'Enviar avaliação' }).hasAttribute('disabled')).toBe(
        true
    );
    expect(writes).toHaveLength(1);
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(check);
    });
    await dom.testing.waitFor(() =>
        expect(page.queryByText('Resultado do envio não confirmado.')).toBeNull()
    );
    expect(run.checks).toBe(1);
    expect(page.getByRole('button', { name: 'Enviar avaliação' }).hasAttribute('disabled')).toBe(
        false
    );
    expect(writes).toHaveLength(1);
});
