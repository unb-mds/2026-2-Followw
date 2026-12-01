import type { DailyMenu } from '@followw/core/queries/restaurant.ts';

import { fireEvent, render, screen } from '@testing-library/react-native';

import { MenuEmptyState } from '@/components/ru/MenuEmptyState';

jest.mock('lucide-react-native', () => ({ CalendarOff: 'View', UtensilsCrossed: 'View' }));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/ui/button', () => ({
    Button: ({ children, onPress }: { children: unknown; onPress: () => void }) => {
        const { Pressable } = require('react-native');
        return (
            <Pressable accessibilityRole="button" onPress={onPress}>
                {children}
            </Pressable>
        );
    }
}));

const lunch = { key: 'lunch' as const, label: 'Almoço', icon: 'View' as never };
const dinner = { key: 'dinner' as const, label: 'Jantar', icon: 'View' as never };
// 2026-12-02 é quarta-feira e 2026-12-05, sábado
const defaults = { date: '2026-12-02', meal: 'lunch' as const, campus: 'Darcy' as const };
const published = { date: '2026-12-03', lunch: [{ title: 'Prato' }] } as unknown as DailyMenu;

async function renderEmpty(
    props: Partial<Parameters<typeof MenuEmptyState>[0]>,
    onSelect = jest.fn()
) {
    await render(
        <MenuEmptyState
            menu={undefined}
            weekMenus={[]}
            selectedDate="2026-12-02"
            campus="Darcy"
            defaults={defaults}
            meal={lunch}
            onSelect={onSelect}
            {...props}
        />
    );
    return onSelect;
}

describe('estado vazio do cardápio do RU', () => {
    test('campus fechado no sábado explica o fim de semana', async () => {
        await renderEmpty({ campus: 'Gama', selectedDate: '2026-12-05' });
        expect(screen.getByText('Sem refeições aos fins de semana')).toBeTruthy();
    });

    test('Ceilândia explica que fecha aos domingos', async () => {
        await renderEmpty({ campus: 'Ceilandia', selectedDate: '2026-12-06' });
        expect(screen.getByText('Sem refeições aos domingos')).toBeTruthy();
    });

    test('refeição que o campus não oferece não propõe outro cardápio', async () => {
        await renderEmpty({
            campus: 'Fazenda',
            meal: dinner,
            weekMenus: [published]
        });
        expect(screen.getByText('Sem jantar neste campus')).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
    });

    test('cardápio não publicado leva ao dia mais próximo com pratos', async () => {
        const onSelect = await renderEmpty({ weekMenus: [published] });
        expect(screen.getByText('Cardápio não publicado')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button'));
        expect(onSelect).toHaveBeenCalledWith({ date: '2026-12-03', meal: 'lunch' });
        expect(screen.getByText('Ver cardápio disponível')).toBeTruthy();
    });
});
