import type { components } from '@followw/core/queries/schema.gen.ts';

import { fireEvent, render, screen } from '@testing-library/react-native';

import { ProfileIdentity } from '@/components/profile/ProfileOverview';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('lucide-react-native', () => ({ Check: 'View', IdCard: 'View' }));
jest.mock('@/components/PersonPhoto', () => ({ PersonPhoto: 'View' }));
jest.mock('@/components/profile/CourseProgress', () => ({ CourseProgress: 'View' }));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({ Text: require('react-native').Text }));

const baseUser = {
    name: 'MARIA SILVA',
    registration: '251000000',
    level: 'Graduação',
    entry_semester: '2025.1',
    course: { id: 1, name: 'CIÊNCIA DA COMPUTAÇÃO' },
    bio: 'Uma bio curta no texto mas que quebra em quatro linhas na tela estreita.'
} as components['schemas']['UserProfile'];

describe('bio no perfil', () => {
    test('mede o overflow numa cópia sem numberOfLines e alterna Ler mais / Ler menos', async () => {
        await render(<ProfileIdentity user={baseUser} />);

        const texts = screen.getAllByText(baseUser.bio!, { includeHiddenElements: true });
        const measurer = texts.find((node) => node.props.numberOfLines === undefined);
        const visible = texts.find((node) => node.props.numberOfLines === 3);
        expect(measurer).toBeTruthy();
        expect(visible).toBeTruthy();
        expect(screen.queryByText('Ler mais')).toBeNull();

        await fireEvent(measurer!, 'textLayout', {
            nativeEvent: { lines: [{}, {}, {}, {}] }
        });
        expect(screen.getByText('Ler mais')).toBeTruthy();

        await fireEvent.press(screen.getByText('Ler mais'));
        expect(screen.getByText('Ler menos')).toBeTruthy();
        expect(visible!.props.numberOfLines).toBeUndefined();
    });

    test('esconde o botão quando a medição confirma até 3 linhas mesmo com texto longo', async () => {
        const longBio = 'a'.repeat(160);
        await render(<ProfileIdentity user={{ ...baseUser, bio: longBio }} />);
        expect(screen.getByText('Ler mais')).toBeTruthy();

        const measurer = screen
            .getAllByText(longBio, { includeHiddenElements: true })
            .find((node) => node.props.numberOfLines === undefined);
        await fireEvent(measurer!, 'textLayout', {
            nativeEvent: { lines: [{}, {}] }
        });
        expect(screen.queryByText('Ler mais')).toBeNull();
    });
});
