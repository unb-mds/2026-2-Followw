import { Unplug } from 'lucide-react';

export function NoGrants() {
    return (
        <div className="flex items-start gap-3 p-4">
            <Unplug className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium">Nenhum app conectado</h3>
                <p className="text-sm text-muted-foreground">
                    Aqui você verá os apps que autorizou a acessar seus dados pelo Followw e poderá
                    revogar o acesso a qualquer momento.
                </p>
            </div>
        </div>
    );
}
