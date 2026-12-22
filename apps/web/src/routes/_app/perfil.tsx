import { useOnline } from '@followw/core/lib/online.ts';
import { followwProfileQueryOptions } from '@followw/core/queries/followw-profile.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { noop, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { ChevronRight, GitFork, LogOut } from 'lucide-react';

import type { UserProfile } from '#/queries/me';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { ErrorState } from '#/components/ErrorState';
import { HeaderBar, HeaderTitle } from '#/components/HeaderBar';
import { ListCard } from '#/components/ListCard';
import { DocumentDownloads } from '#/components/profile/DocumentDownloads';
import { EditProfile } from '#/components/profile/EditProfile';
import { InstallPromptCard } from '#/components/profile/InstallPromptCard';
import { ProfileBadge } from '#/components/profile/ProfileBadge';
import {
    AcademicPerformance,
    ProfileIdentity,
    ProfileSection,
    ProgressSection
} from '#/components/profile/ProfileOverview';
import { RecapSetting } from '#/components/profile/RecapSetting';
import { SettingsLink } from '#/components/SettingsLink';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger
} from '#/components/ui/alert-dialog';
import { Button, buttonVariants } from '#/components/ui/button';
import { requireUser } from '#/lib/require-user';
import { cn } from '#/lib/shadcn';
import { useLogout } from '#/queries/auth';
import { useDownloadDocument } from '#/queries/documents';
import { useFollowwProfile } from '#/queries/followw-profile';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/perfil')({
    loader: async ({ context, location }) => {
        const user = await requireUser(context.queryClient, location.href);
        // sem o perfil do Followw, o nome do SIGAA aparece antes do displayName; a falha não bloqueia
        await loadQuery(context.queryClient, followwProfileQueryOptions(user.registration)).catch(
            noop
        );
        return user;
    },
    head: () => ({ meta: [{ title: 'Perfil | Followw' }] }),
    staticData: { header: ProfileHeader },
    errorComponent: ErrorState,
    component: PerfilPage
});

function ProfileHeader() {
    return (
        <HeaderBar actions={<SettingsLink />}>
            <HeaderTitle>Perfil</HeaderTitle>
        </HeaderBar>
    );
}

function PerfilPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const followw = useFollowwProfile();
    const download = useDownloadDocument();

    // sessão encerrada por um 401 em qualquer query ou mutation
    if (!user) return <LoginRedirect />;

    return (
        <div className="profile-columns lg:grid lg:items-start lg:gap-x-8 lg:gap-y-6">
            <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1">
                <ProfileIdentity
                    user={user}
                    displayName={followw.displayName}
                    badge={followw.showBadges ? <ProfileBadge badge={followw.badges[0]} /> : null}
                />
            </div>
            <div className="my-4 flex flex-col gap-4 lg:contents">
                <div className="contents lg:hidden">
                    <InstallPromptCard />
                </div>
                <div className="contents lg:col-start-2 lg:row-start-1 lg:block">
                    <AcademicPerformance
                        user={user}
                        action={
                            user.level === 'Graduação' && (
                                <Link
                                    to="/perfil/simulador"
                                    className={buttonVariants({
                                        variant: 'outline',
                                        className: 'w-full'
                                    })}
                                >
                                    Simular IRA e MP
                                </Link>
                            )
                        }
                    />
                </div>
                <div className="contents lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:block">
                    <ProgressSection user={user} />
                </div>
                <div className="lg:col-start-2 lg:row-start-2">
                    <ProfileSection title="Documentos">
                        <DocumentDownloads download={download} />
                    </ProfileSection>
                </div>
                <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-3">
                    <AccountSection
                        user={user}
                        displayName={followw.displayName}
                        showBadges={followw.showBadges}
                        hasBadges={followw.badges.length > 0}
                        courseId={user.course?.id}
                    />
                </div>
            </div>
        </div>
    );
}

function AccountSection({
    user,
    displayName,
    showBadges,
    hasBadges,
    courseId
}: {
    user: UserProfile;
    displayName?: string | null;
    showBadges?: boolean;
    hasBadges?: boolean;
    courseId?: number;
}) {
    return (
        <ProfileSection title="Conta">
            <ListCard>
                <div className="-mx-3">
                    <EditProfile
                        user={user}
                        displayName={displayName}
                        showBadges={showBadges}
                        hasBadges={hasBadges}
                    />
                </div>
                {user.level === 'Graduação' && courseId != null && (
                    <div className="-mx-3">
                        <Link
                            to="/cursos/$id"
                            params={{ id: courseId }}
                            aria-label="Visualizar fluxo acadêmico"
                            className={cn(
                                buttonVariants({ variant: 'ghost' }),
                                'h-auto min-h-12 w-full justify-start gap-3 rounded-none px-3 py-2.5'
                            )}
                        >
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <GitFork className="size-4" aria-hidden="true" />
                            </span>
                            <span className="flex-1 text-left">Fluxo acadêmico</span>
                            <ChevronRight
                                aria-hidden="true"
                                className="size-4 text-muted-foreground"
                            />
                        </Link>
                    </div>
                )}
                <div className="-mx-3">
                    <RecapSetting />
                </div>
                <LogoutButton />
            </ListCard>
        </ProfileSection>
    );
}

function LogoutButton() {
    const navigate = useNavigate();
    const logout = useLogout(() => void navigate({ to: '/login', replace: true }));
    const online = useOnline();

    return (
        <AlertDialog>
            <AlertDialogTrigger
                disabled={!online}
                render={
                    <Button
                        variant="ghost"
                        className="-mx-3 h-auto min-h-12 justify-start gap-3 rounded-none px-3 py-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    />
                }
            >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                    <LogOut className="size-4" aria-hidden="true" />
                </span>
                <span className="flex-1 text-left">Desconectar</span>
            </AlertDialogTrigger>
            <AlertDialogContent size="sm">
                <AlertDialogHeader>
                    <AlertDialogTitle>Desconectar?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Sua sessão e os dados salvos da conta serão apagados deste dispositivo.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={logout.isPending}
                        onClick={() => logout.mutate({})}
                    >
                        {logout.isPending ? 'Saindo…' : 'Sair'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
