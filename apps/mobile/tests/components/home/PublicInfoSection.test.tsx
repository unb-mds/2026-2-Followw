import type { DailyMenu } from '@followw/core/queries/restaurant.ts';

import { fireEvent, render, screen } from '@testing-library/react-native';

import { PublicInfoSection } from '@/components/home/PublicInfoSection';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('lucide-react-native', () => ({
    Coffee: 'View',
    Soup: 'View',
    UtensilsCrossed: 'View'
}));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/card', () => ({ Card: require('react-native').View }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/ui/skeleton', () => ({ Skeleton: 'View' }));
jest.mock('@/components/SectionHeader', () => {
    const { Text, View } = require('react-native');
    return {
        SectionHeader: ({ title, actionLabel }: { title: string; actionLabel?: string }) => (
            <View>
                <Text>{title}</Text>
                {actionLabel && <Text>{actionLabel}</Text>}
            </View>
        )
    };
});

const menus: DailyMenu[] = [
    {
        date: '2026-10-05',
        breakfast: [{ key: 'main_dish', name: 'Prato Principal', items: ['Pão com queijo'] }],
        lunch: [{ key: 'main_dish', name: 'Prato Principal', items: ['Frango grelhado'] }],
        dinner: [{ key: 'main_dish', name: 'Prato Principal', items: ['Sopa de legumes'] }]
    }
];

const now = { weekday: 2, date: '2026-10-05', time: '10:00' };

describe('seção do RU no início', () => {
    beforeEach(() => mockNavigate.mockClear());

    test('no dia de hoje destaca a próxima refeição e abre o RU na refeição correspondente', async () => {
        await render(
            <PublicInfoSection
                campus="Darcy"
                menus={menus}
                day="Segunda"
                date="2026-10-05"
                now={now}
            />
        );

        expect(screen.getByText('Ver cardápio')).toBeTruthy();
        expect(screen.getByText('Almoço')).toBeTruthy();
        expect(screen.getByText('Frango grelhado')).toBeTruthy();
        expect(screen.getByText('Campus Darcy Ribeiro')).toBeTruthy();

        await fireEvent.press(screen.getByLabelText('Ver cardápio do RU'));
        expect(mockNavigate).toHaveBeenCalledWith({
            pathname: '/ru',
            params: { date: '2026-10-05', meal: 'lunch' }
        });
    });

    test('em outro dia lista os pratos principais disponíveis', async () => {
        await render(
            <PublicInfoSection
                campus="Darcy"
                menus={menus}
                day="Segunda"
                date="2026-10-05"
                now={{ weekday: 1, date: '2026-10-04', time: '10:00' }}
            />
        );

        expect(screen.getByText('Pratos principais · Segunda')).toBeTruthy();
        expect(screen.getByText('Pão com queijo')).toBeTruthy();
        expect(screen.getByText('Frango grelhado')).toBeTruthy();
        expect(screen.getByText('Sopa de legumes')).toBeTruthy();
    });

    test('sem cardápio publicado hoje exibe aviso da refeição', async () => {
        await render(
            <PublicInfoSection campus="Gama" menus={[]} day="Segunda" date="2026-10-05" now={now} />
        );

        expect(screen.getByText('Ainda não há pratos divulgados para esta refeição.')).toBeTruthy();
    });

    test('outro dia sem cardápio exibe aviso para o dia inteiro e respeita campus fechado', async () => {
        await render(
            <PublicInfoSection
                campus="Ceilandia"
                menus={[]}
                day="Sábado"
                date="2026-10-10"
                now={now}
            />
        );
        expect(screen.getByText('Ainda não há pratos divulgados para este dia.')).toBeTruthy();

        await render(
            <PublicInfoSection
                campus="Ceilandia"
                menus={[]}
                day="Domingo"
                date="2026-10-11"
                now={now}
            />
        );
        expect(screen.getByText('Este campus não abre aos domingos.')).toBeTruthy();
    });
});
