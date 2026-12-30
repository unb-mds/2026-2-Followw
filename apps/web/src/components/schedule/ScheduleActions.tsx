import type { GridSemester } from '@followw/core/lib/planned-schedule.ts';

import { ApiError } from '@followw/core/queries/errors.ts';
import { Download, FileText } from 'lucide-react';
import { useState } from 'react';

import type { Enrollment } from '#/components/schedule/useEnrollment';

import { PrintPreview } from '#/components/PrintPreview';
import { EnrollButton } from '#/components/schedule/EnrollButton';
import { Button } from '#/components/ui/button';
import { saveFile } from '#/lib/download';
import { createSchedulePng } from '#/lib/schedule-image';
import { useEnrollmentReceipt } from '#/queries/enrollments';

/** Rodapé fixo da grade: as ações da etapa atual e o erro da última tentativa. */
export function ScheduleActions({
    grid,
    enrollment,
    finish
}: {
    grid: GridSemester[];
    enrollment: Enrollment;
    /** Botão que encerra o fluxo: fecha o modal ou volta para a grade no desktop. */
    finish: React.ReactNode;
}) {
    const { step } = enrollment;
    if (step === 'done') return <DoneActions finish={finish} />;
    if (grid.length === 0 && !enrollment.hasChanges && !enrollment.submitted) return null;
    return <GridActions grid={grid} enrollment={enrollment} />;
}

function Actions({ error, children }: { error?: string | false; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-2.5 border-t p-4 text-sm">
            {error && (
                <p role="alert" className="text-destructive">
                    {error}
                </p>
            )}
            <div className="flex gap-2">{children}</div>
        </div>
    );
}

function GridActions({ grid, enrollment }: { grid: GridSemester[]; enrollment: Enrollment }) {
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState(false);
    const download = async () => {
        setExporting(true);
        setExportError(false);
        try {
            saveFile(await createSchedulePng(grid), 'minha-grade-followw.png');
        } catch {
            setExportError(true);
        } finally {
            setExporting(false);
        }
    };
    return (
        <Actions error={exportError && 'Não foi possível baixar a grade. Tente novamente.'}>
            {grid.length > 0 && (
                <Button
                    variant="outline"
                    className="h-10 flex-1"
                    disabled={exporting}
                    onClick={() => void download()}
                >
                    <Download aria-hidden="true" />
                    {exporting ? 'Gerando imagem…' : 'Baixar imagem'}
                </Button>
            )}
            <EnrollButton enrollment={enrollment} className="h-10 flex-1" />
            {enrollment.submitted && !enrollment.hasChanges && (
                <Button className="h-10 flex-1" onClick={() => enrollment.goTo('done')}>
                    Ver comprovante
                </Button>
            )}
        </Actions>
    );
}

function DoneActions({ finish }: { finish: React.ReactNode }) {
    const receipt = useEnrollmentReceipt();
    const error =
        receipt.error instanceof ApiError &&
        receipt.error.isConflict &&
        typeof receipt.error.detail === 'string'
            ? receipt.error.detail
            : receipt.isError && 'Não foi possível abrir o comprovante. Tente novamente.';
    return (
        <Actions error={error}>
            <Button
                variant="outline"
                className="h-10 flex-1"
                disabled={receipt.isPending}
                onClick={() => receipt.mutate()}
            >
                <FileText aria-hidden="true" />
                {receipt.isPending ? 'Abrindo…' : 'Abrir comprovante'}
            </Button>
            {finish}
            {receipt.data && (
                <PrintPreview
                    title="Comprovante de matrícula"
                    file={receipt.data}
                    onClose={receipt.reset}
                />
            )}
        </Actions>
    );
}
