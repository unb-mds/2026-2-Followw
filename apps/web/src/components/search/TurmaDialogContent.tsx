import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { X } from 'lucide-react';

import { Button } from '#/components/ui/button';
import {
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';

/** Moldura do modal da turma, na busca e nas turmas em processamento. */
export function TurmaDialogContent({
    subject,
    classroom,
    children
}: {
    subject: { code: string; name: string };
    classroom: Pick<SubjectClassroom, 'number' | 'semester'>;
    children: React.ReactNode;
}) {
    return (
        <DialogContent
            className="max-h-9/10 overflow-y-auto rounded-2xl sm:max-w-lg"
            showCloseButton={false}
        >
            <div className="flex items-start gap-3">
                <DialogHeader className="min-w-0 flex-1">
                    <DialogDescription className="text-xs">
                        {subject.code} · Turma {classroom.number} · {classroom.semester}
                    </DialogDescription>
                    <DialogTitle className="text-lg leading-snug font-semibold">
                        {subject.name}
                    </DialogTitle>
                </DialogHeader>
                <DialogClose
                    render={<Button variant="ghost" size="icon-lg" />}
                    aria-label="Fechar detalhes da turma"
                >
                    <X className="size-5" aria-hidden="true" />
                </DialogClose>
            </div>
            {children}
        </DialogContent>
    );
}
