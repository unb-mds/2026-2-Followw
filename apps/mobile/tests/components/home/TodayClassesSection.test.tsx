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
    test('dia sem aulas e sem motivo mantém a seção com um aviso', async () => {
        await render(<TodayClassesSection {...base} />);
        expect(screen.getByText('Aulas do dia')).toBeTruthy();
        expect(screen.getByText('Não há aulas hoje')).toBeTruthy();
        expect(screen.getByText('Nenhuma aula agendada para este dia.')).toBeTruthy();
    });

    test('dia sem aulas por um motivo do calendário mostra o motivo', async () => {
        await render(<TodayClassesSection {...base} noClassReason="Semana Universitária 2026" />);
        expect(screen.getByText('Semana Universitária 2026')).toBeTruthy();
        expect(screen.queryByText('Nenhuma aula agendada para este dia.')).toBeNull();
    });
});
