import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useIsRestoring } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Download, Loader2, Trash2 } from 'lucide-react';

import { Button, buttonVariants } from '#/components/ui/button';
import { cn } from '#/lib/shadcn';
import { useExportAccountData } from '#/queries/export-data';

export function UserDataSection() {
    const online = useOnline();
    const restoring = useIsRestoring();
    const download = useExportAccountData();

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Seus dados</h2>
            <div className="overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/8">
                <Button
                    type="button"
                    variant="ghost"
                    disabled={!online || restoring || download.isPending}
                    onClick={() => download.mutate()}
                    className="h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4"
                >
                    {download.isPending ? (
                        <Loader2
                            className="size-5 shrink-0 animate-spin text-primary"
                            aria-hidden="true"
                        />
                    ) : (
                        <Download className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    <span className="flex-1 text-left">
                        {download.isPending ? 'Exportando seus dados…' : 'Exportar meus dados'}
                    </span>
                </Button>
                <Link
                    to="/excluir-conta"
                    className={cn(
                        buttonVariants({ variant: 'ghost' }),
                        'h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4 text-destructive hover:bg-destructive/10 hover:text-destructive'
                    )}
                >
                    <Trash2 className="size-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-left">Excluir meus dados</span>
                    <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
            </div>
            {!online && (
                <output className="text-sm text-muted-foreground">{OFFLINE_MESSAGE}</output>
            )}
            {download.isError && (
                <p role="alert" className="text-sm text-destructive">
                    {download.error instanceof ApiError && download.error.isTooManyRequests
                        ? 'Muitas exportações seguidas. Aguarde um minuto e tente novamente.'
                        : 'Não foi possível exportar seus dados. Tente novamente.'}
                </p>
            )}
        </section>
    );
}
