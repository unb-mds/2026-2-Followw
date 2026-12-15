import type { SemesterDate } from '@followw/core/lib/semester-dates.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { fireEvent, render, screen } from '@testing-library/react-native';

import { AcademicCalendarView } from '@/components/academic-calendar/AcademicCalendarView';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('lucide-react-native', () => ({ ChevronLeft: 'View', ChevronRight: 'View' }));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/card', () => ({
    Card: require('react-native').View,
    CardContent: require('react-native').View
}));
jest.mock('@/components/ui/button', () => ({
    Button: ({ children, onPress, disabled, accessibilityLabel }: Record<string, unknown>) => {
        const { Pressable } = require('react-native');
        return (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel as string}
                disabled={Boolean(disabled)}
                onPress={onPress as () => void}
            >
                {children}
            </Pressable>
        );
    }
}));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/SectionHeader', () => {
    const { Text } = require('react-native');
    return { SectionHeader: ({ title }: { title: string }) => <Text>{title}</Text> };
});
jest.mock('@/lib/motion', () => ({
    SlideSwitch: ({ children }: { children: React.ReactNode }) => children
}));

const classroom = {
    id: 'turma-1',
    subject: { code: 'CIC0004', name: 'Algoritmos e Programação' }
} as Classroom;

const dates: SemesterDate[] = [
    {
        id: 'ev-1',
        date: '2026-10-05',
        title: 'Início das aulas'
    },
    {
        id: 'ev-period',
        date: '2026-10-12',
        until: '2026-10-16',
        title: 'Semana de provas',
        summary: {
            title: 'Semana de provas',
            start: '2026-10-12',
            end: '2026-10-16',
            kind: 'period'
        }
    },
    {
        id: 'av-1',
        date: '2026-10-20',
        title: 'Prova 1',
        kind: 'assessment',
        classroom
    },
    {
        id: 'task-1',
        date: '2026-10-20',
        title: 'Lista 1',
        kind: 'task',
        classroom
    }
];

describe('calendário acadêmico', () => {
    beforeEach(() => mockPush.mockClear());

    test('exibe datas, períodos e legenda do mês atual', async () => {
        await render(
            <AcademicCalendarView
                today="2026-10-05"
                startMonth="2026-08"
                endMonth="2026-12"
                month="2026-10"
                dates={dates}
                onMonthChange={jest.fn()}
            />
        );

        expect(screen.getByText('outubro de 2026')).toBeTruthy();
        expect(screen.getByText('Início das aulas')).toBeTruthy();
        expect(screen.getByText('12 de out. – 16 de out.')).toBeTruthy();
        expect(screen.getByText('Datas oficiais')).toBeTruthy();
        expect(screen.getByText('Avaliações')).toBeTruthy();
        expect(screen.getByText('Tarefas')).toBeTruthy();
        expect(screen.getByText('Tarefa · Algoritmos e Programação')).toBeTruthy();
    });

    test('filtrar por um dia mostra apenas os eventos dele e permite voltar para o mês', async () => {
        await render(
            <AcademicCalendarView
                today="2026-10-05"
                startMonth="2026-08"
                endMonth="2026-12"
                month="2026-10"
                dates={dates}
                onMonthChange={jest.fn()}
            />
        );

        await fireEvent.press(screen.getByLabelText('20 de outubro de 2026: Prova 1; Lista 1'));
        expect(screen.queryByText('Início das aulas')).toBeNull();
        expect(screen.getByText('Prova 1')).toBeTruthy();
        expect(screen.getByText('Ver todas as datas')).toBeTruthy();

        await fireEvent.press(screen.getByText('Prova 1'));
        expect(mockPush).toHaveBeenCalledWith({
            pathname: '/turmas/[id]',
            params: { id: 'turma-1', tab: 'posts' }
        });

        await fireEvent.press(screen.getByText('Ver todas as datas'));
        expect(screen.getByText('Início das aulas')).toBeTruthy();
    });

    test('trocar de mês chama o retorno e mês vazio exibe aviso', async () => {
        const onMonthChange = jest.fn();
        await render(
            <AcademicCalendarView
                today="2026-10-05"
                startMonth="2026-08"
                endMonth="2026-12"
                month="2026-11"
                dates={dates}
                onMonthChange={onMonthChange}
            />
        );

        expect(screen.getByText('Nenhum evento previsto para este mês.')).toBeTruthy();
        await fireEvent.press(screen.getByLabelText('Ir para o mês anterior'));
        expect(onMonthChange).toHaveBeenCalledWith('2026-10');
    });
});
