import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, spyOn, test } from 'bun:test';

import { controlValue, setupEvaluationTest } from './helpers';

const { dom, render } = setupEvaluationTest();

test('não atribui notas ao abrir e distingue zero, N/A e limpar resposta', async () => {
    const { page, writes } = await render();
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
    expect(page.getByRole('button', { name: 'Salvar rascunho' }).hasAttribute('disabled')).toBe(
        true
    );
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem resposta');
    dom.testing.fireEvent.keyDown(slider, { key: 'Home' });
    expect(page.getByText('Nota 0')).toBeTruthy();
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    const na = page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 1' });
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(na);
    });
    expect(na.getAttribute('aria-pressed')).toBe('true');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    dom.testing.fireEvent.keyDown(slider, { key: 'End' });
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(na.getAttribute('aria-pressed')).toBe('false');
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(
            page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' })
        );
    });
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
    expect(writes).toEqual([]);
    expect(page.queryByText('Orientações do SIGAA')).toBeNull();
    expect(page.getByText('Algoritmos')).toBeTruthy();
});

test('mantém respostas ao navegar livremente e retorna ao docente selecionado no resumo', async () => {
    const { page, writes } = await render();
    expect(page.getByRole('button', { name: 'Docente anterior' }).hasAttribute('disabled')).toBe(
        true
    );
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 1' }), { key: 'End' });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(document.activeElement?.getAttribute('aria-label')).toContain('Bia');
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 2' }), {
        key: 'Home'
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    const summary = page.getByRole('button', { name: /FGA0002.*Bia.*1\/9/ });
    dom.testing.fireEvent.click(summary);
    expect(page.getByRole('heading', { name: 'Bia' })).toBeTruthy();
    expect(page.getByText('Nota 0')).toBeTruthy();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Docente anterior' }));
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(writes).toEqual([]);
});

test('oculta comentário nos outros docentes e apagar libera o campo para um novo destinatário', async () => {
    const { page, writes } = await render();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Sobre Bia' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(page.queryByLabelText('Comentário opcional')).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Docente anterior' }));
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Sobre Bia');
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: '' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Sobre Carlos' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await page.findByText('Rascunho salvo no SIGAA');
    expect(writes[0]?.body.answers).toEqual({ obs_20: 'Sobre Carlos', opcao_20: '21' });
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Sobre Carlos');
});

test('preserva comentário herdado sem destinatário no resumo até uma escolha explícita', async () => {
    const data = questionnaire();
    data.comments[1].text = 'Texto herdado';
    const { page, writes } = await render(data);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(page.queryByLabelText('Comentário opcional')).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(page.queryByLabelText('Comentário opcional')).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    expect(controlValue(page.getByLabelText('FGA0002 - Bia, Carlos'))).toBe('Texto herdado');
    dom.testing.fireEvent.click(
        page.getByRole('combobox', { name: 'Docente referente ao comentário' })
    );
    const option = await page.findByRole('option', { name: 'Carlos' });
    dom.testing.fireEvent.pointerDown(option, { pointerType: 'mouse' });
    dom.testing.fireEvent.click(option);
    dom.testing.fireEvent.click(page.getByRole('button', { name: /FGA0002.*Carlos/ }));
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Texto herdado');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await page.findByText('Rascunho salvo no SIGAA');
    expect(writes[0]?.body.answers).toEqual({ opcao_20: '21' });
});

test('mantém opções diferentes da escala prevista em um controle de seleção', async () => {
    const data = questionnaire();
    data.targets[0].questions[0].choices = [
        { value: 's', label: 'Sim' },
        { value: 'n', label: 'Não' }
    ];
    const { page, writes } = await render(data);
    expect(page.queryByRole('slider', { name: 'Pergunta 1' })).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('combobox', { name: 'Pergunta 1' }));
    const option = await page.findByRole('option', { name: 'Sim' });
    dom.testing.fireEvent.pointerDown(option, { pointerType: 'mouse' });
    dom.testing.fireEvent.click(option);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await page.findByText('Rascunho salvo no SIGAA');
    expect(writes[0]?.body.answers).toEqual({ p_Ana_0: 's' });
});

test('avançar volta ao topo e o resumo não entra na contagem de docentes', async () => {
    const { page } = await render();
    const scroll = spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
        expect(page.getByText('Docente 1 de 3')).toBeTruthy();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
        expect(scroll).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
        expect(page.getByText('Docente 2 de 3')).toBeTruthy();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
        expect(page.getByText('Docente 3 de 3')).toBeTruthy();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
        expect(page.getByText('Resumo')).toBeTruthy();
        expect(page.queryByText('Docente 4 de 4')).toBeNull();
        expect(page.queryByText('Revisão e comentário geral')).toBeNull();
        expect(page.getByRole('heading', { name: 'Resumo da avaliação' })).toBeTruthy();
    } finally {
        scroll.mockRestore();
    }
});
