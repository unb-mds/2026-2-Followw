import { flowTarget } from '@followw/core/lib/curriculum/target.ts';
import { titleCase } from '@followw/core/lib/profile.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { noop, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, notFound, rootRouteId } from '@tanstack/react-router';

import type { UserProfile } from '#/queries/me';

import { CourseSummary } from '#/components/curriculum/CourseSummary';
import { CurriculumView } from '#/components/curriculum/CurriculumView';
import { useDesktop } from '#/components/DesktopContext';
import { ErrorCard, ErrorState } from '#/components/ErrorState';
import { BackHeader } from '#/components/HeaderBar';
import { LoadingText } from '#/components/LoadingText';
import { useFlowSearch, validateFlowSearch } from '#/lib/curriculum/navigation';
import { useWidth } from '#/lib/width';
import { meQueryOptions, needsTranscript, resolvePendingProfile } from '#/queries/me';

export const Route = createFileRoute('/_app/cursos/$id')({
    codeSplitGroupings: [['loader'], ['component'], ['errorComponent'], ['pendingComponent']],
    params: {
        parse: ({ id }) => {
            const courseId = /^\d+$/.test(id) ? Number(id) : 0;
            if (!Number.isSafeInteger(courseId) || courseId <= 0)
                throw notFound({ routeId: rootRouteId });
            return { id: courseId };
        },
        stringify: ({ id }) => ({ id: String(id) })
    },
    validateSearch: validateFlowSearch,
    staticData: { presentation: 'fullscreen' },
    loaderDeps: ({ search }) => ({ matrix: search.matrix }),
    loader: async ({ context: { queryClient }, params: { id: courseId }, deps }) => {
        let user = await loadQuery(queryClient, meQueryOptions);
        if (user && !deps?.matrix && user.course?.id === courseId && needsTranscript(user))
            user = await resolvePendingProfile(queryClient, user).catch(() => user);
        const { ownCourse, loggedIn, entrySemester, matrixId } = flowTarget(
            user,
            courseId,
            deps?.matrix
        );
        if (ownCourse && !matrixId) return { courseName: user?.course?.name };
        const [course, curriculum] = await Promise.all([
            ownCourse
                ? user?.course
                : loadQuery(queryClient, courseQueryOptions(courseId)).catch(noop),
            loadQuery(queryClient, curriculumQueryOptions(courseId, entrySemester, matrixId)).catch(
                noop
            ),
            loggedIn && loadQuery(queryClient, allClassroomsQueryOptions).catch(noop),
            loggedIn && loadQuery(queryClient, completedSubjectsQueryOptions).catch(noop)
        ]);
        return {
            courseName:
                course && [course.name, curriculum && curriculum.track].filter(Boolean).join(' · ')
        };
    },
    head: ({ loaderData }) => ({
        meta: [
            {
                title: loaderData?.courseName
                    ? `Fluxograma de ${titleCase(loaderData.courseName)} | Followw`
                    : 'Fluxograma | Followw'
            }
        ]
    }),
    pendingComponent: () => (
        <div className="flex flex-col gap-4 px-4 lg:px-8">
            <FlowHeader />
            <LoadingText>Carregando fluxo…</LoadingText>
        </div>
    ),
    errorComponent: (props) => (
        <div className="flex flex-col gap-4 px-4 lg:px-8">
            <FlowHeader />
            <ErrorState {...props} />
        </div>
    ),
    component: FlowPage
});

function FlowHeader() {
    return <BackHeader to="/buscar" title="Fluxo acadêmico" />;
}

function FlowContent({
    ownCourse,
    loggedIn,
    course,
    entrySemester,
    matrixId,
    currentPeriod,
    subject,
    desktop,
    isPending,
    isError,
    onRetry,
    renderSummary
}: {
    ownCourse: boolean;
    loggedIn: boolean;
    course: UserProfile['course'] | undefined;
    entrySemester?: string;
    matrixId?: number;
    currentPeriod: number | null;
    subject?: string | null;
    desktop: boolean | null;
    isPending: boolean;
    isError: boolean;
    onRetry: () => void;
    renderSummary: (download?: React.ReactNode) => React.ReactNode;
}) {
    if (!ownCourse && isPending)
        return <LoadingText className="p-4">Carregando curso…</LoadingText>;
    if (!ownCourse && isError) {
        return (
            <div className="p-4">
                <ErrorCard message="Não foi possível carregar o curso." onRetry={onRetry} />
            </div>
        );
    }
    if (!course) return <p className="p-4">Curso não encontrado no catálogo.</p>;
    return (
        <CurriculumView
            key={`${course.id}:${matrixId ?? ''}`}
            courseId={course.id}
            courseName={course.name}
            entrySemester={entrySemester}
            matrixId={matrixId}
            currentPeriod={currentPeriod}
            selected={subject ?? undefined}
            ownCourse={ownCourse}
            loggedIn={loggedIn}
            desktop={desktop}
            renderSummary={renderSummary}
        />
    );
}

function FlowPage() {
    const eligible = useDesktop();
    const { ref, width } = useWidth<HTMLDivElement>();
    const desktop = width ? eligible : null;
    const [{ subject, matrix }, setSearch] = useFlowSearch();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { id: courseId } = Route.useParams();
    const { ownCourse, loggedIn, entrySemester, currentPeriod, matrixId, estimated } = flowTarget(
        user,
        courseId,
        matrix
    );
    const listed = useQuery({ ...courseQueryOptions(courseId), enabled: !ownCourse });
    const unlisted = listed.error instanceof ApiError && listed.error.isNotFound;
    const course = ownCourse ? user?.course : listed.data;
    const official = ownCourse && matrixId === user?.curriculum_sigaa_id;
    const selectMatrix = (selected: number) => void setSearch({ matrix: selected, subject: null });
    const renderSummary = (download?: React.ReactNode) =>
        course && (
            <div className="shrink-0 px-4 pb-5 lg:px-8">
                <CourseSummary
                    course={course}
                    entrySemester={entrySemester}
                    matrixId={matrixId}
                    estimated={estimated}
                    onMatrixChange={ownCourse ? undefined : selectMatrix}
                    progress={user ? (official ? user : 'estimate') : undefined}
                    download={download}
                />
            </div>
        );
    return (
        <div ref={ref} className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-4 lg:px-8">
                <FlowHeader />
            </div>
            {user && ownCourse && course && !matrixId ? (
                <p className="p-4 lg:px-8">
                    {needsTranscript(user)
                        ? 'Histórico ainda indisponível. A matriz aparecerá após a sincronização.'
                        : 'Não foi possível identificar a matriz curricular deste curso.'}
                </p>
            ) : (
                <FlowContent
                    ownCourse={ownCourse}
                    loggedIn={loggedIn}
                    course={course}
                    entrySemester={entrySemester}
                    matrixId={matrixId}
                    currentPeriod={currentPeriod}
                    subject={subject}
                    desktop={desktop}
                    isPending={listed.isPending}
                    isError={listed.isLoadingError && !unlisted}
                    onRetry={() => listed.refetch()}
                    renderSummary={renderSummary}
                />
            )}
        </div>
    );
}
