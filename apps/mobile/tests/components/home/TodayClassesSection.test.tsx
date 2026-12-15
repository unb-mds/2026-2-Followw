import { render, screen } from '@testing-library/react-native';

import { TodayClassesSection } from '@/components/home/TodayClassesSection';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/ErrorState', () => ({ ErrorCard: 'View', SIGAA_DOWN_MESSAGE: '' }));
jest.mock('@/components/home/ClassProgress', () => ({ ClassProgress: 'View' }));
jest.mock('@/components/home/LessonCard', () => ({ LessonCard: 'View' }));
jest.mock('@/components/home/LoginPromptCard', () => ({ LoginPromptCard: 'View' }));
jest.mock('@/components/SectionHeader', () => {
    const { Text } = require('react-native');
    return { SectionHeader: ({ title }: { title: string }) => <Text>{title}</Text> };
});
jest.mock('@/components/ui/card', () => ({ Card: 'View' }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/lib/motion', () => ({ Rise: 'View' }));

const base = { loggedIn: true, isLoadingError: false, onRetry: jest.fn(), classes: [] };

describe('aulas do dia', () => {
    test('dia útil sem aulas e sem motivo mostra aviso de descanso sem o título da seção', async () => {
        await render(<TodayClassesSection {...base} date="2026-04-15" />);
        expect(screen.queryByText('Aulas do dia')).toBeNull();
        expect(screen.getByText('Sem aulas por hoje')).toBeTruthy();
        expect(screen.getByText('Bons estudos!')).toBeTruthy();
    });

    test('fim de semana sem aulas deseja bom descanso', async () => {
        await render(<TodayClassesSection {...base} date="2026-04-19" />);
        expect(screen.getByText('Sem aulas por hoje')).toBeTruthy();
        expect(screen.getByText('Bom descanso!')).toBeTruthy();
    });

    test('dia sem aulas por um motivo do calendário mostra o motivo', async () => {
        await render(
            <TodayClassesSection
                {...base}
                date="2026-04-15"
                noClassReason="Semana Universitária 2026"
            />
        );
        expect(screen.queryByText('Aulas do dia')).toBeNull();
        expect(screen.getByText('Sem aulas por hoje')).toBeTruthy();
        expect(screen.getByText('Semana Universitária 2026')).toBeTruthy();
        expect(screen.queryByText('Bons estudos!')).toBeNull();
    });
});
