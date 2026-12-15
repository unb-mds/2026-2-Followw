import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';

import RUPage from '@/app/(tabs)/ru';

import { fakeApi } from '../fakes';

const mockSetParams = jest.fn();
let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
    useLocalSearchParams: () => mockParams,
    useRouter: () => ({ setParams: mockSetParams, push: jest.fn() })
}));
jest.mock('lucide-react-native', () => ({
    ChevronLeft: 'View',
    ChevronRight: 'View',
    Coffee: 'View',
    Soup: 'View',
    UtensilsCrossed: 'View'
}));
jest.mock('@/components/Screen', () => ({
    Screen: ({ children }: { children: React.ReactNode }) => children
}));
jest.mock('@/components/HeaderBar', () => ({ HeaderBar: 'View', HeaderToggle: 'View' }));
jest.mock('@/components/BackToTodayBar', () => ({ BackToTodayBar: 'View' }));
jest.mock('@/components/ShareButton', () => ({ ShareButton: 'View' }));
jest.mock('@/components/WeekDayPicker', () => ({ WeekDayPicker: 'View' }));
jest.mock('@/components/ru/MealDetails', () => ({ MealDetails: 'View' }));
jest.mock('@/components/ru/MenuEmptyState', () => ({ MenuEmptyState: 'View' }));
jest.mock('@/components/ru/RestaurantAccount', () => ({ RestaurantAccount: 'View' }));
jest.mock('@/components/LoadingSkeleton', () => ({
    LinesSkeleton: 'View',
    LoadingSkeleton: 'View',
    repeat: () => null
}));
jest.mock('@/components/ui/button', () => ({ Button: require('react-native').Pressable }));
jest.mock('@/components/ui/card', () => ({
    Card: require('react-native').View,
    CardContent: require('react-native').View
}));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/label', () => ({ Label: require('react-native').Text }));
jest.mock('@/components/ui/select', () => ({
    Select: require('react-native').View,
    SelectContent: require('react-native').View,
    SelectItem: require('react-native').View,
    SelectTrigger: require('react-native').View,
    SelectValue: require('react-native').Text
}));
jest.mock('@/components/ui/tabs', () => ({
    Tabs: require('react-native').View,
    TabsContent: require('react-native').View,
    TabsList: require('react-native').View,
    TabsTrigger: require('react-native').View
}));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/lib/motion', () => ({
    SlideSwitch: ({ children }: { children: React.ReactNode }) => children,
    useSlideDirection: () => 0
}));
jest.mock('@/lib/share', () => ({ share: jest.fn() }));
jest.mock('@/queries/restaurant-share', () => ({ shareMenuImage: jest.fn() }));

describe('parâmetros de link no RU', () => {
    let eject: () => void;

    beforeEach(() => {
        mockSetParams.mockClear();
        mockParams = {};
    });

    afterEach(() => eject());

    test('aplica o campus vindo no link ao consultar o cardápio e limpa os parâmetros', async () => {
        const today = nowInBrasilia().date;
        mockParams = { date: today, meal: 'dinner', campus: 'Gama' };
        const { api, eject: stop } = fakeApi(() => Response.json([]));
        eject = stop;
        const client = new QueryClient({
            defaultOptions: { queries: { retry: false } }
        });
        client.setQueryData(meQueryOptions.queryKey, null);

        await render(
            <QueryClientProvider client={client}>
                <RUPage />
            </QueryClientProvider>
        );

        await waitFor(() => expect(api.requests.length).toBeGreaterThan(0));
        const urls = api.requests.map((request) => new URL(request.url));
        expect(urls.some((url) => url.searchParams.get('campus') === 'Gama')).toBe(true);
        expect(mockSetParams).toHaveBeenCalledWith({
            date: undefined,
            meal: undefined,
            campus: undefined
        });
    });
});
