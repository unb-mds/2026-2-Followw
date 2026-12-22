import { classKey, totalHours } from '@followw/core/lib/planned-schedule.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { Check } from 'lucide-react';

import type { SubmittedEnrollment } from '#/components/schedule/useEnrollment';

import { ListCard } from '#/components/ListCard';
import { Badge } from '#/components/ui/badge';

const submittedAtFormat = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo'
});

/** Última etapa: o SIGAA só registra o pedido, e as vagas saem no processamento. */
export function EnrollmentDone({ enrollment }: { enrollment: SubmittedEnrollment }) {
    const { items, removed, semester, submittedAt } = enrollment;
    return (
        <>
            <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
                <span className="mb-1.5 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check aria-hidden="true" className="size-6" />
                </span>
                <h3 className="text-xl font-bold tracking-tight">
                    {removed.length ? 'Atualização enviada' : 'Solicitação enviada'}
                </h3>
                <output className="max-w-72 leading-relaxed text-muted-foreground">
                    {items.length
                        ? `${plural(items.length, 'turma', 'turmas')} em ${semester}, somando ${totalHours(items)}h. As vagas são definidas no processamento da matrícula.`
                        : `Você não tem mais turmas solicitadas pelo Followw em ${semester}.`}
                </output>
            </div>
            <ListCard as="ul">
                {[...items, ...removed].map((item) => (
                    <li key={classKey(item)} className="flex items-center gap-3 py-3">
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="leading-snug font-semibold">{item.name}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {item.code} · T{item.number}
                            </span>
                        </span>
                        {item.removed_at ? (
                            <Badge variant="secondary">Retirada</Badge>
                        ) : (
                            <Badge variant="secondary" className="bg-warning/10 text-warning">
                                Em processamento
                            </Badge>
                        )}
                    </li>
                ))}
            </ListCard>
            <p className="text-center text-xs text-muted-foreground tabular-nums">
                Enviada em {submittedAtFormat.format(new Date(submittedAt))}
            </p>
        </>
    );
}
