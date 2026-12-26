import { isGrade, type SimulatedGrades } from '@followw/core/lib/academic-simulation.ts';
import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { isTheme } from '@followw/core/lib/theme.ts';

import { localStorageRepository } from '#/lib/local-storage';
import { isPlannedList } from '#/lib/planned-schedule';
import { isRecentList } from '#/lib/recent-classrooms';

function isSimulation(value: unknown): value is SimulatedGrades {
    return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.values(value).every(
            (grade) => grade === null || (typeof grade === 'string' && isGrade(grade))
        )
    );
}

export function readDeviceExportData() {
    const theme = localStorageRepository.get(STORAGE_KEYS.THEME);
    const schedule = localStorageRepository.get(STORAGE_KEYS.SCHEDULE);
    const grades = localStorageRepository.get(STORAGE_KEYS.ACADEMIC_SIMULATION);
    const recent = localStorageRepository.get(STORAGE_KEYS.RECENT_CLASSROOMS);
    const seen = localStorageRepository.get(STORAGE_KEYS.SEEN_NEWS);
    return {
        theme: isTheme(theme) ? theme : null,
        schedule: isPlannedList(schedule) ? schedule : null,
        academic_simulation: isSimulation(grades) ? grades : null,
        recent_classrooms: isRecentList(recent) ? recent : null,
        seen_news: typeof seen === 'string' ? seen : null
    };
}

export function buildExportFilename(registration: string | null, exportedAt: string): string {
    const date = new Date(exportedAt).toLocaleDateString('en-CA', {
        timeZone: 'America/Sao_Paulo'
    });
    return registration
        ? `followw-dados-${registration}-${date}.json`
        : `followw-dados-${date}.json`;
}
