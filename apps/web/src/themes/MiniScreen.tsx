import { cn } from '#/lib/shadcn';

const PLAIN = 'bg-card ring-1 ring-border';
const PLAIN_TILES: [string, string] = [PLAIN, PLAIN];

interface MiniScreenProps {
    // `data-theme` aninhado: as cores vêm dos tokens desse tema, não do da página
    theme: string;
    hero?: string;
    tiles?: [string, string];
    nav?: string;
    navDot?: string;
    className?: string;
}

/** Miniatura do app para a tela de aparência; temas ajustam as cores com classes de token. */
export function MiniScreen({
    theme,
    hero = PLAIN,
    tiles = PLAIN_TILES,
    nav = PLAIN,
    navDot = 'bg-primary',
    className
}: MiniScreenProps) {
    return (
        <div
            data-theme={theme}
            className={cn(
                'flex size-full flex-col overflow-hidden bg-background text-foreground',
                className
            )}
        >
            <div className="flex items-center gap-1 bg-card px-1.5 py-1">
                {[0, 1, 2].map((dot) => (
                    <span key={dot} className="size-1 rounded-full bg-muted-foreground/50" />
                ))}
                <span className="ml-1 h-1 flex-1 rounded-full bg-muted" />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1 p-1.5">
                <span className="h-1 w-2/5 rounded-full bg-foreground/80" />
                <span className={cn('h-4 rounded-md', hero)} />
                <div className="flex gap-1">
                    <span className={cn('h-3 flex-1 rounded-md', tiles[0])} />
                    <span className={cn('h-3 flex-1 rounded-md', tiles[1])} />
                </div>
            </div>
            <div
                className={cn(
                    'mx-auto mb-1 flex h-2.5 w-1/2 shrink-0 items-center gap-1 rounded-full px-1',
                    nav
                )}
            >
                <span className={cn('size-1.5 rounded-full', navDot)} />
                <span className="size-1 rounded-full bg-muted-foreground/40" />
                <span className="size-1 rounded-full bg-muted-foreground/40" />
            </div>
        </div>
    );
}
