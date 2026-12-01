import { expect, test } from 'bun:test';

import {
    answeredQuestions,
    commentClassroom,
    commentRecipient,
    commentTargets,
    fieldValue,
    targetDetails
} from '../../../src/lib/institutional-evaluation.ts';
import { classrooms, comment, questionnaire, target } from './fakes.ts';

test('distingue zero, não se aplica e resposta apagada no progresso', () => {
    const item = target();
    item.questions[0].answer = '9';
    const edits = { p_Ana_0: null, p_Ana_1: '0', p_Ana_2: '-1' };
    expect(answeredQuestions(item, edits)).toBe(2);
    expect(fieldValue(edits, 'p_Ana_0', '9')).toBe('');
    expect(fieldValue(edits, 'p_Ana_1', null)).toBe('0');
});

test('associa comentário somente à turma identificada pelo código e todos os docentes', () => {
    const { targets } = questionnaire();
    expect(commentClassroom(comment(), targets)).toBe(20);
    expect(commentClassroom(comment({ label: 'FGA0002 - Carlos, Bia' }), targets)).toBe(20);
    expect(commentClassroom(comment({ label: 'FGA0002 - Bia' }), targets)).toBeUndefined();
    expect(commentClassroom(comment({ label: 'Comentários gerais' }), targets)).toBeUndefined();
    expect(
        commentClassroom(comment({ label: 'FGA0002 - Docente desconhecido' }), targets)
    ).toBeUndefined();
});

test('não escolhe turma por posição quando código e docentes são ambíguos', () => {
    const targets = [
        target('Bia', 20, 'FGA0002'),
        target('Carlos', 20, 'FGA0002'),
        target('Bia', 30, 'FGA0002'),
        target('Carlos', 30, 'FGA0002')
    ];
    expect(commentClassroom(comment(), targets)).toBeUndefined();
    expect(commentTargets(comment(), targets)).toEqual([]);
});

test('comentário da turma é compartilhado entre todos os docentes, com ou sem texto', () => {
    const { targets } = questionnaire();
    for (const text of [null, 'Comentário salvo']) {
        for (const instructor_answer of [null, '-1', '20', 'desconhecido']) {
            expect(commentTargets(comment({ text, instructor_answer }), targets)).toEqual(
                targets.slice(1)
            );
        }
    }
});

test('comentário sem a opção Todos na origem permanece para o resumo', () => {
    const item = comment();
    item.instructor_choices = item.instructor_choices.filter((choice) => choice.label !== 'Todos');
    expect(commentRecipient(item)).toBeUndefined();
    expect(commentTargets(item, questionnaire().targets)).toEqual([]);
});

test('não escolhe o destinatário quando a opção Todos é ambígua', () => {
    const item = comment();
    item.instructor_choices.push({ value: '99', label: 'Todos' });
    expect(commentRecipient(item)).toBeUndefined();
    expect(commentRecipient(comment())).toBe('-1');
});

test('busca foto e matéria pelo ID da turma e nome único do docente', () => {
    const data = classrooms();
    expect(targetDetails(target(), data)).toMatchObject({
        photo: '/ana.jpg',
        subject: 'Algoritmos',
        code: 'FGA0001',
        number: '01',
        title: 'Algoritmos · Turma 01'
    });
    data[0].professors.push({ siape: null, email: null, name: 'ANA', photo: '/outra.jpg' });
    expect(targetDetails(target(), data).photo).toBeUndefined();
    expect(targetDetails(target('Ana', 99), data).photo).toBeUndefined();
    expect(targetDetails(target(), []).label).toBe('FGA0001 - T01');
    expect(targetDetails(target(), []).title).toBe('FGA0001 - T01');
});
