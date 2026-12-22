import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Download, Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button, buttonVariants } from '#/components/ui/button';
import { exportAccountData } from '#/lib/export-data';

export function UserDataSection() {
    const online = useOnline();
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState(false);

    async function handleExport() {
        if (!online || exporting) return;
        setExporting(true);
        setExportError(false);
        try {
            await exportAccountData();
        } catch {
            setExportError(true);
        } finally {
            setExporting(false);
        }
    }

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Seus dados</h2>
            <div className="divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/8">
                <Button
                    type="button"
                    variant="ghost"
                    disabled={!online || exporting}
                    onClick={handleExport}
                    className="h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4"
                >
                    {exporting ? (
                        <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                        <Download className="size-5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="flex-1 text-left">
                        {exporting ? 'Exportando seus dados…' : 'Exportar meus dados (JSON)'}
                    </span>
                </Button>
                <Link
                    to="/excluir-conta"
                    className={buttonVariants({
                        variant: 'ghost',
                        className:
                            'h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4 text-destructive hover:bg-destructive/10 hover:text-destructive'
                    })}
                >
                    <Trash2 className="size-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-left">Excluir meus dados</span>
                    <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
            </div>
            {!online && (
                <output className="text-sm text-muted-foreground">{OFFLINE_MESSAGE}</output>
            )}
            {exportError && (
                <p role="alert" className="text-sm text-destructive">
                    Não foi possível exportar seus dados. Tente novamente.
                </p>
            )}
        </section>
    );
}
