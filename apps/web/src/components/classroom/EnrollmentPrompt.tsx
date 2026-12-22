import type { OpenEnrollment } from '@followw/core/calendar.ts';

import { Link } from '@tanstack/react-router';
import { CalendarPlus } from 'lucide-react';

import { buttonVariants } from '#/components/ui/button';
import { Card, CardContent } from '#/components/ui/card';

/** Semestre com matrícula aberta e ainda sem turmas: leva à busca, onde a grade é montada. */
export function EnrollmentPrompt({ enrollment }: { enrollment: OpenEnrollment }) {
    const { semester, endDate, endTime } = enrollment;
    const [, month, day] = endDate.split('-');
    return (
        <Card>
            <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <CalendarPlus aria-hidden="true" className="size-6" />
                </span>
                <div className="flex max-w-sm flex-col gap-1">
                    <h2 className="text-base font-semibold">
                        Você ainda não tem turmas em {semester}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        A matrícula está aberta até {day}/{month}, às {endTime}. Monte sua grade e
                        envie a solicitação.
                    </p>
                </div>
                <Link
                    to="/buscar"
                    search={{ semester }}
                    className={buttonVariants({ size: 'lg', className: 'mt-1' })}
                >
                    Fazer matrícula
                </Link>
            </CardContent>
        </Card>
    );
}
