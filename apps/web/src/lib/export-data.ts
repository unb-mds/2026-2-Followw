import type { components } from '@followw/core/queries/schema.gen.ts';

import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { apiClient } from '@followw/core/queries/client.ts';

import { localStorageRepository } from '#/lib/local-storage';

export type ServerAccountDataExport = components['schemas']['AccountDataExport'];

export interface DeviceExportData {
    theme: unknown;
    schedule: unknown;
    academic_simulation: unknown;
    recent_classrooms: unknown;
    seen_news: unknown;
}

export interface FullAccountDataExport extends ServerAccountDataExport {
    device: DeviceExportData;
}

export function readDeviceExportData(): DeviceExportData {
    return {
        theme: localStorageRepository.get(STORAGE_KEYS.THEME),
        schedule: localStorageRepository.get(STORAGE_KEYS.SCHEDULE),
        academic_simulation: localStorageRepository.get(STORAGE_KEYS.ACADEMIC_SIMULATION),
        recent_classrooms: localStorageRepository.get(STORAGE_KEYS.RECENT_CLASSROOMS),
        seen_news: localStorageRepository.get(STORAGE_KEYS.SEEN_NEWS)
    };
}

export function buildExportFilename(registration: string | null, exportedAt: string): string {
    const match = /^\d{4}-\d{2}-\d{2}/.exec(exportedAt);
    const date = match ? match[0] : new Date().toISOString().slice(0, 10);
    return registration
        ? `followw-dados-${registration}-${date}.json`
        : `followw-dados-${date}.json`;
}

export function triggerJsonDownload(filename: string, data: unknown): void {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

async function fetchServerAccountData(): Promise<ServerAccountDataExport> {
    const { data, error } = await apiClient.GET('/me/data');
    if (error || !data) {
        throw error ?? new Error('Não foi possível exportar seus dados.');
    }
    return data;
}

export async function exportAccountData(deps?: {
    fetchServerData?: () => Promise<ServerAccountDataExport>;
    download?: (filename: string, data: FullAccountDataExport) => void;
}): Promise<void> {
    const fetchServerData = deps?.fetchServerData ?? fetchServerAccountData;
    const download = deps?.download ?? triggerJsonDownload;

    const serverData = await fetchServerData();
    const payload: FullAccountDataExport = {
        ...serverData,
        device: readDeviceExportData()
    };
    const filename = buildExportFilename(serverData.profile.registration, serverData.exported_at);
    download(filename, payload);
}
