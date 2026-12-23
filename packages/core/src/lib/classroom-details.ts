import type { Lesson, LessonMarkStatus } from '../queries/classrooms.ts';

import { plural } from './plural.ts';
import { SCHEDULE_SLOTS } from './schedule.ts';

export function formatClassroomDate(date: string) {
    const [year, month, day] = date.slice(0, 10).split('-');
    return `${day}/${month}/${year}`;
}

export function formatClassroomDateTime(datetime: string) {
    return `${formatClassroomDate(datetime)} ${datetime.slice(11, 16)}`;
}

const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });

export function formatClassroomWeekday(date: string) {
    return weekdayFormat.format(new Date(`${date.slice(0, 10)}T00:00:00Z`)).replace('.', '');
}

// o Hermes (RN) não tem Intl.RelativeTimeFormat; mesmo texto do pt-BR com numeric: 'auto'
const NAMED_DAYS = new Map([
    [-2, 'anteontem'],
    [-1, 'ontem'],
    [0, 'hoje'],
    [1, 'amanhã'],
    [2, 'depois de amanhã']
]);

export function daysFrom(today: string, date: string) {
    return Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / 86_400_000);
}

export function formatRelativeDays(days: number) {
    const named = NAMED_DAYS.get(days);
    if (named) return named;
    const count = Math.abs(days);
    const label = plural(count, 'dia', 'dias');
    return days > 0 ? `em ${label}` : `há ${label}`;
}

export function formatRelativeDay(days: number) {
    const label = formatRelativeDays(days);
    return label.charAt(0).toUpperCase() + label.slice(1);
}

// a UnB exige 75% de frequência: abaixo disso reprova, até 80% é alerta
export function frequencyTone(percentage: number) {
    if (percentage < 75) return 'danger';
    return percentage <= 80 ? 'warning' : 'ok';
}

export function groupBySemester<T extends { semester: string }>(classrooms: T[]) {
    const groups = new Map<string, T[]>();
    for (const classroom of classrooms) {
        groups.set(classroom.semester, [...(groups.get(classroom.semester) ?? []), classroom]);
    }
    return [...groups].toSorted(([a], [b]) => b.localeCompare(a));
}

export const CLASSROOM_TABS = ['frequency', 'statistics', 'posts', 'members'] as const;
export type ClassroomTab = (typeof CLASSROOM_TABS)[number];

// turma em andamento tem frequência; encerrada, estatísticas
export function classroomTab(tab: ClassroomTab, current: boolean): ClassroomTab {
    if (tab !== 'frequency' && tab !== 'statistics') return tab;
    return current ? 'frequency' : 'statistics';
}

// marcações que o aluno pode dar a uma aula sem chamada no SIGAA
export const LESSON_MARKS: LessonMarkStatus[] = ['presente', 'falta', 'cancelada'];

export type MarkLessons = (lessons: Lesson[], status: LessonMarkStatus | null) => void;

export const isLessonSelectable = (lesson: Lesson) =>
    !lesson.marked && lesson.status === 'nao_registrada';

/** Aulas que o aluno pode marcar: sem chamada ou já marcadas por ele. */
export const isLessonMarkable = (lesson: Lesson) => isLessonSelectable(lesson) || lesson.marked;

export type LessonRunStatus = 'presente' | 'falta' | 'nao_registrada';

export type LessonRun = { id: string; status: LessonRunStatus; count: number };

/** Horas-aula da aula, como o SIGAA conta: uma sem horário; ao menos as de falta. */
export function lessonHours({ start_time, end_time, absences }: Lesson) {
    const start = start_time?.slice(0, 5);
    const end = end_time?.slice(0, 5);
    const slots =
        start && end ? SCHEDULE_SLOTS.filter(([from, to]) => from >= start && to <= end).length : 0;
    return Math.max(slots || 1, absences);
}

/** Aulas em ordem cronológica, agrupadas em sequências de mesma situação; `count` em horas-aula. */
export function lessonRuns(lessons: Lesson[]): LessonRun[] {
    const runs: LessonRun[] = [];
    for (const lesson of lessons.toReversed()) {
        if (lesson.status === 'cancelada') continue;
        const last = runs.at(-1);
        const count = lessonHours(lesson);
        if (last?.status === lesson.status) last.count += count;
        else runs.push({ id: lesson.id, status: lesson.status, count });
    }
    return runs;
}

/** Situações das aulas de cada dia, em ordem cronológica. */
export function lessonsByDay(lessons: Lesson[]) {
    const days = new Map<string, Lesson[]>();
    for (const lesson of lessons.toReversed()) {
        const key = lesson.occurred_on.slice(0, 10);
        days.set(key, [...(days.get(key) ?? []), lesson]);
    }
    return days;
}
