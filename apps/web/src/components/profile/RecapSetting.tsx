import { Link } from '@tanstack/react-router';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { useState } from 'react';

import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';
import { monthLabel, useRecapHistory } from '#/lib/recap';
import { recapConfig } from '#/lib/recap-config';

/** Item de Conta: rever o recap dos últimos 12 meses com aula. */
export function RecapSetting() {
    const [open, setOpen] = useState(false);
    const { months, loading, failed } = useRecapHistory(open);
    let empty = 'Ainda não há meses com aulas suas para rever.';
    if (loading) empty = 'Carregando os seus meses...';
    if (failed) empty = 'Não foi possível carregar as suas turmas. Tente de novo.';
    if (!recapConfig.enabled || recapConfig.historyMonths === 0) return null;
    return (
        <>
            <Button
                variant="ghost"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
                className="-mx-3 h-auto min-h-12 w-[calc(100%+1.5rem)] justify-start gap-3 rounded-none px-3 py-2.5"
            >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <CalendarDays className="size-4" aria-hidden="true" />
                </span>
                <span className="flex-1 text-left">Recaps do mês</span>
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Seus recaps</DialogTitle>
                        <DialogDescription>
                            Calculados neste aparelho com as suas turmas.
                        </DialogDescription>
                    </DialogHeader>
                    {months.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{empty}</p>
                    ) : (
                        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                            {months.map((month) => (
                                <li key={month}>
                                    <Link
                                        to="/recap"
                                        search={{ mes: month }}
                                        onClick={() => setOpen(false)}
                                        className="flex min-h-11 items-center justify-between rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted/60 focus-visible:focus-ring"
                                    >
                                        <span>{monthLabel(month)}</span>
                                        <ArrowRight className="size-4" aria-hidden="true" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
