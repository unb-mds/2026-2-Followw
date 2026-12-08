import calendarData from '../../unb-browser/unb_browser/calendar/academic_calendar.json';
import calendarHistory from './calendar-history.json';

export type CalendarEventCategory =
    | 'academic'
    | 'administrative'
    | 'enrollment'
    | 'holiday'
    | 'optional_holiday'
    | 'university_week'
    | 'other';

export interface CalendarEvent {
    id?: string;
    name: string;
    start_date: string;
    end_date: string;
    category: string;
}

export interface CalendarPeriod {
    start: string;
    end: string;
}

export interface ClassesPeriod extends CalendarPeriod {
    instructional_days: number;
}

export interface SemesterCalendar {
    semester: string;
    name: string;
    period: CalendarPeriod;
    classes: ClassesPeriod;
    events: CalendarEvent[];
}

export interface AcademicCalendar {
    semesters: Record<string, SemesterCalendar>;
}

export const academicCalendar: AcademicCalendar = calendarData;
const displaySemesters: AcademicCalendar['semesters'] = {
    ...calendarHistory.semesters,
    ...academicCalendar.semesters
};

const NO_CLASS_EVENT_CATEGORIES: ReadonlySet<string> = new Set<CalendarEventCategory>([
    'holiday',
    'optional_holiday',
    'university_week'
]);

export function getNoClassEvents(date: string): CalendarEvent[] {
    return listSemesters().flatMap(({ period, events }) =>
        period.start <= date && date <= period.end
            ? events.filter(
                  (event) =>
                      NO_CLASS_EVENT_CATEGORIES.has(event.category) &&
                      event.start_date <= date &&
                      date <= event.end_date
              )
            : []
    );
}

export function getHoliday(date: string): CalendarEvent | undefined {
    for (const { events } of listDisplaySemesters()) {
        const holiday = events.find(
            (event) =>
                event.category === 'holiday' && event.start_date <= date && date <= event.end_date
        );
        if (holiday) return holiday;
    }
    return undefined;
}

export function getNoClassReason(date: string): string | undefined {
    const event = getNoClassEvents(date)[0];
    if (event) return event.name;

    const semester = getActiveSemester(date);
    if (semester && (date < semester.classes.start || date > semester.classes.end)) {
        return 'Fora do período de aulas';
    }
    return undefined;
}

export function getSemester(semester: string): SemesterCalendar | undefined {
    return academicCalendar.semesters[semester];
}

export function listSemesters(): SemesterCalendar[] {
    return Object.values(academicCalendar.semesters);
}

/** Semestres exibidos no calendário, incluindo o arquivo histórico. */
export function listDisplaySemesters(): SemesterCalendar[] {
    return Object.values(displaySemesters);
}

export function getActiveSemester(date: string): SemesterCalendar | undefined {
    return listSemesters().find(({ period }) => period.start <= date && date <= period.end);
}

export function getCurrentSemester(date: Date = new Date()): SemesterCalendar | undefined {
    const today = date.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const semesters = listSemesters();

    // Retorna o semestre atual ou o futuro mais próximo
    return (
        getActiveSemester(today) ??
        semesters
            .filter(({ period }) => period.start > today)
            .reduce<SemesterCalendar | undefined>(
                (next, s) => (!next || s.period.start < next.period.start ? s : next),
                undefined
            )
    );
}

/** Na virada do ano, a busca oferece os dois semestres regulares e o verão entre eles. */
export function getOfferSemesters(date: Date = new Date()): string[] {
    const current = getCurrentSemester(date);
    if (!current) return [];
    const summer = current.semester.endsWith('.4')
        ? current.semester
        : current.semester.endsWith('.2')
          ? current.semester.replace(/\.2$/, '.4')
          : null;
    if (!summer || !getSemester(summer)) return [];
    return [`${Number(summer.slice(0, 4)) + 1}.1`, summer, summer.replace(/\.4$/, '.2')];
}

/** O semestre da busca: o escolhido, se estiver em oferta, ou o mais recente. */
export function searchSemester(value: string | null, options: readonly string[]) {
    return value && options.includes(value) ? value : options[0];
}
