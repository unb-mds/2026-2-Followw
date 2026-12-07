import type { CalendarEvent, SemesterCalendar } from '../calendar.ts';
import type { Classroom, ClassroomPost } from '../queries/classrooms.ts';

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

export interface SemesterDate {
    id: string;
    date: string;
    title: string;
    classroom?: Classroom;
}

/** Datas oficiais e avaliações das turmas, sem duplicatas e em ordem cronológica. */
export function semesterDates(
    calendar: readonly CalendarEvent[],
    classroomPosts: readonly { classroom: Classroom; posts: readonly ClassroomPost[] }[] = []
): SemesterDate[] {
    const dates = new Map<string, SemesterDate>();
    const addOfficialDate = (date: string, title: string) => {
        const id = `calendar:${date}:${title}`;
        dates.set(id, { id, date, title });
    };
    for (const event of calendar) {
        if (event.start_date === event.end_date || event.category === 'holiday') {
            addOfficialDate(event.start_date, event.name);
        } else {
            addOfficialDate(event.start_date, `${event.name} (início)`);
            addOfficialDate(event.end_date, `${event.name} (fim)`);
        }
    }

    for (const { classroom, posts } of classroomPosts) {
        if (!isEnrolled(classroom)) continue;
        for (const { type, starts_on, title } of posts) {
            if (type !== 'assessment' || !starts_on) continue;
            const id = `assessment:${classroom.id}:${starts_on}:${title}`;
            dates.set(id, { id, date: starts_on, title, classroom });
        }
    }

    return [...dates.values()].toSorted((a, b) => a.date.localeCompare(b.date));
}
