import type { CalendarEvent, SemesterCalendar } from '../calendar.ts';
import type { Classroom } from '../queries/classrooms.ts';
import type { FeedPost } from '../queries/posts.ts';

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
    classrooms: readonly Classroom[] = [],
    posts: readonly FeedPost[] = []
): SemesterDate[] {
    const dates = new Map<string, SemesterDate>();
    for (const event of calendar) {
        const id = `calendar:${event.start_date}:${event.name}`;
        dates.set(id, { id, date: event.start_date, title: event.name });
    }

    const enrolled = new Map(
        classrooms.filter(isEnrolled).map((classroom) => [classroom.sigaa_id, classroom])
    );
    for (const { post } of posts) {
        const { starts_on, classroom_sigaa_id, title } = post;
        if (post.type !== 'assessment' || !starts_on || classroom_sigaa_id == null) continue;
        const classroom = enrolled.get(classroom_sigaa_id);
        if (!classroom) continue;
        const id = `assessment:${classroom.id}:${starts_on}:${title}`;
        dates.set(id, { id, date: starts_on, title, classroom });
    }

    return [...dates.values()].toSorted((a, b) => a.date.localeCompare(b.date));
}
