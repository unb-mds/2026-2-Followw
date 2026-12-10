import type { CalendarEvent, SemesterCalendar } from '../calendar.ts';
import type { Classroom } from '../queries/classrooms.ts';
import type { CalendarPost } from '../queries/posts.ts';

import { listSemesters } from '../calendar.ts';
import { isEnrolled } from '../queries/classrooms.ts';
import { daysFrom } from './classroom-details.ts';

/** Contagem e progresso do período de aulas, conforme o calendário acadêmico. */
export function semesterProgress({ classes: { start, end } }: SemesterCalendar, today: string) {
    const duration = daysFrom(start, end);
    const elapsed = daysFrom(start, today);
    const remaining = Math.max(0, daysFrom(today, end));
    const percent =
        remaining === 0 ? 100 : Math.round((100 * Math.max(0, elapsed)) / Math.max(1, duration));
    return { remaining, percent };
}

function semesterEnd(semester: SemesterCalendar): string {
    const consolidation = semester.events.find(({ id }) => id === 'grades_consolidation')?.end_date;
    return consolidation && consolidation > semester.period.end
        ? consolidation
        : semester.period.end;
}

function previousYearSemester(semester: string): string {
    const [year, term] = semester.split('.');
    return `${Number(year) - 1}.${term}`;
}

/** Semestres do calendário a partir do mesmo período do ano anterior (inclusive). */
export function calendarSemesters(
    today: string,
    semesters: readonly SemesterCalendar[] = listSemesters()
): SemesterCalendar[] {
    const reference =
        semesters.find(
            (semester) => semester.period.start <= today && today <= semesterEnd(semester)
        ) ??
        semesters
            .filter(({ period }) => period.start > today)
            .reduce<SemesterCalendar | undefined>(
                (next, semester) =>
                    !next || semester.period.start < next.period.start ? semester : next,
                undefined
            ) ??
        semesters.reduce<SemesterCalendar | undefined>(
            (last, semester) => (!last || semester.semester > last.semester ? semester : last),
            undefined
        );
    if (!reference) return [];
    const earliest = previousYearSemester(reference.semester);
    return semesters.filter(({ semester }) => semester >= earliest);
}

/** Semestres do calendário cujo período cruza o mês `YYYY-MM`. */
export function calendarSemestersForMonth(
    month: string,
    semesters: readonly SemesterCalendar[] = listSemesters()
): string[] {
    const [year, m] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const start = `${month}-01`;
    const end = `${month}-${String(lastDay).padStart(2, '0')}`;
    return semesters
        .filter((semester) => semester.period.start <= end && semesterEnd(semester) >= start)
        .map(({ semester }) => semester);
}

export interface SemesterDate {
    id: string;
    date: string;
    title: string;
    /** Último dia de um período oficial que começa em `date`. */
    until?: string;
    classroom?: Classroom;
    kind?: 'assessment' | 'task';
}

/** Datas oficiais, avaliações e tarefas das turmas, sem duplicatas e em ordem cronológica. */
export function semesterDates(
    calendar: readonly CalendarEvent[],
    classroomPosts: readonly { classroom: Classroom; posts: readonly CalendarPost[] }[] = []
): SemesterDate[] {
    const dates = new Map<string, SemesterDate>();
    const addOfficialDate = (date: string, title: string, until?: string) => {
        const id = `calendar:${date}:${title}`;
        dates.set(id, { id, date, title, until });
    };
    for (const event of calendar) {
        if (event.start_date === event.end_date || event.category === 'holiday') {
            addOfficialDate(event.start_date, event.name);
        } else {
            addOfficialDate(event.start_date, `${event.name} (início)`, event.end_date);
            addOfficialDate(event.end_date, `${event.name} (fim)`);
        }
    }

    for (const { classroom, posts } of classroomPosts) {
        if (!isEnrolled(classroom)) continue;
        for (const { id: postId, type, material_kind, starts_on, ends_on, title } of posts) {
            if (type === 'assessment' && starts_on) {
                const id = `assessment:${classroom.id}:${postId}`;
                dates.set(id, { id, date: starts_on, title, classroom, kind: 'assessment' });
            } else if (type === 'material' && material_kind === 'action' && ends_on) {
                const id = `task:${classroom.id}:${postId}`;
                dates.set(id, { id, date: ends_on, title, classroom, kind: 'task' });
            }
        }
    }

    return [...dates.values()].toSorted((a, b) => a.date.localeCompare(b.date));
}
