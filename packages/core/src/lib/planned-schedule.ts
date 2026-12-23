import type { Classroom } from '../queries/classrooms.ts';
import type { SummerReceipt } from '../queries/enrollments.ts';
import type { SubjectClassroom } from '../queries/subjects.ts';

import { getOpenEnrollment, isEnrollmentProcessing } from '../calendar.ts';
import { groupBySemester } from './classroom-details.ts';
import { overlaps, parseSchedule, visibleSlots, WEEKDAYS_SHORT } from './schedule.ts';

// Retiradas e reenvios pendentes preservam a data anterior enquanto o SIGAA não atualiza.
type EnrollmentMarks =
    | { submitted_at?: string; removing?: true; removed_at?: never; readding?: never }
    | { submitted_at?: never; removing?: never; removed_at: string; readding?: true };

export type PlannedClass = SubjectClassroom &
    EnrollmentMarks & {
        code: string;
        name: string;
        hours: number | null;
        /** Em curso ou em processamento, segundo as turmas do estudante. */
        status?: PlannedStatus;
    };

export type PlannedStatus = 'enrolled' | 'pending' | 'unknown';

export const classKey = ({
    code,
    semester,
    number
}: Pick<PlannedClass, 'code' | 'semester' | 'number'>) =>
    `${code}-${semester}-${number.replace(/^0+/, '') || '0'}`;

const classroomKey = ({ subject, semester, number }: Classroom) =>
    classKey({ code: subject.code, semester, number });

const subjectKey = (code: string, semester: string) => `${code}-${semester}`;

export const isPendingSubmission = (
    item: PlannedClass
): item is PlannedClass & { submitted_at: string } =>
    item.submitted_at != null && isEnrollmentProcessing(item.semester, item.submitted_at);

export const isRemoved = (item: PlannedClass): item is PlannedClass & { removed_at: string } =>
    item.removed_at != null && isEnrollmentProcessing(item.semester, item.removed_at);

/** Em processamento, só sai enquanto a matrícula do semestre está aberta; em curso, nunca. */
export const canRemove = ({ semester, status }: PlannedClass) =>
    !status || (status === 'pending' && getOpenEnrollment()?.semester === semester);

export type StudentClassroom = Classroom & {
    receiptStatus?: 'accepted' | 'denied' | 'pending' | 'unknown';
};

function receiptState(value: string): Pick<StudentClassroom, 'status' | 'receiptStatus'> {
    const status = value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .toUpperCase();
    if (['DEFERIDA', 'DEFERIDO', 'MATRICULADO', 'MATRICULADA'].includes(status))
        return { status: 'cursando', receiptStatus: 'accepted' };
    if (['INDEFERIDA', 'INDEFERIDO', 'NEGADA', 'CANCELADA'].includes(status))
        return { status: 'denied', receiptStatus: 'denied' };
    if (['EM ESPERA', 'EM PROCESSAMENTO', 'SOLICITADA', 'MATRICULA SOLICITADA'].includes(status))
        return { status: 'pending_enrollment', receiptStatus: 'pending' };
    return { status: null, receiptStatus: 'unknown' };
}

export function updateSummerReceipt(
    receipt: SummerReceipt | undefined,
    added: readonly PlannedClass[],
    removed: readonly PlannedClass[]
): SummerReceipt | undefined {
    if (!receipt) return undefined;
    const { semester } = receipt;
    const changed = new Set([...added, ...removed].map(classKey));
    const classrooms = receipt.classrooms.filter(
        ({ subject_code: code, number }) => !changed.has(classKey({ code, number, semester }))
    );
    for (const item of added) {
        if (item.semester !== semester) continue;
        classrooms.push({
            subject_code: item.code,
            subject_name: item.name,
            number: item.number,
            schedule: item.schedule,
            room: item.room,
            professors: item.professors.map((p) => p.name),
            status: 'EM ESPERA'
        });
    }
    return { semester, classrooms };
}

/** Aplica às turmas do SIGAA as solicitações e retiradas que ele ainda não mostra. */
export function studentClassrooms(
    classrooms: readonly Classroom[],
    planned: readonly PlannedClass[],
    receipt?: SummerReceipt
): StudentClassroom[] {
    const removed = new Set(planned.filter(isRemoved).map(classKey));
    const visible: StudentClassroom[] = classrooms.filter(
        (item) =>
            item.status !== 'pending_enrollment' ||
            (item.semester !== receipt?.semester && !removed.has(classroomKey(item)))
    );
    if (receipt) {
        const { semester } = receipt;
        const known = new Set(visible.map(classroomKey));
        const local = new Map(planned.map((item) => [classKey(item), item]));
        for (const row of receipt.classrooms) {
            const { subject_code: code, subject_name: name, number, schedule, room } = row;
            const id = classKey({ code, number, semester });
            if (known.has(id)) continue;
            known.add(id);
            visible.push({
                id,
                semester,
                number,
                schedule,
                room,
                current: true,
                subject: { code, name, hours: local.get(id)?.hours },
                professors: row.professors.map((professor) => ({
                    name: professor,
                    siape: null,
                    photo: null,
                    email: null
                })),
                ...receiptState(row.status)
            });
        }
    }
    const submitted = planned.filter(
        (item) => item.semester !== receipt?.semester && isPendingSubmission(item)
    );
    if (!submitted.length) return visible;

    const known = new Set<string>();
    const active = new Set<string>();
    for (const item of visible) {
        known.add(classroomKey(item));
        if (item.status && PLANNED_STATUS[item.status])
            active.add(subjectKey(item.subject.code, item.semester));
    }
    for (const item of submitted) {
        if (known.has(classKey(item)) || active.has(subjectKey(item.code, item.semester))) continue;
        active.add(subjectKey(item.code, item.semester));
        visible.push({
            id: classKey(item),
            subject: { code: item.code, name: item.name, hours: item.hours },
            number: item.number,
            semester: item.semester,
            schedule: item.schedule,
            room: item.room,
            professors: item.professors,
            current: true,
            status: 'pending_enrollment'
        });
    }
    return visible;
}

const PLANNED_STATUS: Partial<Record<NonNullable<Classroom['status']>, PlannedStatus>> = {
    cursando: 'enrolled',
    pending_enrollment: 'pending'
};

export interface FullSchedule {
    /** As turmas do estudante e depois as que ele só planejou. */
    items: PlannedClass[];
    /** Em processamento, tiradas da grade e ainda não confirmadas. */
    removals: PlannedClass[];
    /** Retiradas já enviadas. */
    removed: PlannedClass[];
}

export function fullSchedule(
    classrooms: readonly StudentClassroom[],
    planned: readonly PlannedClass[]
): FullSchedule {
    const remaining = new Map(planned.map((item) => [classKey(item), item]));
    const result: FullSchedule = { items: [], removals: [], removed: [] };
    for (const classroom of classrooms) {
        const key = classroomKey(classroom);
        const local = remaining.get(key);
        const status =
            classroom.receiptStatus === 'unknown'
                ? 'unknown'
                : classroom.status && PLANNED_STATUS[classroom.status];
        if (!status) {
            if (local?.submitted_at) remaining.delete(key);
            continue;
        }
        remaining.delete(key);
        const { subject, number, semester, schedule, room, professors } = classroom;
        const item: PlannedClass = {
            code: subject.code,
            name: subject.name,
            hours: subject.hours ?? null,
            number,
            semester,
            schedule,
            room,
            professors,
            status,
            submitted_at: status === 'pending' ? local?.submitted_at : undefined
        };
        if (local?.removing && canRemove(item)) result.removals.push(item);
        else result.items.push(item);
    }
    const active = new Set(result.items.map(({ code, semester }) => subjectKey(code, semester)));
    for (const item of remaining.values()) {
        if (item.readding) {
            if (!active.has(subjectKey(item.code, item.semester))) result.items.push(item);
        } else if (isRemoved(item)) {
            result.removed.push(item);
        } else if (
            !item.submitted_at &&
            !item.removing &&
            !item.removed_at &&
            !active.has(subjectKey(item.code, item.semester))
        )
            result.items.push(item);
    }
    return result;
}

export const totalHours = (items: readonly PlannedClass[]) =>
    items.reduce((total, item) => total + (item.hours ?? 0), 0);

/** Compara as ofertas com os horários da grade, sem contar a turma contra ela mesma. */
export function scheduleConflictFinder(items: readonly PlannedClass[]) {
    const scheduled = items.map((item) => ({ item, times: parseSchedule(item.schedule) }));
    return (code: string, classroom: SubjectClassroom) => {
        const times = parseSchedule(classroom.schedule);
        return scheduled.find(
            ({ item, times: existing }) =>
                item.semester === classroom.semester &&
                (item.code !== code || item.number !== classroom.number) &&
                existing.some((slot) => times.some((time) => overlaps(time, slot)))
        )?.item;
    };
}

/** Por que a turma não entra na grade: matéria repetida, choque de horário ou carga máxima. */
export function addError(
    items: PlannedClass[],
    item: PlannedClass,
    maxHours: number | null
): string | null {
    const semester = items.filter((entry) => entry.semester === item.semester);
    const repeated = semester.find((entry) => entry.code === item.code);
    if (repeated) {
        return `${item.name} (${item.code}) já está na grade do semestre ${item.semester}, na turma ${repeated.number}.`;
    }
    const clash = scheduleConflictFinder(semester)(item.code, item);
    if (clash) {
        return `O horário de ${item.name} (${item.code}) conflita com ${clash.name} (${clash.code}), turma ${clash.number}.`;
    }
    if (maxHours != null && totalHours(semester) + (item.hours ?? 0) > maxHours) {
        return `Adicionar ${item.name} ultrapassa a carga horária máxima de ${maxHours}h no semestre ${item.semester}.`;
    }
    return null;
}

/** Segunda a sábado, como `Date.getDay()`. */
export const GRID_DAYS = WEEKDAYS_SHORT.slice(1).map((label, index) => ({
    label,
    weekday: index + 1
}));

export function visibleGridDays(times: { weekday: number }[]) {
    return times.some(({ weekday }) => weekday === 6) ? GRID_DAYS : GRID_DAYS.slice(0, -1);
}

export interface GridRow {
    start: string;
    end: string;
    /** Uma célula por dia visível do semestre; a grade não aceita choques. */
    cells: (PlannedClass | undefined)[];
}

/** Grade semanal por semestre, desenhada tanto no modal quanto na imagem. */
export function weeklyGrid(items: PlannedClass[]) {
    return groupBySemester(items).map(([semester, classes]) => {
        const timed = classes.map((item) => ({ item, times: parseSchedule(item.schedule) }));
        const allTimes = timed.flatMap((entry) => entry.times);
        const days = visibleGridDays(allTimes);
        const rows = visibleSlots(allTimes).map(([start, end]): GridRow => ({
            start,
            end,
            cells: days.map(
                ({ weekday }) =>
                    timed.find(({ times }) =>
                        times.some((time) => overlaps(time, { weekday, start, end }))
                    )?.item
            )
        }));
        return {
            semester,
            classes,
            hours: totalHours(classes),
            days,
            rows,
            unscheduled: timed.filter(({ times }) => times.length === 0).map(({ item }) => item)
        };
    });
}

export type GridSemester = ReturnType<typeof weeklyGrid>[number];
