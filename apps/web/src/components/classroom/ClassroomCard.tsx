import type { StudentClassroom } from '@followw/core/lib/planned-schedule.ts';

import { describeSchedule } from '@followw/core/lib/schedule.ts';
import { finalGrade } from '@followw/core/queries/classrooms.ts';

import { ClassCard } from '#/components/home/ClassCard';

export function ClassroomCard({
    classroom,
    onClick
}: {
    classroom: StudentClassroom;
    onClick?: () => void;
}) {
    return (
        <ClassCard
            title={classroom.subject.name}
            time={describeSchedule(classroom.schedule) ?? 'Horário a definir'}
            location={classroom.current ? (classroom.room ?? null) : undefined}
            grade={finalGrade(classroom)}
            status={
                classroom.receiptStatus ??
                (classroom.status === 'pending_enrollment'
                    ? 'pending'
                    : classroom.status === 'denied'
                      ? 'denied'
                      : 'normal')
            }
            onClick={onClick}
        />
    );
}
