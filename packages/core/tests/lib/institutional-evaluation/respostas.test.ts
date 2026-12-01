import { expect, test } from 'bun:test';

import { answerLabel, questionPrompt } from '../../../src/lib/institutional-evaluation.ts';
import { questionnaire } from './fakes.ts';

test('enunciado perde a numeração inicial e trata o docente de forma neutra', () => {
    const [question] = questionnaire().targets[0].questions;
    const prompt = (text: string) => questionPrompt({ ...question, prompt: text });
    expect(prompt('1.1.1. A professora / O professor chegou no horário?')).toBe(
        'O docente chegou no horário?'
    );
    expect(prompt('2) O plano da professora / do professor foi apresentado?')).toBe(
        'O plano do docente foi apresentado?'
    );
    expect(prompt('2026 foi o ano desta disciplina?')).toBe('2026 foi o ano desta disciplina?');
});

test('rótulo da resposta usa a edição, distingue zero de N/A e some sem resposta', () => {
    const data = questionnaire();
    const [first, second] = data.targets[0].questions;
    first.answer = '7';
    expect(answerLabel(first, {})).toBe('7');
    expect(answerLabel(first, { [first.field]: '0' })).toBe('0');
    expect(answerLabel(first, { [first.field]: '-1' })).toBe('N/A');
    expect(answerLabel(first, { [first.field]: null })).toBeUndefined();
    expect(answerLabel(second, {})).toBeUndefined();
});
