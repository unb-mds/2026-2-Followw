import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import type { UserProfile } from '#/queries/me';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { validateLoginSearch } from '#/lib/login-return';
import { meQueryOptions } from '#/queries/me';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const PROFILE: UserProfile = {
    name: 'Estudante',
    registration: '251000000',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};
const TICK_KEY = ['tick'];

function ProfilePage() {
    const { data: user } = useQuery({ ...meQueryOptions, enabled: false });
    // força re-render da página enquanto o /login carrega
    useQuery({ queryKey: TICK_KEY, queryFn: () => 0, enabled: false });
    return user ? <p>Perfil</p> : <LoginRedirect />;
}

async function renderProfile() {
    const client = new QueryClient();
    client.setQueryData(meQueryOptions.queryKey, PROFILE);
    const login = Promise.withResolvers<void>();
    let loginLoads = 0;
    const rootRoute = createRootRoute();
    const router = createRouter({
        routeTree: rootRoute.addChildren([
            createRoute({
                getParentRoute: () => rootRoute,
                path: '/perfil',
                component: ProfilePage
            }),
            createRoute({
                getParentRoute: () => rootRoute,
                path: '/login',
                validateSearch: validateLoginSearch,
                // o login fica carregando com a página anterior na tela
                loader: () => {
                    loginLoads++;
                    return login.promise;
                },
                component: () => <p>Login</p>
            })
        ]),
        history: createMemoryHistory({ initialEntries: ['/perfil'] })
    });
    await router.load();
    const view = dom.testing.render(
        <QueryClientProvider client={client}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    );
    await view.findByText('Perfil');

    return {
        router,
        get loginLoads() {
            return loginLoads;
        },
        async endSession(navigateFirst: boolean) {
            await dom.testing.act(async () => {
                if (navigateFirst) void router.navigate({ to: '/login', replace: true });
                client.setQueryData(meQueryOptions.queryKey, null);
                await new Promise((resolve) => setTimeout(resolve, 20));
                client.setQueryData(TICK_KEY, 1);
                await new Promise((resolve) => setTimeout(resolve, 20));
                login.resolve();
            });
            await view.findByText('Login');
        }
    };
}

test('logout segue para o login limpo sem repetir a navegação', async () => {
    const app = await renderProfile();
    await app.endSession(true);

    expect(app.loginLoads).toBe(1);
    expect(app.router.state.location.href).toBe('/login');
});

test('sessão encerrada na página vai uma vez ao login e volta para ela', async () => {
    const app = await renderProfile();
    await app.endSession(false);

    expect(app.loginLoads).toBe(1);
    expect(app.router.state.location.search).toEqual({ returnTo: '/perfil' });
});
