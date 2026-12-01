import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import type { UserProfile } from '#/queries/me';

import { TodayDashboard } from '#/components/home/TodayDashboard';

import { renderWithRouter } from '../../helpers/router';

const user: UserProfile = {
    name: 'DISCENTE DA SILVA',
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

function dashboard(profile: UserProfile | null) {
    const day = { date: '2026-11-28', weekday: 6 };
    return renderWithRouter(
        <QueryClientProvider client={new QueryClient()}>
            <TodayDashboard user={profile} now={{ ...day, time: '08:00' }} day={day} label="Hoje" />
        </QueryClientProvider>
    );
}

test('logado, o banner do tema saúda pelo primeiro nome', () => {
    const markup = dashboard(user);

    expect(markup).toContain('Olá, Discente!');
    expect(markup).toMatch(/data-theme-slot="christmas"[^>]*>[^]*Olá, Discente!/);
});

test('sem login, o banner convida a entrar em vez de saudar', () => {
    const markup = dashboard(null);

    expect(markup).not.toContain('Olá,');
    expect(markup).toContain('Entrar com SIGAA');
});
