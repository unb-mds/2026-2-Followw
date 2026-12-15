import { groupBySemester } from '@followw/core/lib/classroom-details.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { noop, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { m } from 'motion/react';
import { useState } from 'react';

import { ClassroomCard } from '#/components/classroom/ClassroomCard';
import { useDesktop } from '#/components/DesktopContext';
import { ErrorCard, ErrorState, SIGAA_DOWN_MESSAGE } from '#/components/ErrorState';
import { HeaderBar, HeaderTitle } from '#/components/HeaderBar';
import { ClassCardSkeleton } from '#/components/home/ClassCard';
import { LoginPromptCard } from '#/components/home/LoginPromptCard';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { SlideSwitch } from '#/components/Motion';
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

    return user ? <Classrooms /> : <LoginPromptCard />;
}

function Classrooms() {
    const desktop = useDesktop();
    const navigate = useNavigate();
    const {
        data: classrooms,
        isPending,
        isLoadingError,
        refetch
    } = useQuery(allClassroomsQueryOptions);
    const [selected, setSelected] = useState<string>();
    const entrance = useEntrance();

    const groups = groupBySemester(classrooms ?? []);
    const [semester, items] = groups.find(([name]) => name === selected) ?? groups[0] ?? [];
    const direction = useSlideDirection(
        semester ? groups.findIndex(([name]) => name === semester) : undefined
    );

    if (isLoadingError) return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={() => refetch()} />;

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
                            {items?.map((classroom, index) => (
                                <m.div key={classroom.id} custom={index} variants={rise}>
                                    <ClassroomCard
                                        classroom={classroom}
                                        onClick={() =>
                                            navigate({
                                                to: '/turmas/$id',
                                                params: { id: classroom.id }
                                            })
                                        }
                                    />
                                </m.div>
                            ))}
                        </m.div>
                    </SlideSwitch>
                </section>
                {desktop && items && items.length > 0 && (
                    <aside className="min-w-0">
                        <SectionHeader title={`Minha grade · ${semester}`} />
                        <WeeklySchedule
                            label={`Grade das turmas de ${semester}`}
                            entries={items.map((item) => ({
                                key: item.id,
                                code: item.subject.code,
                                name: item.subject.name,
                                number: item.number,
                                schedule: item.schedule
                            }))}
                            onSelect={(id) => void navigate({ to: '/turmas/$id', params: { id } })}
                        />
                    </aside>
                )}
            </div>
            {isPending ? (
                <LoadingSkeleton label="Carregando turmas…" className="gap-2">
                    {repeat(5, () => (
                        <ClassCardSkeleton />
                    ))}
                </LoadingSkeleton>
            ) : (
                classrooms.length === 0 && (
                    <Card>
                        <CardContent className="text-center text-sm text-muted-foreground">
                            Nenhuma turma encontrada.
                        </CardContent>
                    </Card>
                )
            )}
        </div>
    );
}
