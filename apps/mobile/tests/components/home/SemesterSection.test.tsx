import type { InstitutionalEvaluation } from '@followw/core/queries/institutional-evaluations.ts';

import * as calendar from '@followw/core/calendar.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { SemesterSection } from '@/components/home/SemesterSection';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('lucide-react-native', () => ({
    CalendarDays: 'View',
    ChevronRight: 'View',
    ClipboardList: 'View'
}));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/card', () => ({ Card: require('react-native').View }));
jest.mock('@/components/ui/badge', () => ({ Badge: require('react-native').View }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/SectionHeader', () => {
    const { Text } = require('react-native');
    return { SectionHeader: ({ title }: { title: string }) => <Text>{title}</Text> };
});

const semester: calendar.SemesterCalendar = {
    semester: '2026.2',
    name: '2º semestre de 2026',
    period: { start: '2026-08-01', end: '2026-12-20' },
    classes: { start: '2026-08-10', end: '2026-12-10', instructional_days: 100 },
    events: []
};

function mount(today: string, loggedIn: boolean, evaluations: InstitutionalEvaluation[] = []) {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } }
    });
    client.setQueryData(evaluationsQueryOptions.queryKey, evaluations);
    return render(
        <QueryClientProvider client={client}>
            <SemesterSection today={today} loggedIn={loggedIn} />
        </QueryClientProvider>
    );
}

describe('seção do semestre no início', () => {
    beforeEach(() => {
        mockPush.mockClear();
        jest.spyOn(calendar, 'getActiveSemester').mockReturnValue(semester);
    });

    afterEach(() => jest.restoreAllMocks());

    test('alterna entre contagem regressiva e porcentagem e atualiza o rótulo de acessibilidade', async () => {
        await mount('2026-10-10', false);
        expect(screen.getByText('2026.2')).toBeTruthy();
        expect(screen.getByText('até o fim das aulas')).toBeTruthy();

        await fireEvent.press(screen.getByLabelText('Mostrar porcentagem do período de aulas'));
        expect(screen.getByText('do período de aulas')).toBeTruthy();

        await fireEvent.press(screen.getByLabelText('Mostrar dias restantes do período de aulas'));
        expect(screen.getByText('até o fim das aulas')).toBeTruthy();

        await fireEvent.press(screen.getByLabelText('Calendário'));
        expect(mockPush).toHaveBeenCalledWith('/calendario');
    });

    test('antes do início das aulas conta os dias até elas começarem', async () => {
        await mount('2026-08-05', false);
        expect(screen.getByText('5')).toBeTruthy();
        expect(screen.getByText('até o início das aulas')).toBeTruthy();
    });

    test('mostra avaliação institucional aberta com status pendente e concluída', async () => {
        await mount('2026-11-15', true, [
            {
                sigaa_id: 10,
                title: 'Avaliação 2026.2',
                semester: '2026.2',
                respondent_profile: 'Discente',
                distance_learning: false,
                response_starts_on: '2026-11-01',
                response_ends_on: '2026-11-30',
                answered: false
            },
            {
                sigaa_id: 11,
                title: 'Avaliação antiga',
                semester: '2026.2',
                respondent_profile: 'Discente',
                distance_learning: false,
                response_starts_on: '2026-11-01',
                response_ends_on: '2026-11-30',
                answered: true
            }
        ]);

        expect(screen.getByText('Pendente')).toBeTruthy();
        expect(screen.getByText('Concluída')).toBeTruthy();

        await fireEvent.press(screen.getByLabelText('Responder Avaliação 2026.2'));
        expect(mockPush).toHaveBeenCalledWith({
            pathname: '/avaliacao-institucional/[id]',
            params: { id: 10 }
        });
    });
});
