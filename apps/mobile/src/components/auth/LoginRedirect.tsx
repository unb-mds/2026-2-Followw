import { Redirect, useGlobalSearchParams, usePathname } from 'expo-router';

/** Sessão encerrada na tela: vai ao login e volta para cá com os parâmetros atuais. */
export function LoginRedirect() {
    const pathname = usePathname();
    const params = useGlobalSearchParams();
    if (pathname === '/login') return null;

    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value == null) continue;
        for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
    }
    const query = search.toString();
    const returnTo = query ? `${pathname}?${query}` : pathname;
    return <Redirect href={{ pathname: '/login', params: { returnTo } }} />;
}
