import { render, screen } from '@testing-library/react-native';

import { LoginRedirect } from '@/components/auth/LoginRedirect';

let mockPathname = '/turmas/1';
let mockParams: Record<string, string | string[] | undefined> = {};

jest.mock('expo-router', () => ({
    usePathname: () => mockPathname,
    useGlobalSearchParams: () => mockParams,
    Redirect: ({ href }: { href: unknown }) => {
        const { Text } = require('react-native');
        return <Text testID="redirect">{JSON.stringify(href)}</Text>;
    }
}));

describe('redirecionamento para login', () => {
    beforeEach(() => {
        mockPathname = '/turmas/1';
        mockParams = {};
    });

    test('preserva o caminho atual sem query quando não há parâmetros', async () => {
        await render(<LoginRedirect />);
        expect(JSON.parse(screen.getByTestId('redirect').props.children)).toEqual({
            pathname: '/login',
            params: { returnTo: '/turmas/1' }
        });
    });

    test('preserva parâmetros simples e repetidos da tela atual', async () => {
        mockParams = { tab: 'posts', tag: ['a', 'b'], vazio: undefined };
        await render(<LoginRedirect />);
        expect(JSON.parse(screen.getByTestId('redirect').props.children)).toEqual({
            pathname: '/login',
            params: { returnTo: '/turmas/1?tab=posts&tag=a&tag=b' }
        });
    });

    test('não redireciona quando já está na tela de login', async () => {
        mockPathname = '/login';
        await render(<LoginRedirect />);
        expect(screen.queryByTestId('redirect')).toBeNull();
    });
});
