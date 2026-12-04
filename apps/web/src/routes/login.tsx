import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useQueryStates } from 'nuqs';
import { useState, useSyncExternalStore } from 'react';

import { LoginPrivacyInfo } from '#/components/auth/LoginPrivacyInfo';
import { LoginSubmitButton } from '#/components/auth/LoginSubmitButton';
import { CookiesBlockedPage } from '#/components/CookiesBlockedPage';
import { ErrorState } from '#/components/ErrorState';
import { FollowwLogo } from '#/components/FollowwLogo';
import { Button, buttonVariants } from '#/components/ui/button';
import { Input } from '#/components/ui/input';
import { Label } from '#/components/ui/label';
import { isStorageBlocked } from '#/lib/local-storage';
import { DEFAULT_LOGIN_RETURN, loginParsers, validateLoginSearch } from '#/lib/login-return';
import { cn } from '#/lib/shadcn';
import { SessionNotStoredError, useLogin } from '#/queries/auth';
import { meQueryOptions } from '#/queries/me';
import { ThemeSlot } from '#/themes/ThemeSlot';

export const Route = createFileRoute('/login')({
    validateSearch: validateLoginSearch,
    loaderDeps: ({ search }) => ({ returnTo: search.returnTo ?? DEFAULT_LOGIN_RETURN }),
    loader: async ({ context, deps }) => {
        try {
            const user = await loadQuery(context.queryClient, meQueryOptions);
            if (user) throw redirect({ href: deps.returnTo });
        } catch (error) {
            if (error instanceof ApiError || error instanceof TypeError) return;
            throw error;
        }
    },
    head: () => ({ meta: [{ title: 'Entrar | Followw' }] }),
    errorComponent: ErrorState,
    component: LoginPage
});

const subscribeNever = () => () => {};

function LoginPage() {
    const router = useRouter();
    const [search] = useQueryStates(loginParsers);
    const login = useLogin();
    const online = useOnline();
    const [registration, setRegistration] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    // o SSR não sabe: decide na hidratação
    const storageBlocked = useSyncExternalStore(subscribeNever, isStorageBlocked, () => false);

    if (storageBlocked) return <CookiesBlockedPage />;

    let error: string | undefined;
    if (!online) error = OFFLINE_MESSAGE;
    else if (login.error instanceof ApiError && login.error.isUnauthorized)
        error = 'Matrícula ou senha incorretas.';
    else if (login.error instanceof ApiError && login.error.isTooManyRequests)
        error = 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.';
    else if (login.error instanceof SessionNotStoredError)
        error =
            'Seu navegador bloqueou o login. Permita cookies para o Followw ou abra no navegador.';
    else if (login.error) error = 'Não foi possível conectar ao SIGAA. Tente novamente.';

    return (
        <main className="ui-login flex min-h-dvh w-full flex-col items-center text-foreground shadow-2xl">
            <header className="relative flex w-full flex-col items-center px-10 pt-42 text-center">
                <ThemeSlot name="login-hero" />
                <FollowwLogo className="h-auto w-20 drop-shadow-sm" />
                <h1
                    className="ui-login-title mt-2 text-3xl leading-tight font-extrabold tracking-tight"
                    aria-label="Followw"
                >
                    Foll
                    <span className="ui-login-title-letter">
                        o
                        <ThemeSlot name="login-title-letter" as="span" />
                    </span>
                    ww
                </h1>
                <p className="text-xs text-muted-foreground">Universidade de Brasília</p>
            </header>

            <div className="flex w-full flex-1 flex-col items-center px-10">
                <form
                    className="mt-11 w-full max-w-90"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (login.isPending || !online) return;
                        login.mutate(
                            { body: { registration, password } },
                            {
                                onSuccess: () => router.history.replace(search.returnTo)
                            }
                        );
                    }}
                >
                    <Label htmlFor="registration" className="sr-only">
                        Matrícula
                    </Label>
                    <Input
                        id="registration"
                        type="text"
                        inputMode="numeric"
                        autoComplete="username"
                        required
                        pattern="\d{9}"
                        maxLength={9}
                        value={registration}
                        onChange={(event) => setRegistration(event.target.value)}
                        placeholder="Matrícula"
                        className="h-12 rounded-2xl bg-background px-4 shadow-sm"
                    />

                    <Label htmlFor="password" className="sr-only">
                        Senha do SIGAA
                    </Label>
                    <div className="relative mt-3">
                        <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            minLength={6}
                            maxLength={64}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Senha do SIGAA"
                            className="h-12 rounded-2xl bg-background px-4 pr-14 shadow-sm"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setShowPassword((visible) => !visible)}
                            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                            aria-controls="password"
                            aria-pressed={showPassword}
                            className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
                        >
                            {showPassword ? (
                                <EyeOff className="size-5" aria-hidden="true" />
                            ) : (
                                <Eye className="size-5" aria-hidden="true" />
                            )}
                        </Button>
                    </div>

                    {error && (
                        <p
                            role="alert"
                            className="mt-3 text-center text-xs font-semibold text-destructive"
                        >
                            {error}
                        </p>
                    )}

                    <LoginSubmitButton pending={login.isPending} />
                </form>

                <Link
                    to="/"
                    className={cn(
                        buttonVariants({ variant: 'link' }),
                        'mt-5 text-xs font-semibold'
                    )}
                >
                    Continuar sem entrar
                </Link>

                <LoginPrivacyInfo />
                <footer className="mt-auto flex max-w-sm gap-4 px-6 pt-8 pb-6 text-center text-xs text-muted-foreground">
                    <Link
                        to="/privacidade"
                        hash="politica-de-privacidade"
                        className="block underline underline-offset-4 hover:text-foreground"
                    >
                        Política de privacidade
                    </Link>
                    <Link
                        to="/privacidade"
                        hash="termos-de-uso"
                        className="block underline underline-offset-4 hover:text-foreground"
                    >
                        Termos de uso
                    </Link>
                </footer>
            </div>
        </main>
    );
}
