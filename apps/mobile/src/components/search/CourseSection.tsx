import { titleCase } from '@followw/core/lib/profile.ts';
import { type CoursePage, coursesQueryOptions } from '@followw/core/queries/courses.ts';
import { useRouter } from 'expo-router';
import { GraduationCap } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { PagedSection } from '@/components/search/PagedSection';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Rise } from '@/lib/motion';

export function CourseSection({
    page,
    q,
    onShowAll
}: {
    page: CoursePage;
    q: string | null;
    onShowAll?: () => void;
}) {
    const router = useRouter();
    return (
        <PagedSection
            title="Cursos"
            count={`${page.total} ${page.total === 1 ? 'curso' : 'cursos'}`}
            noun="cursos"
            first={page}
            pageOptions={(number) => coursesQueryOptions(q, number)}
            onShowAll={onShowAll}
        >
            {(courses) => (
                <View className="gap-3">
                    {courses.map((course, index) => (
                        <Rise
                            key={`${course.id}:${course.matrix ?? ''}`}
                            index={index % Math.max(1, page.items.length)}
                        >
                            <Pressable
                                accessibilityRole="link"
                                accessibilityHint="Abrir fluxograma do curso"
                                onPress={() =>
                                    router.push({
                                        pathname: '/cursos/[id]',
                                        params: {
                                            id: String(course.id),
                                            ...(course.matrix
                                                ? { matrix: String(course.matrix) }
                                                : {})
                                        }
                                    })
                                }
                                className="flex-row items-center gap-4 overflow-hidden rounded-2xl border border-foreground/8 bg-card p-5 shadow-card active:bg-primary/5"
                            >
                                <View className="size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                                    <Icon as={GraduationCap} className="size-8 text-primary" />
                                </View>
                                <View className="min-w-0 flex-1 gap-2">
                                    <Text className="text-base leading-snug font-semibold">
                                        {titleCase(course.name)}
                                        {course.track && ` · ${titleCase(course.track)}`}
                                    </Text>
                                    <Text className="text-sm font-medium text-primary">
                                        {course.degree ? titleCase(course.degree) : 'Curso'}
                                        {course.shift && ` · ${titleCase(course.shift)}`}
                                    </Text>
                                    <Text className="text-xs text-muted-foreground">
                                        {titleCase(course.unit.name)}
                                    </Text>
                                </View>
                            </Pressable>
                        </Rise>
                    ))}
                </View>
            )}
        </PagedSection>
    );
}
