import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

/** Sessão encerrada na página: vai ao login e volta para cá. */
export function LoginRedirect() {
    const router = useRouter();

    useEffect(() => {
        const { location, resolvedLocation } = router.state;
        // já indo ao login (ex.: logout): não aborta nem troca o destino
        if (location.pathname.replace(/\/+$/, '') === '/login') return;
        const returnTo = (resolvedLocation ?? location).href;
        void router.navigate({ to: '/login', search: { returnTo }, replace: true });
    }, [router]);

    return null;
}
