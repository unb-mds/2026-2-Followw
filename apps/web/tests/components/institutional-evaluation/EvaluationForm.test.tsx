import { expect, test } from 'bun:test';

import { setupEvaluationTest } from './helpers';

const { dom, render } = setupEvaluationTest();

test('salva somente as edições e exige confirmação antes de enviar', async () => {
    const { page, writes } = await render();
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 1' }), { key: 'End' });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await page.findByText('Rascunho salvo no SIGAA')).toBeTruthy();
    expect(writes).toEqual([{ method: 'PATCH', body: { answers: { p_Ana_0: '10' } } }]);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    const dialog = await page.findByRole('alertdialog', { name: 'Enviar avaliação?' });
    expect(writes).toHaveLength(1);
    dom.testing.fireEvent.click(
        dom.testing.within(dialog).getByRole('button', { name: 'Confirmar envio' })
    );
    expect(await page.findByText('Avaliação enviada')).toBeTruthy();
    expect(page.getByRole('link', { name: 'Voltar às avaliações' }).getAttribute('href')).toBe(
        '/avaliacao-institucional?view=list'
    );
    expect(writes[1]).toEqual({ method: 'POST', body: { answers: {} } });
});

test('envia conjuntamente notas e comentários de docentes diferentes e o comentário geral', async () => {
    const { page, writes } = await render();
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 1' }), {
        key: 'Home'
    });
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Comentário para Ana' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(
        page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 2' })
    );
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Comentário para Bia' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    dom.testing.fireEvent.change(page.getByLabelText('Comentários gerais'), {
        target: { value: 'Comentário geral' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    const dialog = await page.findByRole('alertdialog');
    dom.testing.fireEvent.click(
        dom.testing.within(dialog).getByRole('button', { name: 'Confirmar envio' })
    );
    await page.findByText('Avaliação enviada');
    expect(writes).toEqual([
        {
            method: 'POST',
            body: {
                answers: {
                    p_Ana_0: '0',
                    obs_12: 'Comentário para Ana',
                    p_Bia_1: '-1',
                    obs_20: 'Comentário para Bia',
                    opcao_20: '20',
                    geral: 'Comentário geral'
                }
            }
        }
    ]);
});
