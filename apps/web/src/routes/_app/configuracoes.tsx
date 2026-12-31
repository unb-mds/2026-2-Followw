import { createFileRoute } from '@tanstack/react-router';

import { FollowwFooter, ReportProblem } from '#/components/FollowwLinks';
import { BackHeader } from '#/components/HeaderBar';
import { LegalLinks } from '#/components/LegalLinks';
import { AppearanceSection } from '#/components/settings/AppearanceSection';
import { ConnectedApps } from '#/components/settings/ConnectedApps';
import { UserDataSection } from '#/components/settings/UserDataSection';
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
            <ReportProblem />
            <UserDataSection />
            <FollowwFooter />
            <LegalLinks />
        </div>
    );
}
