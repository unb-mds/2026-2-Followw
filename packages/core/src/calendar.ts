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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Datas dentro do calendário, mas fora de qualquer período de aulas (férias, matrículas, entre semestres). */
export function isOutsideClassPeriod(date: string): boolean {
    if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(date))) return false;
    const semesters = listSemesters();
    if (!semesters.length) return false;
    let first = semesters[0].period.start;
    let last = semesters[0].period.end;
    for (const { period } of semesters) {
        if (period.start < first) first = period.start;
        if (period.end > last) last = period.end;
    }
    if (date < first || date > last) return false;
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

const ENROLLMENT_WINDOWS: ReadonlySet<string | undefined> = new Set([
    'regular_enrollment',
    're_enrollment_period',
    'extraordinary_enrollment'
]);

const ENROLLMENT_RESULTS: ReadonlySet<string | undefined> = new Set([
    'enrollment_results',
    're_enrollment_results'
]);

/** Data e hora de Brasília, comparáveis com as do calendário. */
const calendarTime = (date: Date) =>
    date.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);

export interface OpenEnrollment {
    semester: string;
    endDate: string;
    endTime: string;
}

/** Semestre com matrícula, rematrícula ou extraordinária aberta agora, no horário de Brasília. */
export function getOpenEnrollment(date: Date = new Date()): OpenEnrollment | undefined {
    const now = calendarTime(date);
    for (const { semester, events } of listSemesters()) {
        for (const { id, start_date, start_time, end_date, end_time } of events) {
            const endTime = end_time ?? '23:59';
            if (
                ENROLLMENT_WINDOWS.has(id) &&
                `${start_date} ${start_time ?? '00:00'}` <= now &&
                now <= `${end_date} ${endTime}`
            )
                return { semester, endDate: end_date, endTime };
        }
    }
    return undefined;
}

const VACATION_SEMESTER_SUFFIX = '.4';

/** A matrícula aberta no Followw para o discente: só férias (`.4`) e situação `active`. */
export function getStudentEnrollment(status: string | null | undefined, date: Date = new Date()) {
    if (status && status !== 'active') return undefined;
    const open = getOpenEnrollment(date);
    return open?.semester.endsWith(VACATION_SEMESTER_SUFFIX) ? open : undefined;
}

/** Consulta o comprovante desde a abertura das férias até o início das aulas, incluindo o resultado. */
export function vacationReceiptSemester(date = new Date()) {
    const now = calendarTime(date);
    return listSemesters().find(({ semester, events, classes }) => {
        if (!semester.endsWith('.4') || now.slice(0, 10) > classes.start) return false;
        const start = events.find(({ id }) => id === 'regular_enrollment');
        return start && now >= `${start.start_date} ${start.start_time ?? '00:00'}`;
    })?.semester;
}

/** Em processamento até o próximo resultado; a extraordinária não tem um, então vale até ela fechar. */
export function isEnrollmentProcessing(
    semester: string,
    submittedAt: string,
    date: Date = new Date()
): boolean {
    const submitted = new Date(submittedAt);
    const result = getSemester(semester)
        ?.events.filter(({ id }) => ENROLLMENT_RESULTS.has(id))
        .map(({ end_date, end_time }) => `${end_date} ${end_time ?? '23:59'}`)
        .toSorted()
        .find((end) => end >= calendarTime(submitted));
    const open = getOpenEnrollment(submitted);
    const end = result ?? (open?.semester === semester && `${open.endDate} ${open.endTime}`);
    return Boolean(end) && calendarTime(date) <= end;
}

function enrollmentStarted(semester: string, date: Date): boolean {
    const event = getSemester(semester)?.events.find(({ id }) => id === 'regular_enrollment');
    if (!event) return false;
    return `${event.start_date} ${event.start_time ?? '00:00'}` <= calendarTime(date);
}

/** Na virada do ano, oferece o próximo semestre, o verão e, até abrir a matrícula do verão, o 2º. */
export function getOfferSemesters(date: Date = new Date()): string[] {
    const current = getCurrentSemester(date);
    if (!current) return [];
    const vacation = current.semester.endsWith('.4')
        ? current.semester
        : current.semester.endsWith('.2')
          ? current.semester.replace(/\.2$/, '.4')
          : null;
    if (!vacation || !getSemester(vacation)) return [];
    const next = `${Number(vacation.slice(0, 4)) + 1}.1`;
    if (enrollmentStarted(vacation, date)) return [next, vacation];
    return [next, vacation, vacation.replace(/\.4$/, '.2')];
}

export function getCurrentOrNextClassSemester(
    today: string,
    semesters: readonly SemesterCalendar[] = listSemesters()
) {
    let next: SemesterCalendar | undefined;
    for (const semester of semesters) {
        const { start, end } = semester.classes;
        if (end < today) continue;
        if (start <= today) return semester;
        if (!next || start < next.classes.start) next = semester;
    }
    return next;
}

/** A oferta pode incluir o próximo semestre antes de suas datas entrarem no calendário. */
export function searchSemester(
    value: string | null,
    options: readonly string[],
    date = new Date()
) {
    if (value && options.includes(value)) return value;
    const today = date.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    return getCurrentOrNextClassSemester(today)?.semester ?? options[0];
}
