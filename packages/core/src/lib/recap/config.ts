/** Ajustes do recap, lidos das variáveis `VITE_RECAP_*` do build do web. */
export interface RecapConfig {
    enabled: boolean;
    daysBefore: number;
    daysAfter: number;
    alwaysOpen: boolean;
    /** Meses que dá para rever; 0 esconde o histórico. */
    historyMonths: number;
    share: boolean;
    maxSubjects: number;
    minLessons: number;
}

const read = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const flag = (value: unknown, fallback: boolean) => {
    const text = read(value).toLowerCase();
    if (['true', '1'].includes(text)) return true;
    if (['false', '0'].includes(text)) return false;
    return fallback;
};

/** Inteiro dentro da faixa; vazio ou inválido fica no padrão. */
const count = (value: unknown, fallback: number, min: number, max: number) => {
    const text = read(value);
    if (!/^\d+$/.test(text)) return fallback;
    return Math.min(max, Math.max(min, Number(text)));
};

export function readRecapConfig(env: Record<string, unknown>): RecapConfig {
    return {
        enabled: flag(env.VITE_RECAP_ENABLED, false),
        daysBefore: count(env.VITE_RECAP_DAYS_BEFORE, 5, 0, 15),
        daysAfter: count(env.VITE_RECAP_DAYS_AFTER, 5, 0, 15),
        alwaysOpen: flag(env.VITE_RECAP_ALWAYS_OPEN, false),
        historyMonths: count(env.VITE_RECAP_HISTORY_MONTHS, 12, 0, 24),
        share: flag(env.VITE_RECAP_SHARE, true),
        maxSubjects: count(env.VITE_RECAP_MAX_SUBJECTS, 5, 1, 20),
        minLessons: count(env.VITE_RECAP_MIN_LESSONS, 8, 1, 200)
    };
}
