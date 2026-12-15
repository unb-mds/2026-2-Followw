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
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { ClassroomPosts } from '@/components/classroom/ClassroomPosts';
import { ClassroomStatistics } from '@/components/classroom/ClassroomStatistics';
import { ClassroomSummary } from '@/components/classroom/ClassroomSummary';
import {
    FrequencyContent,
    FrequencyContentSkeleton
} from '@/components/classroom/FrequencyContent';
import { TeachingPlanLink } from '@/components/classroom/TeachingPlanLink';
import { ErrorCard, SIGAA_DOWN_MESSAGE, StaleDataNotice } from '@/components/ErrorState';
import { BackHeader } from '@/components/HeaderBar';
import { LoginPromptCard } from '@/components/home/LoginPromptCard';
import { CardSkeleton, LoadingSkeleton, repeat } from '@/components/LoadingSkeleton';
import { openLink } from '@/components/Markdown';
import { PersonPhoto } from '@/components/PersonPhoto';
import { Screen } from '@/components/Screen';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { SlideSwitch, useSlideDirection } from '@/lib/motion';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

type Member = components['schemas']['ClassroomMember'];
type Professor = components['schemas']['ProfessorRef'];

const TAB_LABELS: Record<ClassroomTab, string> = {
    frequency: 'Frequência',
    statistics: 'Estatísticas',
    posts: 'Postagens',
    members: 'Participantes'
};

const isTab = (value: unknown): value is ClassroomTab =>
    CLASSROOM_TABS.some((tab) => tab === value);

export default function ClassroomScreen() {
    const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
    const router = useRouter();
    const me = useQuery(meQueryOptions);
    const user = me.data;
    const classrooms = useQuery({ ...allClassroomsQueryOptions, enabled: Boolean(user) });
    const classroom = classrooms.data?.find((item) => item.id === id);
    const activeTab = classroom
        ? classroomTab(isTab(tab) ? tab : 'frequency', classroom.current)
        : 'frequency';
    const tabDirection = useSlideDirection(CLASSROOM_TABS.indexOf(activeTab));

    return (
        <Screen
            fullscreen
            header={<BackHeader to="/turmas" title="Minhas turmas" />}
            onRefreshData={(queryClient) =>
                Promise.all([
                    refreshQuery(queryClient, meQueryOptions),
                    user && refreshQuery(queryClient, allClassroomsQueryOptions),
                    classroom && refreshTab[activeTab](queryClient, classroom.id)
                ])
            }
        >
            {!user ? (
                me.isPending ? (
                    <ClassroomSkeleton />
                ) : (
                    <LoginPromptCard />
                )
            ) : classrooms.isLoadingError ? (
                <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={() => void classrooms.refetch()} />
            ) : classrooms.isPending ? (
                <ClassroomSkeleton />
            ) : !classroom ? (
                <InformationCard>
                    <Text className="text-center text-sm text-muted-foreground">
                        Turma não encontrada.
                    </Text>
                </InformationCard>
            ) : (
                <>
                    <ClassroomSummary classroom={classroom} />
                    <Tabs
                        value={activeTab}
                        onValueChange={(value) => router.setParams({ tab: value })}
                        className="mt-5 gap-4"
                    >
                        {/* sem leitura do plano ainda, a página dele consulta o SIGAA */}
                        {classroom.has_teaching_plan !== false && <TeachingPlanLink id={id} />}
                        <TabsList
                            variant="line"
                            accessibilityLabel="Detalhes da turma"
                            className="mr-0 h-auto w-full border-b border-border"
                        >
                            {CLASSROOM_TABS.filter(
                                (item) => classroomTab(item, classroom.current) === item
                            ).map((item) => (
                                <TabsTrigger
                                    key={item}
                                    value={item}
                                    className="h-auto min-w-0 py-2"
                                    activeClassName="text-primary dark:text-primary"
                                    indicatorClassName="bg-primary"
                                >
                                    <Text numberOfLines={1}>{TAB_LABELS[item]}</Text>
                                </TabsTrigger>
                            ))}
                        </TabsList>
                        <SlideSwitch id={activeTab} direction={tabDirection}>
                            <TabsContent value="posts">
                                <ClassroomPosts key={id} id={classroom.id} />
                            </TabsContent>
                            {classroom.current ? (
                                <TabsContent value="frequency">
                                    <FrequencyTab id={classroom.id} />
                                </TabsContent>
                            ) : (
                                <TabsContent value="statistics">
                                    <ClassroomStatistics id={classroom.id} />
                                </TabsContent>
                            )}
                            <TabsContent value="members">
                                <MembersTab id={classroom.id} />
                            </TabsContent>
                        </SlideSwitch>
                    </Tabs>
                </>
            )}
        </Screen>
    );
}

const refreshTab = {
    frequency: (queryClient, id) => refreshQuery(queryClient, classroomFrequencyQueryOptions(id)),
    statistics: (queryClient, id) =>
        Promise.all([
            refreshQuery(queryClient, classroomStatisticsQueryOptions(id)),
            refreshQuery(queryClient, classroomFrequencyQueryOptions(id))
        ]),
    posts: (queryClient, id) => refreshQuery(queryClient, classroomPostsQueryOptions(id)),
    members: (queryClient, id) => refreshQuery(queryClient, classroomMembersQueryOptions(id))
} satisfies Record<ClassroomTab, (queryClient: QueryClient, id: string) => Promise<unknown>>;

function InformationCard({ children }: { children: React.ReactNode }) {
    return (
        <Card size="sm">
            <CardContent>{children}</CardContent>
        </Card>
    );
}

function ClassroomSkeleton() {
    return (
        <LoadingSkeleton label="Carregando turma…" className="gap-0">
            <View className="flex-col gap-2">
                <Skeleton className="h-3 w-48" />
                <Skeleton className="h-7 w-3/4" />
                <View className="mt-2 flex-col gap-2">
                    {repeat(3, () => (
                        <Skeleton className="h-4 w-40" />
                    ))}
                </View>
            </View>
            <View className="mt-5 flex-col gap-4">
                <Skeleton className="h-10 w-full" />
                {repeat(4, () => (
                    <CardSkeleton lines={['h-3 w-1/3', 'w-3/4', 'w-1/2']} className="p-3" />
                ))}
            </View>
        </LoadingSkeleton>
    );
}

function MembersSkeleton() {
    return (
        <LoadingSkeleton label="Carregando participantes…" className="gap-4">
            {repeat(2, () => (
                <View className="flex-col gap-2">
                    <Skeleton className="h-5 w-32" />
                    <View className="gap-3">
                        {repeat(4, () => (
                            <CardSkeleton
                                media="aspect-3/4 w-14 rounded-lg"
                                lines={['h-5 w-2/3', 'w-1/2', 'w-3/4']}
                                className="gap-4"
                            />
                        ))}
                    </View>
                </View>
            ))}
        </LoadingSkeleton>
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
    if (frequency.isLoadingError) return <TabError onRetry={() => void frequency.refetch()} />;

    return (
        <>
            {frequency.isError && <StaleDataNotice subject="a frequência" className="mb-2" />}
            {markLessons.isError && (
                <Text role="alert" className="mb-2 text-sm text-destructive">
                    Não foi possível salvar a marcação. Tente novamente.
                </Text>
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
        <Text role="heading" aria-level={3} className="mb-2 px-1 text-sm font-semibold">
            {title} <Text className="text-sm font-normal text-muted-foreground">{count}</Text>
        </Text>
    );
}

function MembersTab({ id }: { id: string }) {
    const members = useQuery(classroomMembersQueryOptions(id));

    if (members.isPending) return <MembersSkeleton />;
    if (members.isLoadingError) return <TabError onRetry={() => void members.refetch()} />;
    const { professors, monitors, students } = members.data;
    if (professors.length + monitors.length + students.length === 0)
        return (
            <InformationCard>
                <Text className="text-center text-sm text-muted-foreground">
                    Nenhum participante encontrado.
                </Text>
            </InformationCard>
        );

    return (
        <View className="flex-col gap-4">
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
        </View>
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
        <View>
            <GroupTitle title={title} count={count} />
            <View className="gap-3">{children}</View>
        </View>
    );
}

function ProfessorRow({ professor }: { professor: Professor }) {
    const router = useRouter();
    const { siape } = professor;
    const name = titleCase(professor.name);
    return (
        <PersonRow
            photo={professor.photo}
            name={
                siape == null ? (
                    name
                ) : (
                    <Text
                        accessibilityRole="link"
                        onPress={() =>
                            router.push({ pathname: '/professores/[siape]', params: { siape } })
                        }
                        className="text-base font-medium active:text-primary"
                    >
                        {name}
                    </Text>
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
            <CardContent className="flex-row items-center gap-4">
                <PersonPhoto src={photo} size="md" />
                <View className="min-w-0 flex-1 gap-1">
                    <Text numberOfLines={1} className="text-base font-medium text-foreground">
                        {name}
                    </Text>
                    {details && (
                        <Text numberOfLines={1} className="text-sm text-muted-foreground">
                            {details}
                        </Text>
                    )}
                    {email && (
                        <Text
                            accessibilityRole="link"
                            onPress={() => openLink(mailto(email))}
                            className="text-sm text-primary active:opacity-70"
                        >
                            {email}
                        </Text>
                    )}
                </View>
            </CardContent>
        </Card>
    );
}
