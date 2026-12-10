import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { apiClient } from './client.ts';
import { weekLessonsQueryOptions } from './lessons.ts';

export type Classroom = components['schemas']['ParticipantClassroom'];
export type ClassroomPost = components['schemas']['ClassroomPost'];
export type TeachingPlan = components['schemas']['ClassroomTeachingPlan'];
export type PostType = components['schemas']['PostType'];

export const finalGrade = (classroom: Classroom) => classroom.grade ?? null;

/** Conta no semestre: trancamento ou indeferimento tiram a turma. */
export const countsInSemester = ({ status }: Classroom) =>
    status !== 'trancado' && status !== 'denied';

/** Matrícula efetivada numa turma do SIGAA, com avaliações para acompanhar. */
export const isEnrolled = (classroom: Classroom) =>
    countsInSemester(classroom) &&
    classroom.status !== 'pending_enrollment' &&
    (!classroom.current || classroom.sigaa_id != null);

export const classroomsQueryOptions = api.queryOptions('get', '/classrooms');

export const semesterClassroomsQueryOptions = (semester: string) =>
    api.queryOptions('get', '/classrooms', { params: { query: { semester } } });

export const allClassroomsQueryOptions = api.queryOptions('get', '/classrooms', {
    params: { query: { semester: 'all' } }
});

export const classroomPostsQueryOptions = (id: string, type?: PostType) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/posts', {
        params: { path: { classroom_id: id }, ...(type ? { query: { type } } : {}) }
    });

export const classroomTeachingPlanQueryOptions = (id: string) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/teaching-plan', {
        params: { path: { classroom_id: id } }
    });

export const classroomPostDetailQueryOptions = (id: string, postId: string) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/posts/{post_id}', {
        params: { path: { classroom_id: id, post_id: postId } }
    });

export const classroomFrequencyQueryOptions = (id: string) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/frequency', {
        params: { path: { classroom_id: id } }
    });

export type ClassroomFrequency = components['schemas']['ClassroomFrequencyView'];
export type Lesson = components['schemas']['Lesson'];
export type LessonMark = components['schemas']['LessonMark'];
export type LessonMarkStatus = NonNullable<LessonMark['status']>;

/** Marca as aulas de uma vez (`null` desmarca) e relê a frequência e as aulas da semana. */
export function useMarkLessons(id: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (marks: LessonMark[]) => {
            const url = '/classrooms/{classroom_id}/frequency/lessons';
            const path = { classroom_id: id };
            const { error } = await apiClient.PATCH(url, { params: { path }, body: marks });
            if (error) throw new Error('Não foi possível salvar a marcação');
        },
        onSettled: () =>
            Promise.all([
                queryClient.invalidateQueries({
                    queryKey: classroomFrequencyQueryOptions(id).queryKey
                }),
                queryClient.invalidateQueries({ queryKey: weekLessonsQueryOptions.queryKey })
            ])
    });
}

export const classroomMembersQueryOptions = (id: string) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/members', {
        params: { path: { classroom_id: id } }
    });

export const classroomStatisticsQueryOptions = (id: string) =>
    api.queryOptions('get', '/classrooms/{classroom_id}/statistics', {
        params: { path: { classroom_id: id } }
    });
