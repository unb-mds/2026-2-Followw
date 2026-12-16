import type { PrintableReport, StudentDocument } from '@followw/core/lib/documents.ts';

import {
    documentErrorMessage,
    printableReports,
    studentDocuments
} from '@followw/core/lib/documents.ts';
import { useOnline } from '@followw/core/lib/online.ts';
import {
    CalendarDays,
    Download,
    FileText,
    GraduationCap,
    IdCard,
    ListChecks,
    Printer
} from 'lucide-react';

import type { useDownloadDocument } from '#/queries/documents';

import { ListCard } from '#/components/ListCard';
import { PrintPreview } from '#/components/profile/PrintPreview';
import { Button } from '#/components/ui/button';
import { Spinner } from '#/components/ui/spinner';
import { cn } from '#/lib/shadcn';
import { usePrintReport } from '#/queries/documents';

type Entry = { icon: typeof IdCard; shortLabel: string } & (
    | { document: StudentDocument; report?: never }
    | { report: PrintableReport; document?: never }
    | { document?: never; report?: never }
);
const documents: Entry[] = [
    { document: 'student-card', icon: IdCard, shortLabel: 'Carteirinha' },
    { document: 'transcript', icon: FileText, shortLabel: 'Histórico' },
    {
        report: 'enrollment-certificate',
        icon: CalendarDays,
        shortLabel: printableReports['enrollment-certificate'].label
    },
    { report: 'grades', icon: ListChecks, shortLabel: printableReports.grades.label },
    { icon: GraduationCap, shortLabel: 'Diploma' }
];

export function DocumentDownloads({
    download
}: {
    download: ReturnType<typeof useDownloadDocument>;
}) {
    const preview = usePrintReport();
    const online = useOnline();

    return (
        <div className="flex flex-col gap-2">
            <ListCard>
                {documents.map(({ document, report, icon: Icon, shortLabel }) => {
                    const label = document ? studentDocuments[document].label : shortLabel;
                    const action = report ? preview : download;
                    const current = (report ?? document) === action.variables;
                    const isPending = current && action.isPending;
                    const message =
                        current && action.isError ? documentErrorMessage(action.error) : null;
                    const ActionIcon = report ? Printer : Download;
                    return (
                        <div key={shortLabel} className="-mx-3">
                            <Button
                                type="button"
                                variant="ghost"
                                className="h-auto min-h-12 w-full justify-start gap-3 rounded-none px-3 py-2.5"
                                disabled={
                                    (!document && !report) ||
                                    !online ||
                                    preview.isPending ||
                                    download.isPending
                                }
                                aria-label={`${report ? 'Visualizar' : 'Baixar'} ${label.toLowerCase()}`}
                                aria-busy={isPending}
                                onClick={() => {
                                    if (report) {
                                        download.reset();
                                        preview.mutate(report);
                                    } else if (document) {
                                        preview.reset();
                                        download.mutate(document);
                                    }
                                }}
                            >
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <Icon className="size-4" aria-hidden="true" />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col text-left">
                                    <span>{shortLabel}</span>
                                    {(isPending || message) && (
                                        <span
                                            role={message ? 'alert' : undefined}
                                            className={cn(
                                                'text-xs font-normal wrap-anywhere whitespace-normal',
                                                message
                                                    ? 'text-destructive'
                                                    : 'text-muted-foreground'
                                            )}
                                        >
                                            {isPending ? 'Processando documento…' : message}
                                        </span>
                                    )}
                                </span>
                                {isPending ? (
                                    <Spinner aria-label="Preparando documento" />
                                ) : (
                                    <ActionIcon
                                        aria-hidden="true"
                                        className="text-muted-foreground"
                                    />
                                )}
                            </Button>
                        </div>
                    );
                })}
            </ListCard>
            {preview.isSuccess && (
                <PrintPreview
                    key={preview.submittedAt}
                    title={printableReports[preview.variables].label}
                    file={preview.data}
                    onClose={preview.reset}
                />
            )}
            {!online && (
                <output className="block px-1 text-xs text-muted-foreground">
                    Conecte-se à internet para baixar os documentos.
                </output>
            )}
        </div>
    );
}
