import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { describe, expect, test } from 'bun:test';

import { buildExportFilename, readDeviceExportData } from '#/lib/export-data';
import { localStorageRepository, STORAGE_PREFIX } from '#/lib/local-storage';

import { useDom } from '../helpers/dom';

useDom();

describe('export-data', () => {
    test('lê os dados locais do navegador omitindo student-card', () => {
        const schedule: PlannedClass[] = [
            {
                code: 'FGA0158',
                name: 'OO',
                semester: '2026.2',
                number: '01',
                hours: 60,
                professors: [{ name: 'Docente', siape: null, email: null, photo: null }]
            }
        ];
        const recent = [{ id: 'turma-1', code: 'FGA0158', name: 'OO' }];
        localStorageRepository.set(STORAGE_KEYS.THEME, 'dark');
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, schedule);
        localStorageRepository.set(STORAGE_KEYS.ACADEMIC_SIMULATION, { FGA0158: 'SS' });
        localStorageRepository.set(STORAGE_KEYS.RECENT_CLASSROOMS, recent);
        localStorageRepository.set(STORAGE_KEYS.SEEN_NEWS, 'turma-1:noticia-1');
        localStorageRepository.set(STORAGE_KEYS.STUDENT_CARD, {
            registration: '251000000',
            credentials: { token: 'TOKEN-SECRETO-RU', valid_until: '2027-03-01' },
            updatedAt: 123
        });

        const device = readDeviceExportData();

        expect(device).toEqual({
            theme: 'dark',
            schedule,
            academic_simulation: { FGA0158: 'SS' },
            recent_classrooms: recent,
            seen_news: 'turma-1:noticia-1'
        });
        expect(JSON.stringify(device)).not.toContain('TOKEN-SECRETO-RU');
        expect(JSON.stringify(device)).not.toContain('student-card');
    });

    test('exporta a grade que o app aceita, mesmo com turma em formato antigo', () => {
        localStorage.clear();
        const schedule = [
            {
                code: 'FGA0158',
                name: 'OO',
                semester: '2026.2',
                number: '01',
                professors: [{ name: 'Docente' }]
            },
            { code: 'MAT0025', semester: '2026.2', number: '02' }
        ];
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, schedule);

        const saved: unknown = readDeviceExportData().schedule;
        expect(saved).toEqual(schedule);
    });

    test('retorna null para chaves ausentes ou corrompidas no storage', () => {
        localStorage.clear();
        localStorage.setItem(`${STORAGE_PREFIX}${STORAGE_KEYS.THEME}`, '{json-invalido');
        localStorageRepository.set(STORAGE_KEYS.SCHEDULE, [{ code: 'FGA0158', name: 'OO' }]);
        localStorageRepository.set(STORAGE_KEYS.RECENT_CLASSROOMS, ['turma-1']);
        localStorageRepository.set(STORAGE_KEYS.ACADEMIC_SIMULATION, { FGA0158: 'XX' });
        localStorageRepository.set(STORAGE_KEYS.SEEN_NEWS, ['noticia-1']);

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

    test('usa a data de Brasília no nome do arquivo', () => {
        expect(buildExportFilename(null, '2026-12-23T02:59:00Z')).toBe(
            'followw-dados-2026-12-22.json'
        );
        expect(buildExportFilename(null, '2026-12-23T03:00:00Z')).toBe(
            'followw-dados-2026-12-23.json'
        );
    });
});
