import calendarData from '../../unb-browser/unb_browser/calendar/academic_calendar.json';
import holidays from '../../unb-browser/unb_browser/calendar/holidays.json';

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
    start_time?: string;
    end_time?: string;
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
    holidays: readonly CalendarEvent[];
}

export const academicCalendar: AcademicCalendar = { ...calendarData, holidays };

const NO_CLASS_EVENT_CATEGORIES: ReadonlySet<string> = new Set<CalendarEventCategory>([
    'optional_holiday',
    'university_week'
]);

export function getNoClassEvents(date: string): CalendarEvent[] {
    const holiday = getHoliday(date);
    const semesterEvents = listSemesters().flatMap(({ period, events }) =>
        period.start <= date && date <= period.end
            ? events.filter(
                  (event) =>
                      NO_CLASS_EVENT_CATEGORIES.has(event.category) &&
                      event.start_date <= date &&
                      date <= event.end_date
              )
            : []
    );
    return holiday ? [holiday, ...semesterEvents] : semesterEvents;
}

export function getHoliday(date: string): CalendarEvent | undefined {
    return academicCalendar.holidays.find(
        ({ start_date, end_date }) => start_date <= date && date <= end_date
    );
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

/** Datas dentro do calendário, mas fora de qualquer período de aulas (férias, matrículas, entre semestres). */
export function isOutsideClassPeriod(date: string): boolean {
    const semesters = listSemesters();
    if (!semesters.length) return false;
    const first = Math.min(...semesters.map(({ period }) => Date.parse(period.start)));
    const last = Math.max(...semesters.map(({ period }) => Date.parse(period.end)));
    const time = Date.parse(date);
    if (time < first || time > last) return false;
    return !semesters.some(({ classes }) => classes.start <= date && date <= classes.end);
}

export function getSemester(semester: string): SemesterCalendar | undefined {
    return academicCalendar.semesters[semester];
}

export function listSemesters(): SemesterCalendar[] {
    return Object.values(academicCalendar.semesters);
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
