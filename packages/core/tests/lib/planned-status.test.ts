import { expect, setSystemTime, test } from 'bun:test';

import type { PlannedClass } from '../../src/lib/planned-schedule.ts';
import type { Classroom } from '../../src/queries/classrooms.ts';

import {
    canRemove,
    fullSchedule,
    scheduleConflictFinder,
    studentClassrooms,
    updateVacationReceipt
} from '../../src/lib/planned-schedule.ts';

const item = {
    code: 'MAT0025',
    name: 'Cálculo 1',
    hours: 60,
    number: '01',
    semester: '2026.4',
    professors: []
} satisfies PlannedClass;
const sent = { ...item, submitted_at: '2026-12-23T12:00:00-03:00' };
const inSigaa = (status: Classroom['status'], number = '01'): Classroom[] => [
    {
        id: 'a',
        number,
        semester: '2026.4',
        current: true,
        professors: [],
        subject: { code: 'MAT0025', name: 'Cálculo 1' },
        status
    }
];

const statuses = (planned: PlannedClass[], classrooms: Classroom[]) =>
    fullSchedule(studentClassrooms(classrooms, planned), planned).items.map(
        ({ number, status }) => [number, status]
    );

test('as turmas do SIGAA entram na grade mesmo sem terem sido planejadas', () => {
    expect(statuses([], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
    expect(statuses([], inSigaa('pending_enrollment'))).toEqual([['01', 'pending']]);
    expect(statuses([], inSigaa('concluido'))).toEqual([]);
    expect(statuses([], inSigaa('trancado'))).toEqual([]);
});

test('a turma planejada que já está no SIGAA não se repete', () => {
    expect(statuses([item], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
    expect(statuses([item], inSigaa('cursando', '02'))).toEqual([['02', 'enrolled']]);
    expect(statuses([item], inSigaa('pending_enrollment', '02'))).toEqual([['02', 'pending']]);
});

test('a resposta do SIGAA vale mais que o envio pelo Followw', () => {
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        expect(studentClassrooms([], [item, sent])).toHaveLength(1);
        expect(statuses([sent], [])).toEqual([['01', 'pending']]);
        expect(statuses([sent], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
        expect(statuses([sent], inSigaa('pending_enrollment', '02'))).toEqual([['02', 'pending']]);
        expect(statuses([sent], inSigaa('denied'))).toEqual([]);
        expect(statuses([item], inSigaa('denied'))).toEqual([['01', undefined]]);
    } finally {
        setSystemTime();
    }
});

test('troca de turma separa a retirada da anterior e a solicitação da nova', () => {
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        const original = inSigaa('pending_enrollment');
        const draft: PlannedClass[] = [
            { ...sent, removing: true },
            { ...item, number: '02' }
        ];
        const view = fullSchedule(studentClassrooms(original, draft), draft);
        expect(view.removals.map((entry) => entry.number)).toEqual(['01']);
        expect(view.items.map((entry) => entry.number)).toEqual(['02']);
    } finally {
        setSystemTime();
    }
});

test('solicitação expirada fora do SIGAA não volta para a grade como rascunho', () => {
    setSystemTime(new Date('2027-01-05T12:00:00-03:00'));
    try {
        const another = { ...item, code: 'FGA0108', number: '02' } satisfies PlannedClass;
        expect(statuses([sent, another], [])).toEqual([['02', undefined]]);
        expect(statuses([sent], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
    } finally {
        setSystemTime();
    }
});

const schedule = (entry: PlannedClass, status: Classroom['status']) => {
    const planned = [entry];
    const result = fullSchedule(studentClassrooms(inSigaa(status), planned), planned);
    return [result.items.length, result.removals.length];
};

test('a turma em processamento só pode sair com a matrícula aberta', () => {
    const removing = { ...item, removing: true } satisfies PlannedClass;
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        expect(schedule(removing, 'pending_enrollment')).toEqual([0, 1]);
        expect(schedule(removing, 'cursando')).toEqual([1, 0]);
        setSystemTime(new Date('2026-12-29T12:00:00-03:00'));
        expect(schedule(removing, 'pending_enrollment')).toEqual([1, 0]);
    } finally {
        setSystemTime();
    }
});

const receiptRow = {
    subject_code: item.code,
    subject_name: item.name,
    number: '1',
    status: 'EM ESPERA',
    professors: []
};
const receipt = { semester: item.semester, classrooms: [receiptRow] };

test('comprovante concilia inclusões e retiradas feitas diretamente no SIGAA', () => {
    const visible = studentClassrooms([], [sent], receipt);
    expect(visible).toHaveLength(1);
    expect(visible[0].status).toBe('pending_enrollment');
    expect(fullSchedule(visible, [sent]).items[0].hours).toBe(60);
    expect(
        studentClassrooms(inSigaa('pending_enrollment'), [sent], { ...receipt, classrooms: [] })
    ).toEqual([]);
    expect(studentClassrooms(inSigaa('cursando'), [], receipt)).toEqual(inSigaa('cursando'));
});

test('aplica as alterações confirmadas sem apagar as demais turmas do comprovante', () => {
    const other = { ...receiptRow, subject_code: 'FGA0001' };
    const previous = { ...receipt, classrooms: [receiptRow, other] };
    const added = { ...item, code: 'FGA0002' };
    const updated = updateVacationReceipt(previous, [added], [item]);
    expect(updated?.classrooms.map((row) => row.subject_code)).toEqual(['FGA0001', 'FGA0002']);
    expect(previous.classrooms).toEqual([receiptRow, other]);
    expect(updateVacationReceipt(undefined, [added], [])).toBeUndefined();
});

test.each([
    ['MATRICULADO(A)', 'accepted'],
    ['DEFERIDO(A)', 'accepted'],
    ['INDEFERIDO(A)', 'denied']
] as const)('interpreta %s no comprovante antes da sincronização da turma', (status, expected) => {
    const [row] = studentClassrooms([], [], {
        ...receipt,
        classrooms: [{ ...receiptRow, status }]
    });
    expect(row.receiptStatus).toBe(expected);
});

test('situação desconhecida não vira solicitação pendente nem permite reenvio', () => {
    const rows = studentClassrooms([], [item], {
        ...receipt,
        classrooms: [{ ...receiptRow, status: 'SITUAÇÃO NOVA' }]
    });
    expect(rows[0].status).toBeNull();
    const grade = fullSchedule(rows, [item]);
    expect(grade.items[0].status).toBe('unknown');
    expect(grade.removals).toEqual([]);

    const unaccented = studentClassrooms([], [], {
        ...receipt,
        classrooms: [{ ...receiptRow, status: 'MATRICULA  SOLICITADA' }]
    });
    expect(unaccented[0].receiptStatus).toBe('pending');
});

test('conflito de horário normaliza zeros à esquerda e não conflita a turma consigo mesma', () => {
    const fromReceipt: PlannedClass = {
        ...item,
        number: '1',
        schedule: '24M12',
        status: 'pending'
    };
    const findConflict = scheduleConflictFinder([fromReceipt]);
    expect(
        findConflict(item.code, {
            number: '01',
            semester: item.semester,
            schedule: '24M12',
            professors: []
        })
    ).toBeUndefined();
    expect(
        findConflict(item.code, {
            number: '02',
            semester: item.semester,
            schedule: '24M12',
            professors: []
        })
    ).toEqual(fromReceipt);
});

test('canRemove bloqueia retirada para discente inativo ou semestre regular', () => {
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        const pending: PlannedClass = { ...item, status: 'pending' };
        expect(canRemove(pending, 'active')).toBe(true);
        expect(canRemove(pending, 'canceled')).toBe(false);
        setSystemTime(new Date('2026-07-28T12:00:00-03:00'));
        expect(canRemove({ ...pending, semester: '2026.2' }, 'active')).toBe(false);
    } finally {
        setSystemTime();
    }
});
