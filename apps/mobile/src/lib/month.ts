export const MONTHS = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
];

export const MONTHS_SHORT = [
    'jan',
    'fev',
    'mar',
    'abr',
    'mai',
    'jun',
    'jul',
    'ago',
    'set',
    'out',
    'nov',
    'dez'
];

export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

// mês como `YYYY-MM`, comparável como texto
export const monthOf = (iso: string) => iso.slice(0, 7);

export function shiftMonth(month: string, delta: number) {
    const [year, index] = month.split('-').map(Number);
    const total = year * 12 + index - 1 + delta;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function monthIndex(month: string) {
    const [year, index] = month.split('-').map(Number);
    return year * 12 + index - 1;
}

export function monthFromIndex(total: number) {
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function monthCaption(month: string) {
    const [year, index] = month.split('-').map(Number);
    return `${MONTHS[index - 1]} de ${year}`;
}

function isoDate(year: number, month: number, day: number) {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Semanas do mês (domingo a sábado), com `null` fora dele (ou as datas adjacentes se `includeOutsideDays`). */
export function monthWeeks(month: string): (string | null)[][];
export function monthWeeks(month: string, options: { includeOutsideDays: true }): string[][];
export function monthWeeks(month: string, options?: { includeOutsideDays?: boolean }) {
    const [year, index] = month.split('-').map(Number);
    const first = new Date(Date.UTC(year, index - 1, 1)).getUTCDay();
    const length = new Date(Date.UTC(year, index, 0)).getUTCDate();

    const leading: (string | null)[] = [];
    if (options?.includeOutsideDays) {
        const prevMonth = shiftMonth(month, -1);
        const [prevYear, prevIndex] = prevMonth.split('-').map(Number);
        const prevLength = new Date(Date.UTC(prevYear, prevIndex, 0)).getUTCDate();
        for (let i = first - 1; i >= 0; i--) {
            leading.push(isoDate(prevYear, prevIndex, prevLength - i));
        }
    } else {
        for (let i = 0; i < first; i++) leading.push(null);
    }

    const current = Array.from({ length }, (_, day) => isoDate(year, index, day + 1));
    const cells: (string | null)[] = [...leading, ...current];
    const trailingCount = (7 - (cells.length % 7)) % 7;

    if (options?.includeOutsideDays) {
        const nextMonth = shiftMonth(month, 1);
        const [nextYear, nextIndex] = nextMonth.split('-').map(Number);
        for (let day = 1; day <= trailingCount; day++) {
            cells.push(isoDate(nextYear, nextIndex, day));
        }
    } else {
        for (let i = 0; i < trailingCount; i++) cells.push(null);
    }

    const weeks: (string | null)[][] = [];
    for (let start = 0; start < cells.length; start += 7) {
        weeks.push(cells.slice(start, start + 7));
    }
    return weeks;
}

export function dayLabel(iso: string) {
    const [, month, day] = iso.split('-').map(Number);
    return `${day} de ${MONTHS[month - 1]}`;
}

export function longDayLabel(iso: string) {
    const [year, month, day] = iso.split('-').map(Number);
    return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

export function shortDayLabel(iso: string) {
    const [, month, day] = iso.split('-').map(Number);
    return `${day} de ${MONTHS_SHORT[month - 1]}.`;
}
