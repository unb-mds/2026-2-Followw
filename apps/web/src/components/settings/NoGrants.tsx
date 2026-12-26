import { Unplug } from 'lucide-react';

export function NoGrants() {
    return (
        <div className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-muted-foreground">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Unplug className="size-4" aria-hidden="true" />
            </span>
            <p className="flex-1">Nenhum app conectado</p>
        </div>
    );
}
