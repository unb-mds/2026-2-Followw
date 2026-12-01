import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, spyOn, test } from 'bun:test';

import { controlValue, setupEvaluationTest } from './helpers';

const { dom, render, rate, toggleNotApplicable, saved } = setupEvaluationTest();

test('não atribui notas ao abrir e distingue zero, N/A e limpar resposta', async () => {
    const { page, writes } = await render();
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
    expect(page.getByRole('button', { name: 'Salvar rascunho' }).hasAttribute('disabled')).toBe(
        true
    );
    expect(page.getByRole('slider', { name: 'Pergunta 1' }).getAttribute('aria-valuetext')).toBe(
        'Sem resposta'
    );
    rate(page, 'Pergunta 1', 0);
    expect(page.getByText('Nota 0')).toBeTruthy();
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    const na = page.getByRole('checkbox', { name: 'Não se aplica: Pergunta 1' });
    await dom.testing.act(async () => {
        toggleNotApplicable(page, 'Pergunta 1');
    });
    expect(na.getAttribute('aria-checked')).toBe('true');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    toggleNotApplicable(page, 'Pergunta 1');
    expect(page.getByText('Nota 0')).toBeTruthy();
    rate(page, 'Pergunta 1', 10);
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(na.getAttribute('aria-checked')).toBe('false');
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
    rate(page, 'Pergunta 1', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(document.activeElement?.getAttribute('aria-label')).toContain('Bia');
    rate(page, 'Pergunta 2', 0);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    dom.testing.fireEvent.click(
        page.getByRole('button', { name: /Bia.*Estruturas de Dados.*1\/9/ })
    );
    dom.testing.fireEvent.click(
        page.getByRole('button', { name: /Editar respostas: Estruturas de Dados.*Bia/ })
    );
    expect(page.getByRole('heading', { name: 'Bia' })).toBeTruthy();
    expect(page.getByText('Nota 0')).toBeTruthy();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Docente anterior' }));
    expect(page.getByText('Nota 10')).toBeTruthy();
    expect(writes).toEqual([]);
});

test('compartilha o comentário da turma entre os docentes e avisa isso', async () => {
    const { page, writes } = await render();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(
        page.getByText('Este comentário será compartilhado para todos os docentes da turma.')
    ).toBeTruthy();
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Sobre a turma' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Sobre a turma');
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: 'Sobre a turma, editado' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Docente anterior' }));
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Sobre a turma, editado');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(writes[0]?.body.answers).toEqual({ obs_20: 'Sobre a turma, editado' });
});

test('editar um comentário salvo para um docente passa o destinatário para Todos', async () => {
    const data = questionnaire();
    data.comments[1].text = 'Texto herdado';
    data.comments[1].instructor_answer = '20';
    const { page, writes } = await render(data);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(controlValue(page.getByLabelText('Comentário opcional'))).toBe('Texto herdado');
    dom.testing.fireEvent.change(page.getByLabelText('Comentário opcional'), {
        target: { value: '' }
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(writes[0]?.body.answers).toEqual({ obs_20: null, opcao_20: '-1' });
});

test('comentário de turma não identificada vai para o resumo com a escolha do docente', async () => {
    const data = questionnaire();
    data.comments[1].label = 'FGA0002 - Docente desconhecido';
    data.comments[1].text = 'Texto herdado';
    const { page, writes } = await render(data);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    expect(page.queryByLabelText('Comentário opcional')).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    expect(controlValue(page.getByLabelText('FGA0002 - Docente desconhecido'))).toBe(
        'Texto herdado'
    );
    dom.testing.fireEvent.click(
        page.getByRole('combobox', { name: 'Docente referente ao comentário' })
    );
    const option = await page.findByRole('option', { name: 'Carlos' });
    dom.testing.fireEvent.pointerDown(option, { pointerType: 'mouse' });
    dom.testing.fireEvent.click(option);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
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
    await saved();
    expect(writes[0]?.body.answers).toEqual({ p_Ana_0: 's' });
});

test('avançar volta ao topo em página sem respostas e o resumo não entra na contagem de docentes', async () => {
    const { page } = await render();
    const scroll = spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
        expect(page.getByText('Docente 1 de 3')).toBeTruthy();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
        expect(scroll).toHaveBeenLastCalledWith({ top: 0 });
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

test('não volta ao topo ao chegar em uma página que já tem respostas', async () => {
    const { page } = await render();
    rate(page, 'Pergunta 1', 8);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    rate(page, 'Pergunta 1', 3);
    const scroll = spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Docente anterior' }));
        expect(page.getByText('Docente 1 de 3')).toBeTruthy();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
        expect(page.getByText('Docente 2 de 3')).toBeTruthy();
        expect(scroll).not.toHaveBeenCalled();
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
        expect(scroll).toHaveBeenCalledWith({ top: 0 });
    } finally {
        scroll.mockRestore();
    }
});

test('pré-carrega a foto de docentes que ainda não apareceram', async () => {
    const created = spyOn(document, 'createElement');
    try {
        const { page } = await render();
        expect(page.queryByRole('heading', { name: 'Carlos' })).toBeNull();
        const sources = created.mock.results
            .map((result) => result.value)
            .filter(
                (element): element is HTMLImageElement =>
                    typeof element === 'object' &&
                    element !== null &&
                    Reflect.get(element, 'tagName') === 'IMG'
            )
            .map((image) => image.getAttribute('src'));
        expect(sources).toContain('/carlos.jpg');
    } finally {
        created.mockRestore();
    }
});
