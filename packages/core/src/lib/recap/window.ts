import { listSemesters } from '../../calendar.ts';

/** O recap abre na virada do mês: nos últimos dias dele e nos primeiros do seguinte. */
const DAYS_BEFORE = 5;
const DAYS_AFTER = 5;

const DAY_MS = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** `2026-01` menos um mês é `2025-12`. */
export function shiftMonth(month: string, delta: number) {
    const [year = 1970, number = 1] = month.split('-').map(Number);
    return iso(Date.UTC(year, number - 1 + delta, 1)).slice(0, 7);
}

const daysIn = (month: string) =>
    new Date(Date.parse(`${shiftMonth(month, 1)}-01T00:00:00Z`) - DAY_MS).getUTCDate();

/** Há aula de semestre regular em algum dia do mês (férias e verão não contam). */
export const hasClasses = (month: string) =>
    listSemesters().some(
        ({ semester, classes }) =>
            !semester.endsWith('.4') &&
            classes.start <= `${month}-${daysIn(month)}` &&
            classes.end >= `${month}-01`
    );

/** O mês que o recap resume em `today` (`AAAA-MM-DD`), ou `null` fora da janela. */
export function recapMonth(
    today: string,
    { daysBefore = DAYS_BEFORE, daysAfter = DAYS_AFTER, alwaysOpen = false } = {}
): string | null {
    const month = today.slice(0, 7);
    const day = Number(today.slice(8, 10));
    let recapped: string | null = null;
    if (day <= daysAfter) recapped = shiftMonth(month, -1);
    else if (day > daysIn(month) - daysBefore) recapped = month;
    // para testar fora da janela: o mês em curso, ou o anterior se ele não tiver aula
    else if (alwaysOpen) recapped = hasClasses(month) ? month : shiftMonth(month, -1);
    return recapped && hasClasses(recapped) ? recapped : null;
}

/** Meses que dá para rever, do mais recente ao mais antigo; o atual só depois que abre. */
export function recapHistory(
    today: string,
    count = 12,
    window: Parameters<typeof recapMonth>[1] = {}
): string[] {
    const current = today.slice(0, 7);
    return Array.from({ length: count }, (_, index) => shiftMonth(current, -index)).filter(
        (month) => hasClasses(month) && (month !== current || recapMonth(today, window) === current)
    );
}
