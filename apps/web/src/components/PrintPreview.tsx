import { Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { LoadingText } from '#/components/LoadingText';
import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';
import { cn } from '#/lib/shadcn';

/** Folga em volta do documento na prévia. */
const MARGIN = 20;

/** Mostra um documento HTML do SIGAA e o imprime pelo próprio navegador. */
export function PrintPreview({
    file,
    title,
    onClose
}: {
    file: Blob;
    title: string;
    onClose: () => void;
}) {
    const frame = useRef<HTMLIFrameElement>(null);
    const restoreTitle = useRef<(() => void) | null>(null);
    const [area, setArea] = useState<HTMLDivElement | null>(null);
    const [available, setAvailable] = useState(0);
    const [size, setSize] = useState<{ width: number; height: number }>();
    const [zoomed, setZoomed] = useState(false);
    const [error, setError] = useState<string>();

    useEffect(() => {
        if (!area || !frame.current) return undefined;
        setSize(undefined);
        setError(undefined);
        setZoomed(false);
        // `srcdoc` forçaria um modo de renderização diferente do SIGAA.
        const url = URL.createObjectURL(file);
        frame.current.src = url;
        const observer = new ResizeObserver(([entry]) =>
            setAvailable(entry?.contentRect.width ?? 0)
        );
        observer.observe(area);
        return () => {
            restoreTitle.current?.();
            observer.disconnect();
            URL.revokeObjectURL(url);
        };
    }, [file, area]);

    const measure = () => {
        const content = frame.current?.contentDocument;
        if (content?.URL === 'about:blank') return;
        const report = content?.body?.firstElementChild?.getBoundingClientRect();
        if (!report?.width) {
            setError('Não foi possível exibir o documento. Feche e tente novamente.');
            return;
        }
        setSize({
            width: Math.ceil(report.width) + 2 * MARGIN,
            height: Math.ceil(report.bottom) + MARGIN
        });
    };

    const print = () => {
        // O navegador sugere o título da página como nome do PDF.
        const pageTitle = document.title;
        let restored = false;
        const restore = () => {
            if (restored) return;
            restored = true;
            document.title = pageTitle;
            restoreTitle.current = null;
        };
        document.title = title;
        try {
            const target = frame.current?.contentWindow;
            if (!target) throw new Error('Documento fechado.');
            const canListen = typeof target.addEventListener === 'function';
            if (canListen) {
                restoreTitle.current = restore;
                target.addEventListener('afterprint', restore, { once: true });
                window.addEventListener('afterprint', restore, { once: true });
            }
            target.focus();
            target.print();
            setError(undefined);
            if (!canListen) restore();
        } catch {
            restore();
            setError('Não foi possível abrir a janela de impressão neste navegador.');
        }
    };

    const fits = !size || available === 0 || available >= size.width;
    const scale = fits || zoomed ? 1 : available / size.width;
    const ZoomIcon = zoomed ? ZoomOut : ZoomIn;
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-9/10 flex-col sm:max-w-5xl">
                <DialogHeader className="pr-8">
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>
                        Para guardar uma cópia, escolha “Salvar como PDF” na janela de impressão.
                    </DialogDescription>
                </DialogHeader>
                <div
                    ref={setArea}
                    className={cn(
                        'min-h-0 scrollbar-gutter-stable overflow-auto rounded-lg border bg-muted',
                        error && !size && 'hidden'
                    )}
                >
                    {!size && !error && <LoadingText>Preparando documento…</LoadingText>}
                    <div
                        className="mx-auto overflow-hidden bg-white"
                        style={{
                            width: size && size.width * scale,
                            height: size ? size.height * scale : 0
                        }}
                    >
                        <iframe
                            ref={frame}
                            title={title}
                            sandbox="allow-same-origin allow-modals"
                            onLoad={measure}
                            className="block origin-top-left"
                            style={{ ...size, transform: `scale(${scale})` }}
                        />
                    </div>
                </div>
                {error && (
                    <p role="alert" className="text-destructive">
                        {error}
                    </p>
                )}
                <div className="flex justify-end gap-2">
                    {!fits && (
                        <Button
                            variant="outline"
                            size="icon"
                            className="size-10"
                            aria-label={zoomed ? 'Ajustar à largura' : 'Ampliar documento'}
                            onClick={() => setZoomed(!zoomed)}
                        >
                            <ZoomIcon aria-hidden="true" />
                        </Button>
                    )}
                    <Button className="h-10 max-sm:flex-1" disabled={!size} onClick={print}>
                        <Printer aria-hidden="true" />
                        Imprimir ou salvar PDF
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
