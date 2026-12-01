import type { CatalogSubject } from '@followw/core/queries/subjects.ts';

import { reasonLabel } from '@followw/core/queries/recommendations.ts';
import { Check, CircleHelp } from 'lucide-react';

import { Badge } from '#/components/ui/badge';
import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from '#/components/ui/dialog';

export function RecommendationReasons({ subject }: { subject: CatalogSubject }) {
    const reasons = subject.recommendation?.reasons ?? [];
    return (
        <ul aria-label="Critérios atendidos" className="flex flex-col gap-2 text-sm">
            {reasons.map((reason) => (
                <li key={reason.code} className="flex items-center gap-2">
                    <Badge className="size-5 rounded-full bg-primary/10 p-0 text-primary">
                        <Check aria-hidden="true" />
                    </Badge>
                    <span>{reasonLabel(reason)}</span>
                </li>
            ))}
            {reasons.length === 0 && (
                <li>Atende aos critérios para cursar, sem bônus de prioridade.</li>
            )}
        </ul>
    );
}

export function RecommendationWhy(subject: CatalogSubject) {
    return (
        <div className="flex flex-col gap-3 border-t p-3">
            <Dialog>
                <DialogTrigger render={<Button variant="ghost" size="sm" className="self-start" />}>
                    <CircleHelp aria-hidden="true" />
                    Por que esta matéria?
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Por que esta matéria?</DialogTitle>
                        <DialogDescription>{subject.name}</DialogDescription>
                    </DialogHeader>
                    <RecommendationReasons subject={subject} />
                </DialogContent>
            </Dialog>
        </div>
    );
}
