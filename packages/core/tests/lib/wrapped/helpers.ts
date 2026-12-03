import type { WrappedSources } from '../../../src/lib/wrapped.ts';
import type {
    Classroom,
    ClassroomFrequency,
    ClassroomPost,
    Lesson
} from '../../../src/queries/classrooms.ts';
import type { UserProfile } from '../../../src/queries/me.ts';
import type { components } from '../../../src/queries/schema.gen.ts';

type ClassroomMembers = components['schemas']['ClassroomMembers'];
type ClassroomMember = components['schemas']['ClassroomMember'];

export const TODAY = '2026-12-03';

export const user: UserProfile = {
    name: 'MARIA DA SILVA',
    registration: '202600001',
    photo: null,
    bio: null,
    unit: null,
    course: { id: 1, name: 'ENGENHARIA DE SOFTWARE', shift: null },
    entry_semester: '2025.1',
    integralization: 40,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

export function classroom(
    id: string,
    overrides: Partial<Classroom> & { code?: string; hours?: number; unit?: string } = {}
): Classroom {
    const { code = `${id.toUpperCase()}1`, hours = 60, unit = 'FCTE', ...rest } = overrides;
    return {
        id,
        sigaa_id: 1,
        number: '01',
        semester: '2026.2',
        current: true,
        status: 'cursando',
        professors: [],
        subject: {
            code,
            name: `DISCIPLINA ${code}`,
            hours,
            unit: { id: 1, code: unit, name: unit }
        },
        ...rest
    };
}

export function lesson(
    occurred_on: string,
    status: Lesson['status'],
    start_time: string | null = '10:00:00',
    end_time: string | null = '11:50:00'
): Lesson {
    return {
        id: `${occurred_on}-${start_time}-${status}`,
        occurred_on,
        start_time,
        end_time,
        status,
        absences: status === 'falta' ? 2 : 0,
        marked: false
    };
}

export function frequency(lessons: Lesson[]): ClassroomFrequency {
    return {
        progress: { taught: lessons.length, total: lessons.length, percentage: 100 },
        frequency_status: 'registrada',
        lessons,
        totals: null
    };
}

/** `count` presenças seguidas a partir de `start`, em dias consecutivos. */
export const presences = (count: number, start = '2026-03-02', time = '10:00:00') =>
    Array.from({ length: count }, (_, index) => {
        const date = new Date(`${start}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + index);
        return lesson(date.toISOString().slice(0, 10), 'presente', time);
    });

export const student = (registration: string, name = `ALUNO ${registration}`): ClassroomMember => ({
    name,
    registration,
    photo: null
});

export const members = (students: ClassroomMember[]): ClassroomMembers => ({
    students,
    monitors: [],
    professors: []
});

export function post(type: ClassroomPost['type'], id: string): ClassroomPost {
    return { id, type, title: id, attachments: [] };
}

export function sources(overrides: Partial<WrappedSources> = {}): WrappedSources {
    return {
        year: 2026,
        today: TODAY,
        user,
        classrooms: [],
        frequencies: new Map(),
        members: new Map(),
        posts: new Map(),
        ...overrides
    };
}
