import { createFileRoute } from '@tanstack/react-router';

import { BackHeader } from '#/components/HeaderBar';
import { AppearanceSection } from '#/components/settings/AppearanceSection';
import { ConnectedApps } from '#/components/settings/ConnectedApps';
import { DeleteAccountLink } from '#/components/settings/DeleteAccountLink';
import { requireUser } from '#/lib/require-user';

export const Route = createFileRoute('/_app/configuracoes')({
    loader: async ({ context, location }) => {
        await requireUser(context.queryClient, location.href);
    },
    head: () => ({ meta: [{ title: 'Configurações | Followw' }] }),
    staticData: {
        hideNavigation: true,
        header: () => <BackHeader to="/perfil" title="Configurações" />
    },
    component: SettingsPage
});

function SettingsPage() {
    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 pb-6">
            <AppearanceSection />
            <ConnectedApps />
            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold">Acompanhe o Followw</h2>
                <div className="flex gap-6 rounded-2xl bg-card p-4 text-sm font-medium shadow-card ring-1 ring-foreground/8">
                    <a
                        className="underline underline-offset-4"
                        href="https://www.instagram.com/followwunb/"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Instagram
                    </a>
                    <a
                        className="underline underline-offset-4"
                        href="https://github.com/unb-mds/2026-2-Followw"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        GitHub
                    </a>
                </div>
            </section>
            <DeleteAccountLink />
        </div>
    );
}
