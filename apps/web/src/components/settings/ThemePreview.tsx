import type { Theme } from '@followw/core/lib/theme.ts';

/** Tela em miniatura; o `data-theme` aplica as cores do tema só dentro dela. */
function Screen({ theme }: { theme: 'light' | 'dark' }) {
    return (
        <span data-theme={theme} className="flex size-full flex-col gap-2 bg-background p-2">
            <span className="flex items-center justify-between">
                <span className="h-1.5 w-1/3 rounded-full bg-foreground" />
                <span className="size-2 rounded-full bg-primary" />
            </span>
            <span className="flex flex-1 flex-col justify-center gap-1.5 rounded-md bg-card px-2 ring-1 ring-foreground/10">
                <span className="h-1 w-1/2 rounded-full bg-primary" />
                <span className="h-1 w-3/4 rounded-full bg-muted-foreground/50" />
            </span>
            <span className="h-2 rounded-full bg-foreground/10" />
        </span>
    );
}

export function ThemePreview({ theme }: { theme: Theme }) {
    return (
        <span
            aria-hidden="true"
            className="relative block aspect-4/3 w-full overflow-hidden rounded-lg"
        >
            <Screen theme={theme === 'dark' ? 'dark' : 'light'} />
            {theme === 'system' && (
                <span className="absolute inset-y-0 right-0 w-1/2 overflow-hidden">
                    <span className="absolute inset-y-0 right-0 w-2/1">
                        <Screen theme="dark" />
                    </span>
                </span>
            )}
        </span>
    );
}
