import type { Lesson } from '../../queries/classrooms.ts';

import { getNoClassReason, getSemester } from '../../calendar.ts';
import { lessonHours } from '../classroom-details.ts';
import { minutesOf, parseSchedule } from '../schedule.ts';
import { shiftMonth } from './window.ts';

export interface RecapClassroom {
    name: string;
    semester: string;
    schedule: string | null;
}

export interface Recap {
    month: string;
    /** Horas de aula previstas no horário, sem feriados. */
    hours: number;
    days: number;
    /** Da que mais ocupou o mês à que menos. */
    subjects: { name: string; hours: number }[];
    /** 0 = domingo. */
    busiestWeekday: number;
    shifts: { morning: number; afternoon: number; night: number };
    /** Feriados e pontos facultativos que caíram em dia de aula. */
    holidays: string[];
    /** Só com chamada lançada em aulas suficientes. */
    attendance: { percentage: number; presences: number; absences: number } | null;
}

/** Com menos aulas lançadas que isso, a porcentagem engana. */
const MIN_REGISTERED = 8;

const DAY_MS = 86_400_000;

/** Dias do mês, até `today`. */
function daysOf(month: string, today: string) {
    const days: string[] = [];
    const end = Date.parse(`${shiftMonth(month, 1)}-01T00:00:00Z`);
    for (let time = Date.parse(`${month}-01T00:00:00Z`); time < end; time += DAY_MS) {
        const day = new Date(time).toISOString().slice(0, 10);
        if (day <= today) days.push(day);
    }
    return days;
}

/** As aulas do mês segundo o horário de cada turma e o calendário acadêmico. */
function classesOf(classrooms: readonly RecapClassroom[], month: string, today: string) {
    const days = daysOf(month, today);
    return classrooms.flatMap(({ name, semester, schedule }) => {
        const classes = getSemester(semester)?.classes;
        if (!classes) return [];
        const times = parseSchedule(schedule);
        return days
            .filter((day) => day >= classes.start && day <= classes.end && !getNoClassReason(day))
            .flatMap((day) => {
                const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
                return times
                    .filter((time) => time.weekday === weekday)
                    .map(({ start, end }) => ({
                        name,
                        day,
                        weekday,
                        start,
                        hours: (minutesOf(end) - minutesOf(start)) / 60
                    }));
            });
    });
}

/** Soma as horas de cada chave, da maior para a menor. */
function ranking<K extends string | number>(
    classes: readonly { hours: number }[],
    key: (index: number) => K
): [K, number][] {
    const totals = new Map<K, number>();
    classes.forEach((item, index) =>
        totals.set(key(index), (totals.get(key(index)) ?? 0) + item.hours)
    );
    return [...totals].toSorted((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

function shiftsOf(classes: readonly { start: string; hours: number }[]) {
    const shifts = { morning: 0, afternoon: 0, night: 0 };
    for (const { start, hours } of classes) {
        if (start < '12:00') shifts.morning += hours;
        else if (start < '18:00') shifts.afternoon += hours;
        else shifts.night += hours;
    }
    return {
        morning: Math.round(shifts.morning),
        afternoon: Math.round(shifts.afternoon),
        night: Math.round(shifts.night)
    };
}

/** Presenças e faltas em horas-aula, como a tela de frequência conta. */
function attendanceOf(lessons: readonly Lesson[], minimum: number): Recap['attendance'] {
    const registered = lessons.filter(
        (lesson) => lesson.status === 'presente' || lesson.status === 'falta'
    );
    if (registered.length < minimum) return null;
    let presences = 0;
    let absences = 0;
    for (const lesson of registered) {
        absences += lesson.absences;
        if (lesson.status === 'presente') presences += lessonHours(lesson) - lesson.absences;
    }
    const total = presences + absences;
    return {
        percentage: total ? Math.round((100 * presences) / total) : 0,
        presences,
        absences
    };
}

/** Nomes das folgas que caíram num dia em que haveria aula. */
function holidaysOf(classrooms: readonly RecapClassroom[], month: string, today: string) {
    const names = daysOf(month, today).flatMap((day) => {
        const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
        const expected = classrooms.some(({ semester, schedule }) => {
            const classes = getSemester(semester)?.classes;
            if (!classes || day < classes.start || day > classes.end) return false;
            return parseSchedule(schedule).some((time) => time.weekday === weekday);
        });
        const reason = expected ? getNoClassReason(day) : undefined;
        return reason ? [reason] : [];
    });
    return [...new Set(names)];
}

/** O resumo do mês, calculado no aparelho; `null` sem aulas para contar. */
export function buildRecap({
    classrooms,
    lessons = [],
    month,
    today,
    minLessons = MIN_REGISTERED
}: {
    classrooms: readonly RecapClassroom[];
    lessons?: readonly Lesson[];
    month: string;
    today: string;
    minLessons?: number;
}): Recap | null {
    const classes = classesOf(classrooms, month, today);
    if (!classes.length) return null;
    return {
        month,
        hours: Math.round(classes.reduce((sum, item) => sum + item.hours, 0)),
        days: new Set(classes.map((item) => item.day)).size,
        subjects: ranking(classes, (index) => classes[index].name).map(([name, hours]) => ({
            name,
            hours: Math.round(hours)
        })),
        busiestWeekday: ranking(classes, (index) => classes[index].weekday)[0][0],
        shifts: shiftsOf(classes),
        holidays: holidaysOf(classrooms, month, today),
        attendance: attendanceOf(
            lessons.filter(
                (lesson) =>
                    lesson.occurred_on.startsWith(month) && lesson.occurred_on.slice(0, 10) <= today
            ),
            minLessons
        )
    };
}
