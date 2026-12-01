import type { InstitutionalEvaluation } from '@followw/core/queries/institutional-evaluations.ts';

import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import type { UserProfile } from '#/queries/me';

import { TodayDashboard } from '#/components/home/TodayDashboard';

import { renderWithRouter } from '../../helpers/router';

const user: UserProfile = {
    name: 'Discente',
    registration: '251000000',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

const evaluation: InstitutionalEvaluation = {
    sigaa_id: 7,
    semester: '2026.2',
    title: 'Avaliação docente',
    respondent_profile: null,
    distance_learning: false,
    response_starts_on: '2026-11-19',
    response_ends_on: '2027-01-31',
    answered: false
};

function dashboard(profile: UserProfile | null, evaluations: InstitutionalEvaluation[] = []) {
    const day = { date: '2026-11-28', weekday: 6 };
    const client = new QueryClient();
    client.setQueryData(evaluationsQueryOptions.queryKey, evaluations);
    return renderWithRouter(
        <QueryClientProvider client={client}>
            <TodayDashboard user={profile} now={{ ...day, time: '08:00' }} day={day} label="Hoje" />
        </QueryClientProvider>
    );
}

test('atalho para avaliação institucional aparece com uma avaliação aberta e não respondida', () => {
    expect(dashboard(user, [evaluation])).toContain('href="/avaliacao-institucional"');
});

test.each<{ name: string; evaluations: InstitutionalEvaluation[] }>([
    { name: 'sem avaliações', evaluations: [] },
    { name: 'respondida', evaluations: [{ ...evaluation, answered: true }] },
    { name: 'encerrada', evaluations: [{ ...evaluation, response_ends_on: '2026-11-27' }] },
    { name: 'ainda não aberta', evaluations: [{ ...evaluation, response_starts_on: '2026-11-29' }] }
])('atalho para avaliação institucional não aparece $name', ({ evaluations }) => {
    expect(dashboard(user, evaluations)).not.toContain('Avaliação institucional');
});

test('atalho para avaliação institucional não aparece sem login', () => {
    expect(dashboard(null, [evaluation])).not.toContain('Avaliação institucional');
});
