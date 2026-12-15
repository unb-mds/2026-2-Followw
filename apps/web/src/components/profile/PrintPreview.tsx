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
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const view = frame.current;
        if (!area || !view) return undefined;
        // O srcdoc força o modo padrão e altera a paginação das notas.
        const url = URL.createObjectURL(file);
        view.src = url;
        const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
        observer.observe(area);
        return () => {
            observer.disconnect();
            URL.revokeObjectURL(url);
        };
    }, [file, area]);

    function measure() {
        const view = frame.current;
        const doc = view?.contentDocument;
        if (!view || !doc || doc.URL === 'about:blank') return;
        const report = doc.body.firstElementChild;
        if (!report || Array.from(doc.images).some((img) => !img.naturalWidth)) {
            setFailed(true);
            return;
        }
        const width = Math.ceil(report.getBoundingClientRect().width) + 40;
        view.style.width = width + 'px';
        setSize({ width, height: Math.ceil(report.getBoundingClientRect().bottom) + 20 });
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
                        Na janela de impressão, escolha “Salvar como PDF” e use A4 em retrato.
                    </DialogDescription>
                </DialogHeader>
                <div
                    ref={setArea}
                    className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted p-2"
                >
                    {failed && (
                        <p role="alert">
                            Não foi possível exibir o documento completo. Feche e tente novamente.
                        </p>
                    )}
                    {!size && !failed && <output>Preparando prévia…</output>}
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
                            onLoad={measure}
                            onError={() => setFailed(true)}
                            className="block origin-top-left border-0"
                            style={{ height: size?.height, transform: 'scale(' + scale + ')' }}
                        />
                    </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                    <Button
                        variant="outline"
                        size="icon"
                        disabled={!size || available >= size.width}
                        aria-label={zoom ? 'Ajustar à largura' : 'Ampliar documento'}
                        onClick={() => setZoom(!zoom)}
                    >
                        <ZoomIcon />
                    </Button>
                    <Button
                        disabled={!size || failed}
                        onClick={() => frame.current?.contentWindow?.print()}
                    >
                        <Printer />
                        Imprimir / Salvar PDF
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
