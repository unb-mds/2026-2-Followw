import type { Classroom } from '../queries/classrooms.ts';
import type { SubjectClassroom } from '../queries/subjects.ts';

import { isEnrollmentProcessing } from '../calendar.ts';
import { groupBySemester } from './classroom-details.ts';
import { overlaps, parseSchedule, visibleSlots, WEEKDAYS_SHORT } from './schedule.ts';

export interface PlannedClass extends SubjectClassroom {
    code: string;
    name: string;
    hours: number | null;
    /** Quando a matrícula nesta turma foi solicitada. */
    submitted_at?: string;
    /** Em curso ou em processamento: não pode sair da grade. */
    status?: PlannedStatus;
}

export type PlannedStatus = 'enrolled' | 'pending';

export const classKey = ({
    code,
    semester,
    number
}: Pick<PlannedClass, 'code' | 'semester' | 'number'>) => `${code}-${semester}-${number}`;

const classroomKey = ({ subject, semester, number }: Classroom) =>
    classKey({ code: subject.code, semester, number });

/** Turma do estudante; com `submitted_at`, foi solicitada aqui e o SIGAA ainda não a mostra. */
export interface StudentClassroom extends Classroom {
    submitted_at?: string;
}

/** Junta às turmas do SIGAA as solicitações em processamento que ele ainda não mostra. */
export function studentClassrooms(
    classrooms: readonly Classroom[],
    planned: readonly PlannedClass[]
): StudentClassroom[] {
    const known = new Set(classrooms.map(classroomKey));
    const submitted = planned.filter(
        (item) =>
            item.submitted_at &&
            !known.has(classKey(item)) &&
            isEnrollmentProcessing(item.semester, item.submitted_at)
    );
    return [
        ...classrooms,
        ...submitted.map((item) => ({
            id: classKey(item),
            subject: { code: item.code, name: item.name, hours: item.hours },
            number: item.number,
            semester: item.semester,
            schedule: item.schedule,
            room: item.room,
            professors: item.professors,
            current: true,
            status: 'pending_enrollment' as const,
            submitted_at: item.submitted_at
        }))
    ];
}

const PLANNED_STATUS: Partial<Record<NonNullable<Classroom['status']>, PlannedStatus>> = {
    cursando: 'enrolled',
    pending_enrollment: 'pending'
};

/** Grade completa: as turmas do estudante, travadas, e depois as que ele só planejou. */
export function fullSchedule(
    classrooms: readonly StudentClassroom[],
    planned: readonly PlannedClass[]
): PlannedClass[] {
    const stored = new Map(planned.map((item) => [classKey(item), item]));
    const locked = classrooms.flatMap((classroom): PlannedClass[] => {
        const status = classroom.status && PLANNED_STATUS[classroom.status];
        if (!status) return [];
        const { subject, number, semester, schedule, room, professors } = classroom;
        const key = classroomKey(classroom);
        return [
            {
                code: subject.code,
                name: subject.name,
                hours: subject.hours ?? null,
                number,
                semester,
                schedule,
                room,
                professors,
                submitted_at: stored.get(key)?.submitted_at,
                status
            }
        ];
    });
    const keys = new Set(locked.map(classKey));
    return [...locked, ...planned.filter((item) => !keys.has(classKey(item)))];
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
