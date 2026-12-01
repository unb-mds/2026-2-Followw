import { expect, test } from 'bun:test';

import { updateAnswers } from '../../../src/lib/institutional-evaluation.ts';
import { questionnaire } from './fakes.ts';

test('normaliza um patch conjunto de comentário e destinatário contra os valores originais', () => {
    const data = questionnaire();
    data.comments[1].text = 'Comentário salvo';
    data.comments[1].instructor_answer = '20';
    const changed = updateAnswers(data, { p_Ana_0: '0' }, { obs_20: '', opcao_20: '-1' });
    expect(changed).toEqual({ p_Ana_0: '0', obs_20: null, opcao_20: '-1' });
    expect(updateAnswers(data, changed, { obs_20: 'Comentário salvo', opcao_20: '20' })).toEqual({
        p_Ana_0: '0'
    });
});

test('restaurar a resposta original elimina a edição sem perder zero ou N/A', () => {
    const data = questionnaire();
    data.targets[0].questions[0].answer = '9';
    const changed = updateAnswers(data, {}, { p_Ana_0: null, p_Ana_1: '0', p_Ana_2: '-1' });
    expect(changed).toEqual({ p_Ana_0: null, p_Ana_1: '0', p_Ana_2: '-1' });
    expect(updateAnswers(data, changed, { p_Ana_0: '9', p_Ana_1: '', p_Ana_2: null })).toEqual({});
    expect(updateAnswers(data, {}, { desconhecido: '10' })).toEqual({});
});
