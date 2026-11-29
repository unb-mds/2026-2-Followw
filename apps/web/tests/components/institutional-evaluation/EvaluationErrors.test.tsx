import { ApiError } from '@followw/core/queries/errors.ts';
import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, test } from 'bun:test';

import { setupEvaluationTest } from './helpers';

const { dom, render } = setupEvaluationTest();

test('cancelar a confirmação de envio não grava nenhuma resposta', async () => {
    const { page, writes } = await render();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    const dialog = await page.findByRole('alertdialog');
    dom.testing.fireEvent.click(
        dom.testing.within(dialog).getByRole('button', { name: 'Continuar editando' })
    );
    expect(writes).toHaveLength(0);
    expect(page.getAllByRole('slider')).toHaveLength(9);
});

test('falha ao salvar preserva as edições e não repete a gravação automaticamente', async () => {
    const { page, writes } = await render(questionnaire(), () => {
        throw new ApiError(502, 'Falha na conexão com o SIGAA.');
    });
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 1' }), { key: 'End' });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await page.findByRole('alert')).toHaveProperty(
        'textContent',
        'Falha na conexão com o SIGAA.'
    );
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(page.getByText('Alterações ainda não salvas')).toBeTruthy();
    expect(writes).toHaveLength(1);
});

test('envio incerto bloqueia nova gravação até consultar a situação no SIGAA', async () => {
    const run = await render(questionnaire(), () => {
        throw new ApiError(502, 'Resultado do envio não confirmado.');
    });
    const { page, writes } = run;
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    const dialog = await page.findByRole('alertdialog');
    dom.testing.fireEvent.click(
        dom.testing.within(dialog).getByRole('button', { name: 'Confirmar envio' })
    );
    const check = await page.findByRole('button', { name: 'Consultar situação no SIGAA' });
    expect(page.getByRole('button', { name: 'Enviar avaliação' }).hasAttribute('disabled')).toBe(
        true
    );
    expect(writes).toHaveLength(1);
    await dom.testing.waitFor(() => expect(dialog.isConnected).toBe(false));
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
