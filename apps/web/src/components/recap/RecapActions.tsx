import { Link } from '@tanstack/react-router';
import { Download, Loader2, LogOut, RotateCcw, Share2 } from 'lucide-react';
import { useState } from 'react';

import { saveFile } from '#/lib/download';
import { recapConfig } from '#/lib/recap-config';
import { createStoryPng, shareImage } from '#/lib/wrapped-image';

const ADDRESS = 'followw.app/recap';
const SECONDARY =
    'flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-3 py-2.5 text-sm font-bold whitespace-nowrap transition hover:bg-white/25 focus-visible:focus-ring disabled:opacity-70';

/** Fim do recap: compartilhar, baixar, ver de novo e sair. */
export function RecapActions({ filename, restart }: { filename: string; restart: () => void }) {
    const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
    const busy = state === 'busy';

    const run = async (button: HTMLElement, action: (blob: Blob) => Promise<void> | void) => {
        const card = button.closest('article')?.firstElementChild;
        if (!(card instanceof HTMLElement)) return;
        setState('busy');
        try {
            await action(await createStoryPng(card, false, ADDRESS));
            setState('idle');
        } catch {
            setState('failed');
        }
    };

    return (
        // fora da imagem gerada: só o resumo entra nela
        <div data-wrapped-control className="flex flex-col gap-2">
            {recapConfig.share && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={(event) =>
                        void run(event.currentTarget, (blob) =>
                            shareImage(blob, filename, 'Meu Followw Recap', ADDRESS)
                        )
                    }
                    className="flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-bold text-wrapped-ink transition hover:bg-white/90 focus-visible:focus-ring disabled:opacity-70"
                >
                    {busy ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <Share2 className="size-4" />
                    )}
                    {busy ? 'Gerando imagem…' : 'Compartilhar imagem'}
                </button>
            )}
            <div className="flex gap-2">
                {recapConfig.share && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={(event) =>
                            void run(event.currentTarget, (blob) => saveFile(blob, filename))
                        }
                        className={SECONDARY}
                    >
                        <Download className="size-4" />
                        Baixar
                    </button>
                )}
                <button type="button" onClick={restart} className={SECONDARY}>
                    <RotateCcw className="size-4" />
                    Ver de novo
                </button>
                <Link to="/" className={SECONDARY}>
                    <LogOut className="size-4" />
                    Sair
                </Link>
            </div>
            {state === 'failed' && (
                <p role="alert" className="text-center text-sm text-white/80">
                    Não foi possível gerar a imagem. Tente de novo.
                </p>
            )}
        </div>
    );
}
