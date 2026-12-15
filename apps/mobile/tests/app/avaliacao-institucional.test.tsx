import type { InstitutionalEvaluation } from '@followw/core/queries/institutional-evaluations.ts';
import type { components } from '@followw/core/queries/schema.gen.ts';

import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import QuestionnaireScreen from '@/app/avaliacao-institucional/[id]';

import { fakeApi } from '../fakes';

jest.mock('expo-router', () => ({
    useLocalSearchParams: () => ({ id: '42' }),
    useRouter: () => ({ replace: jest.fn() })
}));
jest.mock('lucide-react-native', () => ({ CircleCheck: 'View' }));
jest.mock('@/components/Screen', () => ({
    Screen: ({ children }: { children: React.ReactNode }) => children
}));
jest.mock('@/components/HeaderBar', () => ({ BackHeader: 'View' }));
jest.mock('@/components/ErrorState', () => ({ ErrorCard: 'View', ErrorState: 'View' }));
jest.mock('@/components/LoadingSkeleton', () => ({
    CardSkeleton: 'View',
    LoadingSkeleton: 'View'
}));
jest.mock('@/components/NotFoundPage', () => ({ NotFoundPage: 'View' }));
jest.mock('@/components/auth/LoginRedirect', () => ({ LoginRedirect: 'View' }));
jest.mock('@/components/institutional-evaluation/EvaluationForm', () => ({
    EvaluationForm: 'View'
}));
jest.mock('@/components/ui/button', () => ({ Button: require('react-native').Pressable }));
jest.mock('@/components/ui/card', () => ({ Card: require('react-native').View }));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));

const user = { registration: '251000000' } as components['schemas']['UserProfile'];
const evaluation: InstitutionalEvaluation = {
    sigaa_id: 42,
    semester: '2026.2',
    title: 'Avaliação 2026.2',
    respondent_profile: 'Discente',
    distance_learning: false,
    response_starts_on: '2026-11-01',
    response_ends_on: '2026-11-30',
    answered: true
};

describe('questionário da avaliação institucional', () => {
    let eject: () => void;
    afterEach(() => eject());

    test('não consulta o questionário quando o cache da lista já indica que foi respondida', async () => {
        const { api, eject: stop } = fakeApi(() => Response.json({ detail: 'não deveria chamar' }));
        eject = stop;
        const client = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: Infinity } }
        });
        client.setQueryData(meQueryOptions.queryKey, user);
        client.setQueryData(evaluationsQueryOptions.queryKey, [evaluation]);

        await render(
            <QueryClientProvider client={client}>
                <QuestionnaireScreen />
            </QueryClientProvider>
        );

        expect(screen.getByText('Esta avaliação já foi respondida.')).toBeTruthy();
        expect(api.requests).toHaveLength(0);
    });
});
