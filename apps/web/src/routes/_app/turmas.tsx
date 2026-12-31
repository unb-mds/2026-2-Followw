import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { getStudentEnrollment } from '@followw/core/calendar.ts';
import { groupBySemester } from '@followw/core/lib/classroom-details.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { noop, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { m } from 'motion/react';
import { useState } from 'react';

import { ClassroomCard } from '#/components/classroom/ClassroomCard';
import { EnrollmentPrompt } from '#/components/classroom/EnrollmentPrompt';
import { PendingClassroomDialog } from '#/components/classroom/PendingClassroomDialog';
import { useDesktop } from '#/components/DesktopContext';
import { ErrorCard, ErrorState, SIGAA_DOWN_MESSAGE } from '#/components/ErrorState';
import { HeaderBar, HeaderTitle } from '#/components/HeaderBar';
import { ClassCardSkeleton } from '#/components/home/ClassCard';
import { LoginPromptCard } from '#/components/home/LoginPromptCard';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { SlideSwitch } from '#/components/Motion';
import { useStudentClassrooms } from '#/components/schedule/useStudentClassrooms';
import { WeeklySchedule } from '#/components/schedule/WeeklySchedule';
import { SectionHeader } from '#/components/SectionHeader';
import { TabFilter } from '#/components/TabFilter';
import { Card, CardContent } from '#/components/ui/card';
import { rise, useEntrance, useSlideDirection } from '#/lib/motion';
import { repeat } from '#/lib/repeat';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/turmas')({
    codeSplitGroupings: [['loader'], ['component'], ['errorComponent']],
    loader: async ({ context: { queryClient } }) => {
        const user = await loadQuery(queryClient, meQueryOptions);
        if (user) await loadQuery(queryClient, allClassroomsQueryOptions).catch(noop);
    },
    head: () => ({ meta: [{ title: 'Minhas turmas | Followw' }] }),
    staticData: {
        header: () => (
            <HeaderBar>
                <HeaderTitle>Minhas turmas</HeaderTitle>
            </HeaderBar>
        )
    },
    errorComponent: ErrorState,
    component: TurmasPage
});

function TurmasPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);

    return user ? <Classrooms status={user.status} /> : <LoginPromptCard />;
}

function Classrooms({ status }: { status?: string | null }) {
    const desktop = useDesktop();
    const navigate = useNavigate();
    const {
        classrooms,
        isPending,
        isReceiptPending,
        receiptProcessing,
        retryReceipt,
        isLoadingError,
        refetch
    } = useStudentClassrooms(true, { hideEmptyToast: true });
    const [selected, setSelected] = useState<string>();
    // Mantida ao fechar, para o modal sair com o conteúdo.
    const [pending, setPending] = useState<Classroom>();
    const [dialogOpen, setDialogOpen] = useState(false);
    const entrance = useEntrance();

    const groups = groupBySemester(classrooms);
    const enrollment =
        !isPending &&
        !isReceiptPending &&
        !retryReceipt &&
        !receiptProcessing &&
        getStudentEnrollment(status);
    if (enrollment && !groups.some(([name]) => name === enrollment.semester)) {
        groups.push([enrollment.semester, []]);
        groups.sort(([a], [b]) => b.localeCompare(a));
    }
    const [semester, items] = groups.find(([name]) => name === selected) ?? groups[0] ?? [];
    const direction = useSlideDirection(
        semester ? groups.findIndex(([name]) => name === semester) : undefined
    );

    const open = (classroom: Classroom) => {
        if (classroom.status === 'pending_enrollment' || 'receiptStatus' in classroom) {
            setPending(classroom);
            setDialogOpen(true);
        } else void navigate({ to: '/turmas/$id', params: { id: classroom.id } });
    };

    if (isLoadingError) return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={() => refetch()} />;
    if (retryReceipt && !isPending && !groups.length)
        return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={() => retryReceipt()} />;

    return (
        <div className="relative flex flex-col gap-2">
            {groups.length > 0 && (
                <TabFilter
                    label="Escolher semestre"
                    value={semester}
                    options={groups.map(([name]) => name)}
                    onChange={setSelected}
                />
            )}
            <div className="classroom-columns lg:grid lg:items-start lg:gap-8">
                <section className="min-w-0">
                    <SlideSwitch id={semester ?? ''} direction={direction}>
                        <m.div
                            className="flex flex-col gap-2"
                            initial={direction ? false : entrance.initial}
                            animate={entrance.animate}
                        >
                            {enrollment && items?.length === 0 && (
                                <EnrollmentPrompt enrollment={enrollment} />
                            )}
                            {items && items.length > 0 && (
                                <ul aria-label="Turmas" className="flex flex-col gap-2">
                                    {items.map((classroom, index) => (
                                        <m.li key={classroom.id} custom={index} variants={rise}>
                                            <ClassroomCard
                                                classroom={classroom}
                                                onClick={() => open(classroom)}
                                            />
                                        </m.li>
                                    ))}
                                </ul>
                            )}
                        </m.div>
                    </SlideSwitch>
                </section>
                {desktop && items && items.length > 0 && (
                    <aside className="min-w-0">
                        <SectionHeader title={`Minha grade · ${semester}`} />
                        <WeeklySchedule
                            label={`Grade das turmas de ${semester}`}
                            entries={items
                                .filter((item) => item.status !== 'denied')
                                .map((item) => ({
                                    key: item.id,
                                    code: item.subject.code,
                                    name: item.subject.name,
                                    number: item.number,
                                    schedule: item.schedule
                                }))}
                            onSelect={(id) => {
                                const item = items.find((entry) => entry.id === id);
                                if (item) open(item);
                            }}
                        />
                    </aside>
                )}
            </div>
            {pending && (
                <PendingClassroomDialog
                    classroom={pending}
                    open={dialogOpen}
                    onOpenChange={setDialogOpen}
                />
            )}
            {isPending || (isReceiptPending && groups.length === 0) ? (
                <LoadingSkeleton label="Carregando turmas…" className="gap-2">
                    {repeat(5, () => (
                        <ClassCardSkeleton />
                    ))}
                </LoadingSkeleton>
            ) : (
                groups.length === 0 && (
                    <Card>
                        <CardContent className="text-center text-sm text-muted-foreground">
                            {receiptProcessing
                                ? 'O SIGAA está processando as matrículas. O comprovante volta a ficar disponível após o resultado.'
                                : 'Nenhuma turma encontrada.'}
                        </CardContent>
                    </Card>
                )
            )}
        </div>
    );
}
