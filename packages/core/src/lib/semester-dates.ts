import type { CalendarEvent, CalendarPeriod, SemesterCalendar } from '../calendar.ts';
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

export type SemesterCountdown =
    | { kind: 'in_classes'; semester: SemesterCalendar; remaining: number; percent: number }
    | { kind: 'upcoming'; semester: SemesterCalendar; remaining: number };

/** Contagem das aulas em andamento ou até o próximo início de aulas (regular ou verão). */
export function semesterCountdown(
    today: string,
    semesters: readonly SemesterCalendar[] = listSemesters()
): SemesterCountdown | undefined {
    const active = semesters.find(({ classes }) => classes.start <= today && today <= classes.end);
    if (active) {
        return { kind: 'in_classes', semester: active, ...semesterProgress(active, today) };
    }

    const next = semesters
        .filter(({ classes }) => classes.start > today)
        .reduce<SemesterCalendar | undefined>(
            (earliest, semester) =>
                !earliest || semester.classes.start < earliest.classes.start ? semester : earliest,
            undefined
        );
    if (!next) return undefined;

    return {
        kind: 'upcoming',
        semester: next,
        remaining: daysFrom(today, next.classes.start)
    };
}

function semesterEnd(semester: SemesterCalendar): string {
    const consolidation = semester.events.find(({ id }) => id === 'grades_consolidation')?.end_date;
    return consolidation && consolidation > semester.period.end
        ? consolidation
        : semester.period.end;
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

export function semesterCalendarEvents({
    semester,
    period,
    classes,
    events
}: SemesterCalendar): CalendarEvent[] {
    const vacation = semester.endsWith('.4');
    return [
        {
            id: 'semester_start',
            name: `Início do Período Letivo de ${vacation ? 'Verão' : semester}`,
            start_date: period.start,
            end_date: period.start,
            category: 'academic'
        },
        // O início das aulas serve de referência para exibir um prazo informado só pelo fim.
        ...events.map((event) =>
            vacation &&
            event.id === 'registration_partial_suspend' &&
            event.start_date === event.end_date
                ? { ...event, start_date: classes.start }
                : event
        )
    ];
}

export interface SemesterDate {
    id: string;
    date: string;
    title: string;
    /** Último dia de um período oficial que começa em `date`. */
    until?: string;
    summary?: CalendarPeriod & { title: string; kind: 'date' | 'period' | 'deadline' };
    calendarOnly?: boolean;
    classroom?: Classroom;
    kind?: 'assessment' | 'task';
}

function timedTitle(name: string, label: string, time: string) {
    const [hours, minutes] = time.split(':');
    return `${name} · ${label} ${Number(hours)}h${minutes === '00' ? '' : minutes}`;
}

function periodBoundaryTitle(name: string, boundary: 'Início' | 'Fim', time?: string) {
    return time ? timedTitle(name, `${boundary} às`, time) : `${name} (${boundary})`;
}

/** Datas oficiais, avaliações e tarefas das turmas, sem duplicatas e em ordem cronológica. */
export function semesterDates(
    calendar: readonly CalendarEvent[],
    classroomPosts: readonly { classroom: Classroom; posts: readonly CalendarPost[] }[] = []
): SemesterDate[] {
    const dates = new Map<string, SemesterDate>();
    const addOfficialDate = (entry: Omit<SemesterDate, 'id'>) => {
        const id = `calendar:${entry.date}:${entry.title}`;
        dates.set(id, { id, ...entry });
    };
    for (const event of calendar) {
        const { id, name, category, start_date: start, end_date: end } = event;
        const deadline =
            id === 'registration_general_suspend' || id === 'registration_partial_suspend';
        const hasRange = start !== end && category !== 'holiday';
        const processingEnd =
            hasRange && (id === 'enrollment_processing' || id === 're_enrollment_processing');
        if (hasRange && !deadline && !processingEnd) {
            addOfficialDate({
                date: start,
                title: periodBoundaryTitle(name, 'Início', event.start_time),
                until: end,
                summary:
                    category !== 'administrative'
                        ? { title: name, start, end, kind: 'period' }
                        : undefined
            });
            addOfficialDate({
                date: end,
                title: periodBoundaryTitle(name, 'Fim', event.end_time)
            });
            continue;
        }

        const date = deadline || processingEnd ? end : start;
        const title =
            deadline || processingEnd
                ? periodBoundaryTitle(name, 'Fim', event.end_time)
                : event.end_time
                  ? timedTitle(name, 'Até', event.end_time)
                  : name;
        const dateInSummary =
            id === 'classes_start' || id === 'classes_end' || id === 'grades_review';
        const summary: SemesterDate['summary'] = deadline
            ? { title: name, start, end, kind: 'deadline' }
            : dateInSummary
              ? { title: name, start: date, end: date, kind: 'date' }
              : undefined;
        addOfficialDate({
            date,
            title,
            summary,
            calendarOnly: id === 'carnival_monday' || id === 'carnival'
        });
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
