import type { UserProfile } from '../../queries/me.ts';

import { getCurrentSemester } from '../../calendar.ts';
import { currentCurriculumPeriod } from '../../queries/subjects.ts';

/** O curso do aluno usa a matriz oficial ou estimada. Outro curso usa a ativa mais recente. */
export function flowTarget(
    user:
        | Pick<
              UserProfile,
              'course' | 'entry_semester' | 'curriculum_sigaa_id' | 'estimated_curriculum_sigaa_id'
          >
        | null
        | undefined,
    courseId: number,
    selected?: number | null
) {
    const semester = getCurrentSemester()?.semester;
    const ownCourse = courseId === user?.course?.id;
    const profileMatrix = user?.curriculum_sigaa_id ?? user?.estimated_curriculum_sigaa_id;
    const matrixId = selected ?? (ownCourse ? profileMatrix : null) ?? undefined;
    return {
        ownCourse,
        matrixId,
        estimated:
            ownCourse &&
            !user?.curriculum_sigaa_id &&
            matrixId != null &&
            matrixId === user?.estimated_curriculum_sigaa_id,
        loggedIn: Boolean(user),
        entrySemester: ownCourse ? (user?.entry_semester ?? undefined) : undefined,
        currentPeriod: ownCourse ? currentCurriculumPeriod(user?.entry_semester, semester) : null
    };
}
