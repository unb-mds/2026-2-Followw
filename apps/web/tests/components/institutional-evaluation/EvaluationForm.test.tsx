import { expect, test } from 'bun:test';

import { completed, setupEvaluationTest } from './helpers';

const { dom, render, rate, toggleNotApplicable, saved } = setupEvaluationTest();

test('salva somente as edições e envia sem pedir confirmação', async () => {
    const { page, writes } = await render(completed());
    rate(page, 'Pergunta 1', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(writes).toEqual([{ method: 'PATCH', body: { answers: { p_Ana_0: '10' } } }]);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    expect(await page.findByText('Avaliação enviada')).toBeTruthy();
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(page.getByRole('link', { name: 'Voltar às avaliações' }).getAttribute('href')).toBe(
        '/avaliacao-institucional?view=list'
    );
    expect(writes[1]).toEqual({ method: 'POST', body: { answers: {} } });
});

test('envio fica desabilitado enquanto houver pergunta sem resposta', async () => {
    const { page, writes } = await render(completed());
    const send = page.getByRole('button', { name: 'Enviar avaliação' });
    expect(send.hasAttribute('disabled')).toBe(false);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' }));
    expect(page.getByText('26 de 27 respostas')).toBeTruthy();
    expect(send.hasAttribute('disabled')).toBe(true);
    dom.testing.fireEvent.click(send);
    expect(writes).toHaveLength(0);
    rate(page, 'Pergunta 1', 8);
    expect(send.hasAttribute('disabled')).toBe(false);
});

test('N/A conta como resposta para liberar o envio', async () => {
    const { page } = await render();
    expect(page.getByRole('button', { name: 'Enviar avaliação' }).hasAttribute('disabled')).toBe(
        true
    );
    const data = completed();
    data.targets[0].questions[0].answer = '-1';
    const { page: other } = await render(data);
    expect(other.getByText('27 de 27 respostas')).toBeTruthy();
});

test('envia conjuntamente notas e comentários de docentes diferentes e o comentário geral', async () => {
    const { page, writes } = await render(completed());
    rate(page, 'Pergunta 1', 0);
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Comentário para Ana' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    toggleNotApplicable(page, 'Pergunta 2');
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Comentário para Bia' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    dom.testing.fireEvent.change(page.getByLabelText('Comentários gerais'), {
        target: { value: 'Comentário geral' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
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
                    geral: 'Comentário geral'
                }
            }
        }
    ]);
});

function leave() {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
}

test('pede confirmação ao sair do navegador só enquanto há alterações não salvas', async () => {
    const { page } = await render(completed());
    expect(leave()).toBe(false);
    rate(page, 'Pergunta 1', 10);
    expect(leave()).toBe(true);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(leave()).toBe(false);
});

test('não pede confirmação depois de enviar a avaliação', async () => {
    const { page } = await render(completed());
    rate(page, 'Pergunta 1', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    await page.findByText('Avaliação enviada');
    expect(leave()).toBe(false);
});
