import { expect, test } from 'bun:test';

import { completed, setupEvaluationTest } from './helpers';

const { dom, render, rate, toggleNotApplicable, send, saved } = setupEvaluationTest();

test('salva somente as edições e envia após confirmar', async () => {
    const { page, writes } = await render(completed());
    rate(page, 'Pergunta 1', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(writes).toEqual([{ method: 'PATCH', body: { answers: { p_Ana_0: '10' } } }]);
    await send(page);
    expect(await page.findByText('Avaliação enviada')).toBeTruthy();
    expect(page.getByRole('link', { name: 'Voltar às avaliações' }).getAttribute('href')).toBe(
        '/avaliacao-institucional?view=list'
    );
    expect(writes[1]).toEqual({ method: 'POST', body: { answers: {} } });
});

test('pede confirmação avisando que a avaliação não poderá ser editada e permite cancelar', async () => {
    const { page, writes } = await render(completed());
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
    const dialog = await page.findByRole('alertdialog');
    expect(dialog.textContent).toContain('não poderá mais ser editada');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Cancelar' }));
    expect(writes).toEqual([]);
    expect(page.queryByText('Avaliação enviada')).toBeNull();
});

test('envio fica desabilitado enquanto houver pergunta sem resposta', async () => {
    const { page, writes } = await render(completed());
    const sendButton = page.getByRole('button', { name: 'Enviar avaliação' });
    expect(sendButton.hasAttribute('disabled')).toBe(false);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' }));
    expect(page.getByText('26 de 27 respostas')).toBeTruthy();
    expect(sendButton.hasAttribute('disabled')).toBe(true);
    dom.testing.fireEvent.click(sendButton);
    expect(writes).toHaveLength(0);
    rate(page, 'Pergunta 1', 8);
    expect(sendButton.hasAttribute('disabled')).toBe(false);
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
    await send(page);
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

test('confirmar a saída libera a navegação interna', async () => {
    const { page, router } = await render(completed());
    rate(page, 'Pergunta 1', 10);
    await dom.testing.act(async () => {
        router.history.push('/outra');
    });
    await page.findByRole('alertdialog');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Sair' }));
    await dom.testing.waitFor(() => expect(router.history.location.pathname).toBe('/outra'));
});

test('navega sem confirmação quando não há alterações pendentes', async () => {
    const { page, router } = await render(completed());
    await dom.testing.act(async () => {
        router.history.push('/outra');
    });
    expect(page.queryByRole('alertdialog')).toBeNull();
    await dom.testing.waitFor(() => expect(router.history.location.pathname).toBe('/outra'));
});

test('não pede confirmação depois de enviar a avaliação', async () => {
    const { page } = await render(completed());
    rate(page, 'Pergunta 1', 10);
    await send(page);
    await page.findByText('Avaliação enviada');
    expect(leave()).toBe(false);
});

test('o header mostra uma barra fina com o andamento das respostas', async () => {
    const { page } = await render();
    const bar = page.getByRole('progressbar', { name: 'Progresso da avaliação' });
    expect(bar.closest('header')).toBeTruthy();
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    rate(page, 'Pergunta 1', 5);
    expect(bar.getAttribute('aria-valuenow')).toBe(String((1 / 27) * 100));
});

test('a barra do header fica cheia com tudo respondido e some após enviar', async () => {
    const { page } = await render(completed());
    expect(page.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    await send(page);
    await page.findByText('Avaliação enviada');
    await dom.testing.waitFor(() => expect(page.queryByRole('progressbar')).toBeNull());
});
