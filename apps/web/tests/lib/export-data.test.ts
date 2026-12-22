import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
    buildExportFilename,
    exportAccountData,
    readDeviceExportData,
    type ServerAccountDataExport
} from '#/lib/export-data';
import { localStorageRepository } from '#/lib/local-storage';

import { MemoryStorage } from '../helpers/memory-storage';

const SERVER_PAYLOAD: ServerAccountDataExport = {
    exported_at: '2026-12-22T18:00:00Z',
    profile: {
        name: 'Ana Estudante',
        registration: '251000000',
        old_registration: null,
        photo: null,
        email: 'ana@unb.br',
        bio: null,
        course: null,
        curriculum: null,
        entry_semester: '2025.1',
        integralization: 40,
        workload: null,
        ira: 4.2,
        mp: 4.4,
        level: 'Graduação',
        registered_at: '2026-01-01T00:00:00Z',
        settings: { displayName: 'Ana' },
        synced_at: {
            profile: null,
            classrooms: null,
            grades: null,
            dashboard: null,
            transcript: null
        },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z'
    },
    classrooms: [],
    transcript: { approvals: [], completed_subjects: [] },
    badges: [],
    oauth_grants: [],
    oauth_clients: [],
    last_deletion_at: null
};

describe('export-data', () => {
    let memoryStorage: MemoryStorage;
    let originalWindow: typeof globalThis.window | undefined;

    beforeEach(() => {
        originalWindow = globalThis.window;
        memoryStorage = new MemoryStorage();
        Object.defineProperty(globalThis, 'window', {
            value: { localStorage: memoryStorage },
            writable: true,
            configurable: true
        });
    });

    afterEach(() => {
        if (originalWindow === undefined) {
            Reflect.deleteProperty(globalThis, 'window');
        } else {
            Object.defineProperty(globalThis, 'window', {
                value: originalWindow,
                writable: true,
                configurable: true
            });
        }
    });

    test('lê os dados locais do navegador omitindo student-card', () => {
        localStorageRepository.set(STORAGE_KEYS.THEME, 'dark');
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, [{ code: 'FGA0158' }]);
        localStorageRepository.set(STORAGE_KEYS.ACADEMIC_SIMULATION, { FGA0158: 'SS' });
        localStorageRepository.set(STORAGE_KEYS.RECENT_CLASSROOMS, ['turma-1']);
        localStorageRepository.set(STORAGE_KEYS.SEEN_NEWS, ['noticia-1']);
        localStorageRepository.set(STORAGE_KEYS.STUDENT_CARD, {
            registration: '251000000',
            credentials: { token: 'TOKEN-SECRETO-RU', valid_until: '2027-03-01' },
            updatedAt: 123
        });

        const device = readDeviceExportData();

        expect(device).toEqual({
            theme: 'dark',
            schedule: [{ code: 'FGA0158' }],
            academic_simulation: { FGA0158: 'SS' },
            recent_classrooms: ['turma-1'],
            seen_news: ['noticia-1']
        });
        expect(JSON.stringify(device)).not.toContain('TOKEN-SECRETO-RU');
        expect(JSON.stringify(device)).not.toContain('student-card');
    });

    test('retorna null para chaves ausentes ou corrompidas no storage', () => {
        memoryStorage.setItem(`followw:${STORAGE_KEYS.SCHEDULE}`, '{json-invalido');

        expect(readDeviceExportData()).toEqual({
            theme: null,
            schedule: null,
            academic_simulation: null,
            recent_classrooms: null,
            seen_news: null
        });
    });

    test('gera nome de arquivo com matrícula e data da exportação', () => {
        expect(buildExportFilename('251000000', '2026-12-22T18:00:00Z')).toBe(
            'followw-dados-251000000-2026-12-22.json'
        );
        expect(buildExportFilename(null, '2026-12-22T18:00:00Z')).toBe(
            'followw-dados-2026-12-22.json'
        );
    });

    test('combina dados da API com dados locais e dispara download', async () => {
        localStorageRepository.set(STORAGE_KEYS.THEME, 'light');
        const downloaded: Array<{ filename: string; data: unknown }> = [];

        await exportAccountData({
            fetchServerData: async () => SERVER_PAYLOAD,
            download: (filename, data) => {
                downloaded.push({ filename, data });
            }
        });

        expect(downloaded).toHaveLength(1);
        expect(downloaded[0]?.filename).toBe('followw-dados-251000000-2026-12-22.json');
        expect(downloaded[0]?.data).toEqual({
            ...SERVER_PAYLOAD,
            device: {
                theme: 'light',
                schedule: null,
                academic_simulation: null,
                recent_classrooms: null,
                seen_news: null
            }
        });
    });

    test('propaga erro da API sem disparar download', async () => {
        let called = false;

        const error = await exportAccountData({
            fetchServerData: async () => {
                throw new Error('Falha HTTP');
            },
            download: () => {
                called = true;
            }
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect(error instanceof Error ? error.message : '').toBe('Falha HTTP');
        expect(called).toBe(false);
    });
});
