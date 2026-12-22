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

/** O mês que o recap resume em `today` (`AAAA-MM-DD`), ou `null` fora da janela. */
export function recapMonth(today: string): string | null {
    const month = today.slice(0, 7);
    const day = Number(today.slice(8, 10));
    if (day <= DAYS_AFTER) return shiftMonth(month, -1);
    return day > daysIn(month) - DAYS_BEFORE ? month : null;
}
