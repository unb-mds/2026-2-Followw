import { Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';

type Props = {
    file: Blob;
    title: string;
    onClose: () => void;
};

export function PrintPreview({ file, title, onClose }: Props) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [area, setArea] = useState<HTMLDivElement | null>(null);
    const [size, setSize] = useState<{ width: number; height: number }>();
    const [available, setAvailable] = useState(0);
    const [zoom, setZoom] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [printError, setPrintError] = useState<string | null>(null);

    useEffect(() => {
        const view = frame.current;
        if (!area || !view) return undefined;
        // O srcdoc força o modo padrão e altera a paginação das notas.
        const url = URL.createObjectURL(file);
        view.src = url;
        const observer = new ResizeObserver(([entry]) =>
            setAvailable(entry?.contentRect.width ?? 0)
        );
        observer.observe(area);
        return () => {
            observer.disconnect();
            URL.revokeObjectURL(url);
        };
    }, [file, area]);

    function measure() {
        const view = frame.current;
        if (!view) return;
        let doc: Document | null;
        try {
            doc = view.contentDocument;
        } catch {
            setLoadFailed(true);
            return;
        }
        if (!doc || doc.URL === 'about:blank') return;
        const report = doc.body?.firstElementChild;
        if (!report || Array.from(doc.images).some((img) => !img.naturalWidth)) {
            setLoadFailed(true);
            return;
        }
        view.style.width = '';
        const width = Math.ceil(report.getBoundingClientRect().width) + 40;
        view.style.width = `${width}px`;
        setSize({ width, height: Math.ceil(report.getBoundingClientRect().bottom) + 20 });
    }

    function print() {
        const target = frame.current?.contentWindow;
        if (!target) {
            setPrintError('Não foi possível abrir a janela de impressão neste navegador.');
            return;
        }
        setPrintError(null);
        // Navegadores usam o título da janela principal ao sugerir o nome do PDF.
        const previousTitle = document.title;
        document.title = title;
        try {
            target.focus();
            target.print();
        } catch {
            setPrintError('Não foi possível abrir a janela de impressão neste navegador.');
        } finally {
            document.title = previousTitle;
        }
    }

    const scale = size && available && !zoom ? Math.min(1, available / size.width) : 1;
    const ZoomIcon = zoom ? ZoomOut : ZoomIn;
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="flex h-5/6 flex-col gap-3 sm:max-w-5xl">
                <DialogHeader className="pr-8">
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>
                        Na janela de impressão, escolha “Salvar como PDF”, A4 em retrato e desative
                        cabeçalhos e rodapés.
                    </DialogDescription>
                </DialogHeader>
                <div
                    ref={setArea}
                    className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted p-2"
                >
                    {!size && !loadFailed && <output>Preparando prévia…</output>}
                    <div
                        className="mx-auto overflow-hidden bg-white shadow-sm"
                        style={{
                            width: size && size.width * scale,
                            height: size ? size.height * scale : 0
                        }}
                    >
                        <iframe
                            ref={frame}
                            title={title}
                            sandbox="allow-same-origin allow-modals"
                            referrerPolicy="no-referrer"
                            onLoad={measure}
                            onError={() => setLoadFailed(true)}
                            className="block origin-top-left border-0"
                            style={{ height: size?.height, transform: 'scale(' + scale + ')' }}
                        />
                    </div>
                </div>
                {(loadFailed || printError) && (
                    <p role="alert" className="text-xs text-destructive">
                        {loadFailed
                            ? 'Não foi possível exibir o documento completo. Feche e tente novamente.'
                            : printError}
                    </p>
                )}
                <div className="flex items-center justify-end gap-2">
                    <Button
                        variant="outline"
                        size="icon"
                        disabled={!size || available >= size.width}
                        aria-label={zoom ? 'Ajustar à largura' : 'Ampliar documento'}
                        onClick={() => setZoom(!zoom)}
                    >
                        <ZoomIcon aria-hidden="true" />
                    </Button>
                    <Button disabled={!size || loadFailed} onClick={print}>
                        <Printer aria-hidden="true" />
                        Imprimir / Salvar PDF
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
