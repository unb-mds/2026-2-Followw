import type { components } from '@followw/core/queries/schema.gen.ts';

import {
    CLASSROOM_TABS,
    type ClassroomTab,
    classroomTab
} from '@followw/core/lib/classroom-details.ts';
import { mailto } from '@followw/core/lib/contact.ts';
import { titleCase } from '@followw/core/lib/profile.ts';
import {
    allClassroomsQueryOptions,
    classroomFrequencyQueryOptions,
    classroomMembersQueryOptions,
    classroomPostsQueryOptions,
    classroomStatisticsQueryOptions,
    useMarkLessons
} from '@followw/core/queries/classrooms.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { type QueryClient, noop, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQueryStates } from 'nuqs';
import { useEffect } from 'react';

import { ClassroomPosts } from '#/components/classroom/ClassroomPosts';
import { ClassroomStatistics } from '#/components/classroom/ClassroomStatistics';
import { ClassroomSummary } from '#/components/classroom/ClassroomSummary';
import {
    FrequencyContent,
    FrequencyContentSkeleton
} from '#/components/classroom/FrequencyContent';
import { TeachingPlanLink } from '#/components/classroom/TeachingPlanLink';
import {
    ErrorCard,
    ErrorState,
    SIGAA_DOWN_MESSAGE,
    StaleDataNotice
} from '#/components/ErrorState';
import { BackHeader } from '#/components/HeaderBar';
import { LoginPromptCard } from '#/components/home/LoginPromptCard';
import { CardSkeleton, LoadingSkeleton } from '#/components/LoadingSkeleton';
import { SlideSwitch } from '#/components/Motion';
import { Card, CardContent } from '#/components/ui/card';
import { PersonPhoto } from '#/components/ui/person-photo';
import { Skeleton } from '#/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs';
import {
    classroomSearchParsers,
    loadClassroomSearch,
    validateClassroomSearch
} from '#/lib/classroom-search';
import { useSlideDirection } from '#/lib/motion';
import { rememberClassroom } from '#/lib/recent-classrooms';
import { repeat } from '#/lib/repeat';
import { meQueryOptions } from '#/queries/me';

type Member = components['schemas']['ClassroomMember'];
type Professor = components['schemas']['ProfessorRef'];

const TAB_LABELS: Record<ClassroomTab, string> = {
    frequency: 'Frequência',
    statistics: 'Estatísticas',
    posts: 'Postagens',
    members: 'Participantes'
};

// a aba aberta é pré-carregada; as outras buscam ao serem abertas
const PRELOAD_TAB: Record<ClassroomTab, (client: QueryClient, id: string) => Promise<unknown>> = {
    frequency: (client, id) => loadQuery(client, classroomFrequencyQueryOptions(id)),
    statistics: (client, id) =>
        Promise.all([
            loadQuery(client, classroomStatisticsQueryOptions(id)),
            loadQuery(client, classroomFrequencyQueryOptions(id))
        ]),
    posts: (client, id) => loadQuery(client, classroomPostsQueryOptions(id)),
    members: (client, id) => loadQuery(client, classroomMembersQueryOptions(id))
};

export const Route = createFileRoute('/_app/turmas_/$id')({
    codeSplitGroupings: [['loader'], ['component'], ['errorComponent']],
    validateSearch: validateClassroomSearch,
    // Trocar de aba só muda a URL: o componente consulta a aba.
    shouldReload: ({ cause }) => cause !== 'stay',
    loader: async ({ context: { queryClient }, params, location }) => {
        const user = await loadQuery(queryClient, meQueryOptions);
        const classrooms = user
            ? await loadQuery(queryClient, allClassroomsQueryOptions).catch(noop)
            : undefined;
        const classroom = classrooms?.find(({ id }) => id === params.id);
        if (classroom) {
            const { tab } = loadClassroomSearch(location.searchStr);
            await PRELOAD_TAB[classroomTab(tab, classroom.current)](
                queryClient,
                classroom.id
            ).catch(noop);
        }
        return { subjectName: classroom?.subject.name };
    },
    head: ({ loaderData }) => ({
        meta: [{ title: `${loaderData?.subjectName ?? 'Turma'} | Followw` }]
    }),
    staticData: {
        hideNavigation: true,
        header: () => <BackHeader to="/turmas" title="Minhas turmas" />
    },
    errorComponent: ErrorState,
    component: ClassroomPage
});

function ClassroomTabPanel({ id, active }: { id: string; active: ClassroomTab }) {
    if (active === 'posts') return <ClassroomPosts key={id} id={id} />;
    if (active === 'frequency') return <FrequencyTab id={id} />;
    if (active === 'statistics') return <ClassroomStatistics id={id} />;
    return <MembersTab id={id} />;
}

function ClassroomPage() {
    const { id } = Route.useParams();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const classrooms = useQuery({ ...allClassroomsQueryOptions, enabled: Boolean(user) });
    const [{ tab }, setSearch] = useQueryStates(classroomSearchParsers, {
        history: 'replace',
        scroll: false
    });
    const classroom = classrooms.data?.find((item) => item.id === id);
    const active = classroomTab(tab, classroom?.current ?? false);
    const direction = useSlideDirection(CLASSROOM_TABS.indexOf(active));
    const code = classroom?.subject.code;
    const name = classroom?.subject.name;
    useEffect(() => {
        if (code && name) rememberClassroom({ id, code, name });
    }, [id, code, name]);

    if (!user) return <LoginPromptCard />;
    if (classrooms.isLoadingError) {
        return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={() => classrooms.refetch()} />;
    }
    if (classrooms.isPending) return <ClassroomSkeleton />;
    if (!classroom) return <InformationCard>Turma não encontrada.</InformationCard>;

    const tabs = CLASSROOM_TABS.filter((item) => classroomTab(item, classroom.current) === item);

    return (
        <div className="classroom-detail-columns lg:grid lg:items-start lg:gap-8">
            {/* abaixo do cabeçalho fixo (4rem) */}
            <div className="lg:sticky lg:top-20">
                <ClassroomSummary classroom={classroom} />
            </div>
            <Tabs
                value={active}
                onValueChange={(value: ClassroomTab) => void setSearch({ tab: value })}
                className="mt-5 min-w-0 gap-4 lg:mt-0"
            >
                {/* Sem leitura do plano ainda, a página dele consulta o SIGAA. */}
                {classroom.has_teaching_plan !== false && <TeachingPlanLink id={id} />}
                <TabsList
                    variant="line"
                    className="grid w-full grid-cols-3 border-b border-border group-data-horizontal/tabs:h-auto"
                    aria-label="Detalhes da turma"
                >
                    {tabs.map((item) => (
                        <TabsTrigger
                            key={item}
                            value={item}
                            className="h-auto min-w-0 py-2 after:bg-primary data-active:text-primary"
                        >
                            {TAB_LABELS[item]}
                        </TabsTrigger>
                    ))}
                </TabsList>
                <TabsContent value={active}>
                    <SlideSwitch id={active} direction={direction}>
                        <ClassroomTabPanel id={id} active={active} />
                    </SlideSwitch>
                </TabsContent>
            </Tabs>
        </div>
    );
}

function ClassroomSkeleton() {
    return (
        <LoadingSkeleton
            label="Carregando turma…"
            className="classroom-detail-columns gap-0 lg:grid lg:items-start lg:gap-8"
        >
            <div className="flex flex-col gap-2">
                <Skeleton className="h-3 w-48" />
                <Skeleton className="h-7 w-3/4" />
                <div className="mt-2 flex flex-col gap-2">
                    {repeat(3, () => (
                        <Skeleton className="h-4 w-40" />
                    ))}
                </div>
            </div>
            <div className="mt-5 flex flex-col gap-4 lg:mt-0">
                <Skeleton className="h-10 w-full" />
                {repeat(4, () => (
                    <CardSkeleton lines={['h-3 w-1/3', 'w-3/4', 'w-1/2']} className="p-3" />
                ))}
            </div>
        </LoadingSkeleton>
    );
}

function MembersSkeleton() {
    return (
        <LoadingSkeleton label="Carregando participantes…" className="gap-4">
            {repeat(2, () => (
                <div className="flex flex-col gap-2">
                    <Skeleton className="h-5 w-32" />
                    <div className="grid gap-3 lg:grid-cols-2">
                        {repeat(4, () => (
                            <CardSkeleton
                                media="aspect-3/4 w-14 rounded-lg"
                                lines={['h-5 w-2/3', 'w-1/2', 'w-3/4']}
                                className="gap-4"
                            />
                        ))}
                    </div>
                </div>
            ))}
        </LoadingSkeleton>
    );
}

function InformationCard({ children }: { children: React.ReactNode }) {
    return (
        <Card size="sm">
            <CardContent className="text-center text-sm text-muted-foreground">
                {children}
            </CardContent>
        </Card>
    );
}

function TabError({ onRetry }: { onRetry: () => void }) {
    return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={onRetry} />;
}

function FrequencyTab({ id }: { id: string }) {
    const frequency = useQuery(classroomFrequencyQueryOptions(id));
    const markLessons = useMarkLessons(id);

    if (frequency.isPending)
        return (
            <LoadingSkeleton label="Carregando frequência…" className="gap-2">
                <FrequencyContentSkeleton />
            </LoadingSkeleton>
        );
    if (frequency.isLoadingError) return <TabError onRetry={() => frequency.refetch()} />;

    return (
        <>
            {frequency.isError && <StaleDataNotice subject="a frequência" className="mb-2" />}
            {markLessons.isError && (
                <p role="alert" className="mb-2 text-sm text-destructive">
                    Não foi possível salvar a marcação. Tente novamente.
                </p>
            )}
            <FrequencyContent
                data={frequency.data}
                pending={markLessons.isPending}
                onMark={(lessons, status) =>
                    markLessons.mutate(lessons.map((lesson) => ({ lesson_id: lesson.id, status })))
                }
            />
        </>
    );
}

function GroupTitle({ title, count }: { title: string; count: number }) {
    return (
        <h3 className="mb-2 px-1 text-sm font-semibold">
            {title} <span className="font-normal text-muted-foreground">{count}</span>
        </h3>
    );
}

function MembersTab({ id }: { id: string }) {
    const members = useQuery(classroomMembersQueryOptions(id));

    if (members.isPending) return <MembersSkeleton />;
    if (members.isLoadingError) return <TabError onRetry={() => members.refetch()} />;
    const { professors, monitors, students } = members.data;
    if (professors.length + monitors.length + students.length === 0)
        return <InformationCard>Nenhum participante encontrado.</InformationCard>;

    return (
        <div className="flex flex-col gap-4">
            <MemberGroup title="Professores" count={professors.length}>
                {professors.map((professor) => (
                    <ProfessorRow key={professor.siape ?? professor.name} professor={professor} />
                ))}
            </MemberGroup>
            <MemberGroup title="Monitores" count={monitors.length}>
                {monitors.map((member) => (
                    <MemberRow key={member.registration} member={member} />
                ))}
            </MemberGroup>
            <MemberGroup title="Estudantes" count={students.length}>
                {students.map((member) => (
                    <MemberRow key={member.registration} member={member} />
                ))}
            </MemberGroup>
        </div>
    );
}

function MemberGroup({
    title,
    count,
    children
}: {
    title: string;
    count: number;
    children: React.ReactNode;
}) {
    if (count === 0) return null;
    return (
        <section>
            <GroupTitle title={title} count={count} />
            <div className="grid gap-3 lg:grid-cols-2">{children}</div>
        </section>
    );
}

function ProfessorRow({ professor }: { professor: Professor }) {
    const name = titleCase(professor.name);
    return (
        <PersonRow
            photo={professor.photo}
            name={
                professor.siape == null ? (
                    name
                ) : (
                    <Link
                        to="/professores/$siape"
                        params={{ siape: professor.siape }}
                        className="hover:text-primary"
                    >
                        {name}
                    </Link>
                )
            }
            email={professor.email}
        />
    );
}

function MemberRow({ member }: { member: Member }) {
    return (
        <PersonRow
            photo={member.photo}
            name={titleCase(member.name)}
            details={[member.course && titleCase(member.course.name), member.registration]
                .filter(Boolean)
                .join(' · ')}
            email={member.email}
        />
    );
}

function PersonRow({
    photo,
    name,
    details,
    email
}: {
    photo?: string | null;
    name: React.ReactNode;
    details?: string;
    email?: string | null;
}) {
    return (
        <Card>
            <CardContent className="flex items-center gap-4">
                <PersonPhoto src={photo} size="md" />
                <div className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
                    <p className="truncate text-base font-medium text-foreground">{name}</p>
                    {details && <p className="truncate">{details}</p>}
                    {email && (
                        <a className="break-all text-primary" href={mailto(email)}>
                            {email}
                        </a>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
