import { getNoClassReason, getSemester } from '../../calendar.ts';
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
}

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

/** O resumo do mês, calculado no aparelho; `null` sem aulas para contar. */
export function buildRecap({
    classrooms,
    month,
    today
}: {
    classrooms: readonly RecapClassroom[];
    month: string;
    today: string;
}): Recap | null {
    const classes = classesOf(classrooms, month, today);
    if (!classes.length) return null;
    return {
        month,
        hours: Math.round(classes.reduce((sum, item) => sum + item.hours, 0)),
        days: new Set(classes.map((item) => item.day)).size
    };
}
