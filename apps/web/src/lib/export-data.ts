import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { isGrade, type SimulatedGrades } from '@followw/core/lib/academic-simulation.ts';
import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { isTheme } from '@followw/core/lib/theme.ts';

import { localStorageRepository } from '#/lib/local-storage';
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isNullableString = (value: unknown) => value == null || typeof value === 'string';

function isProfessor(value: unknown) {
    return (
        isRecord(value) &&
        typeof value.name === 'string' &&
        [value.siape, value.photo, value.email].every(isNullableString)
    );
}

function isSchedule(value: unknown): value is PlannedClass[] {
    return (
        Array.isArray(value) &&
        value.every(
            (item) =>
                isRecord(item) &&
                [item.code, item.name, item.number, item.semester].every(
                    (v) => typeof v === 'string'
                ) &&
                (item.hours == null || Number.isFinite(item.hours)) &&
                [item.schedule, item.room].every(isNullableString) &&
                [item.sigaa_id, item.vacancies, item.occupied].every(
                    (v) => v == null || Number.isFinite(v)
                ) &&
                Array.isArray(item.professors) &&
                item.professors.every(isProfessor)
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
        schedule: isSchedule(schedule) ? schedule : null,
        academic_simulation: isSimulation(grades) ? grades : null,
        recent_classrooms: isRecentList(recent) ? recent : null,
        seen_news: typeof seen === 'string' ? seen : null
    };
}

export function buildExportFilename(registration: string | null, exportedAt: string): string {
    const match = /^\d{4}-\d{2}-\d{2}/.exec(exportedAt);
    const date = match ? match[0] : new Date().toISOString().slice(0, 10);
    return registration
        ? `followw-dados-${registration}-${date}.json`
        : `followw-dados-${date}.json`;
}
