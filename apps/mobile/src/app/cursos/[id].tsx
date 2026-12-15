import { flowTarget } from '@followw/core/lib/curriculum/target.ts';
import { titleCase } from '@followw/core/lib/profile.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { CourseSummary } from '@/components/curriculum/CourseSummary';
import { CurriculumView } from '@/components/curriculum/CurriculumView';
import { ErrorCard } from '@/components/ErrorState';
import { BackHeader } from '@/components/HeaderBar';
import { LoadingText } from '@/components/LoadingText';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Screen } from '@/components/Screen';
import { ShareButton } from '@/components/ShareButton';
import { Text } from '@/components/ui/text';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

const SUBJECT_CODE = /^[a-zA-Z0-9_-]{1,32}$/;

function parsePositiveInt(value: string | undefined): number | undefined {
    if (!value || !/^\d+$/.test(value)) return undefined;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export default function CourseFlowScreen() {
    const router = useRouter();
    const params = useLocalSearchParams<{ id: string; subject?: string; matrix?: string }>();
    const courseId = parsePositiveInt(params.id) ?? 0;
    const valid = courseId > 0;
    const selected =
        params.subject && SUBJECT_CODE.test(params.subject) ? params.subject : undefined;
    const matrixId = parsePositiveInt(params.matrix);
    const me = useQuery(meQueryOptions);
    const user = me.data;
    const { ownCourse, loggedIn, entrySemester, currentPeriod } = flowTarget(user, courseId);
    const listed = useQuery({ ...courseQueryOptions(courseId), enabled: valid && !ownCourse });
    const unlisted = listed.error instanceof ApiError && listed.error.isNotFound;
    const course = ownCourse ? user?.course : listed.data;

    if (!valid) return <NotFoundPage />;

    const sharePath = matrixId ? `/cursos/${courseId}?matrix=${matrixId}` : `/cursos/${courseId}`;
    const header = (
        <BackHeader
            to="/buscar"
            title="Fluxo acadêmico"
            actions={
                <ShareButton
                    title={course ? `Fluxograma de ${titleCase(course.name)}` : 'Fluxograma'}
                    path={sharePath}
                />
            }
        />
    );
    const renderSummary = (download?: React.ReactNode) =>
        course && (
            <View className="pb-5">
                <CourseSummary
                    course={course}
                    entrySemester={entrySemester}
                    matrixId={matrixId}
                    onMatrixChange={(next) =>
                        router.setParams({ matrix: String(next), subject: undefined })
                    }
                    estimate={loggedIn}
                    download={download}
                />
            </View>
        );

    let content: React.ReactNode = null;
    if (me.isPending || (!ownCourse && listed.isPending))
        content = <LoadingText className="p-4">Carregando curso…</LoadingText>;
    else if (!ownCourse && listed.isLoadingError && !unlisted)
        content = (
            <View className="p-4">
                <ErrorCard
                    message="Não foi possível carregar o curso."
                    onRetry={() => void listed.refetch()}
                />
            </View>
        );
    else if (!course) content = <Text className="p-4">Curso não encontrado no catálogo.</Text>;
    else if (!entrySemester)
        content = (
            <>
                {renderSummary()}
                <Text className="p-4">
                    Semestre de referência indisponível. Não foi possível identificar a matriz deste
                    curso.
                </Text>
            </>
        );

    if (content || !course || !entrySemester)
        return (
            <Screen fullscreen header={header}>
                {content}
            </Screen>
        );
    return (
        <CurriculumView
            key={`${course.id}:${matrixId ?? ''}`}
            courseId={course.id}
            courseName={course.name}
            entrySemester={entrySemester}
            matrixId={matrixId}
            currentPeriod={currentPeriod}
            selected={selected}
            ownCourse={ownCourse}
            loggedIn={loggedIn}
            header={header}
            renderSummary={renderSummary}
        />
    );
}
