// oxlint-disable typescript/no-unsafe-type-assertion -- respostas de teste com só o que o recap lê
import type { Classroom, ClassroomFrequency } from '@followw/core/queries/classrooms.ts';
import type { Middleware } from 'openapi-fetch';

import {
    allClassroomsQueryOptions,
    classroomFrequencyQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from 'bun:test';

import { useRecap, useWarmAttendance } from '#/lib/recap';
import { recapConfig } from '#/lib/recap-config';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const realConfig = { ...recapConfig };
let asked = 0;
let running = 0;
let together = 0;

// o SIGAA fora do ar para quem não tem resposta guardada
const unavailable: Middleware = {
    async onRequest() {
        asked += 1;
        together = Math.max(together, ++running);
        await new Promise((resolve) => setTimeout(resolve, 20));
        running -= 1;
        return Response.json({ detail: 'fora do ar' }, { status: 502 });
    }
};

beforeAll(() => Object.assign(recapConfig, { enabled: true, alwaysOpen: true, minLessons: 1 }));
afterAll(() => Object.assign(recapConfig, realConfig));

beforeEach(() => {
    setSystemTime(new Date('2026-09-20T12:00:00-03:00'));
    asked = 0;
    together = 0;
    apiClient.use(unavailable);
});
afterEach(() => {
    dom.testing.cleanup();
    setSystemTime();
    apiClient.eject(unavailable);
});

const classroom = (id: string) =>
    ({
        id,
        number: '01',
        semester: '2026.2',
        current: true,
        status: null,
        schedule: '24M12',
        professors: [],
        subject: { code: id, name: id }
    }) as unknown as Classroom;

const lesson = (day: string) => ({
    occurred_on: day,
    start_time: '08:00',
    end_time: '09:50',
    status: 'presente',
    absences: 0,
    marked: false
});
const frequency = {
    lessons: [lesson('2026-09-02'), lesson('2026-09-09')]
} as unknown as ClassroomFrequency;

function show(saved: string[], node: React.ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(allClassroomsQueryOptions.queryKey, [classroom('a'), classroom('b')]);
    for (const id of saved)
        client.setQueryData(classroomFrequencyQueryOptions(id).queryKey, frequency);
    return dom.testing.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

function Probe() {
    const { recap, loading, progress } = useRecap({ enabled: true, attendance: true });
    if (loading) return <p>esperando</p>;
    return (
        <p>
            {progress.answered}/{progress.total} presença: {recap?.attendance ? 'sim' : 'não'}
        </p>
    );
}

test('com todas as turmas respondidas, o recap traz a presença sem ir à rede', () => {
    const page = show(['a', 'b'], <Probe />);
    expect(page.getByText('2/2 presença: sim')).toBeTruthy();
    expect(asked).toBe(0);
});

test('uma turma sem resposta não vira porcentagem parcial nem é pedida de novo', async () => {
    const page = show(['a'], <Probe />);
    await dom.testing.waitFor(() => expect(page.getByText('2/2 presença: não')).toBeTruthy());
    expect(asked).toBe(1);
});

function Warm() {
    useWarmAttendance(['a', 'b']);
    return null;
}

test('a frequência é adiantada uma turma de cada vez', async () => {
    show([], <Warm />);
    await dom.testing.waitFor(() => expect(asked).toBe(2), { timeout: 4000 });
    expect(together).toBe(1);
});
