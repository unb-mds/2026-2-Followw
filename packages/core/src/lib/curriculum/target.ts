import type { UserProfile } from '../../queries/me.ts';

import { getCurrentSemester } from '../../calendar.ts';
import { currentCurriculumPeriod } from '../../queries/subjects.ts';

/** O curso do aluno usa o ingresso dele; outro curso, a matriz vigente no semestre atual. */
export function flowTarget(
    user: Pick<UserProfile, 'course' | 'entry_semester' | 'curriculum_sigaa_id'> | null | undefined,
    courseId: number,
    selected?: number | null
) {
    const semester = getCurrentSemester()?.semester;
    const ownCourse = courseId === user?.course?.id;
    return {
        ownCourse,
        matrixId: selected ?? (ownCourse ? user?.curriculum_sigaa_id : null) ?? undefined,
        loggedIn: Boolean(user),
        entrySemester: ownCourse ? (user?.entry_semester ?? semester) : semester,
        currentPeriod: ownCourse ? currentCurriculumPeriod(user?.entry_semester, semester) : null
    };
}
