import type { UserProfile } from '../../queries/me.ts';

import { getCurrentSemester, listSemesters } from '../../calendar.ts';
import { currentCurriculumPeriod } from '../../queries/subjects.ts';

/** O próprio curso usa a matriz do SIGAA. Sem ID, o catálogo prioriza a ativa mais recente. */
export function flowTarget(
    user: Pick<UserProfile, 'course' | 'entry_semester' | 'curriculum_sigaa_id'> | null | undefined,
    courseId: number,
    selected?: number | null
) {
    const semester = getCurrentSemester()?.semester;
    const reference =
        semester ??
        listSemesters().reduce<string | undefined>(
            (last, item) => (!last || item.semester > last ? item.semester : last),
            undefined
        );
    const ownCourse = courseId === user?.course?.id;
    return {
        ownCourse,
        matrixId: selected ?? (ownCourse ? user?.curriculum_sigaa_id : null) ?? undefined,
        loggedIn: Boolean(user),
        entrySemester: ownCourse ? (user?.entry_semester ?? reference) : reference,
        currentPeriod: ownCourse ? currentCurriculumPeriod(user?.entry_semester, semester) : null
    };
}
