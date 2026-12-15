import type { CourseCurriculum } from '@followw/core/queries/curriculum.ts';

import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { CourseSummary } from '@/components/curriculum/CourseSummary';

jest.mock('lucide-react-native', () => ({
    ChartPie: 'View',
    Check: 'View',
    ChevronDown: 'View',
    Clock3: 'View',
    GraduationCap: 'View',
    Layers: 'View'
}));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/ui/drawer', () => {
    const { View, Text } = require('react-native');
    const state = { open: false, setOpen: () => {} };
    return {
        Drawer: ({ children }: { children: React.ReactNode }) => children,
        DrawerContent: View,
        DrawerHeader: View,
        DrawerTitle: Text,
        useDrawer: () => state
    };
});

const curriculum: CourseCurriculum = {
    sigaa_id: 200,
    course_id: 1,
    code: '6360/2',
    matrix: 'ENGENHARIA DE SOFTWARE/FGA - BACHARELADO - DIURNO',
    active: true,
    valid_from: '2024.1',
    entry_semester: '2024.1',
    shift: 'D',
    degree: 'BACHARELADO',
    modality: 'Presencial',
    track: 'Software',
    total_workload: 3600,
    required_workload: 2400,
    optional_min_workload: 800,
    complementary_min_workload: 400,
    elective_max_workload: 360,
    complementary: [],
    periods: [
        {
            period: 1,
            subjects: [
                {
                    code: 'CIC0004',
                    name: 'ALGORITMOS',
                    hours: 90,
                    prerequisites: null,
                    corequisites: null,
                    equivalences: null
                }
            ]
        }
    ],
    alternatives: [
        {
            sigaa_id: 100,
            code: '6360/1',
            matrix: 'ENGENHARIA DE SOFTWARE/FGA - BACHARELADO - DIURNO',
            active: false,
            valid_from: '2017.1',
            shift: 'D'
        },
        {
            sigaa_id: 200,
            code: '6360/2',
            matrix: 'ENGENHARIA DE SOFTWARE/FGA - BACHARELADO - DIURNO',
            active: true,
            valid_from: '2024.1',
            shift: 'D',
            track: 'Software'
        }
    ]
};

describe('resumo do curso no fluxograma', () => {
    test('exibe habilitação, turno, grau, contagem de matérias e permite trocar a matriz', async () => {
        const client = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: Infinity } }
        });
        client.setQueryData(curriculumQueryOptions(1, '2024.1', 200).queryKey, curriculum);
        const onMatrixChange = jest.fn();

        await render(
            <QueryClientProvider client={client}>
                <CourseSummary
                    course={{ id: 1, name: 'Engenharia de Software', shift: 'Diurno' }}
                    entrySemester="2024.1"
                    matrixId={200}
                    onMatrixChange={onMatrixChange}
                />
            </QueryClientProvider>
        );

        expect(screen.getByText('ENGENHARIA DE SOFTWARE · Software')).toBeTruthy();
        expect(screen.getByText('Diurno · Presencial')).toBeTruthy();
        expect(screen.getByText('Bacharelado')).toBeTruthy();
        expect(screen.getByText('1 semestre · 1 matéria obrigatória')).toBeTruthy();

        await fireEvent.press(screen.getByText('6360/1 – 2017.1 · Inativa'));
        expect(onMatrixChange).toHaveBeenCalledWith(100);
    });
});
