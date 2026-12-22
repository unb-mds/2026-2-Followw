import type { LinkOption } from '@followw/core/lib/academic-links.ts';

import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';

export function LinkOptions({
    links,
    pending,
    onChoose
}: {
    links: LinkOption[];
    pending: boolean;
    onChoose: (id: string) => void;
}) {
    return (
        <ul className="flex flex-col gap-2">
            {links.map((link) => (
                <li key={link.id}>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-auto w-full flex-col items-start gap-0.5 py-3 text-left whitespace-normal"
                        disabled={pending || !link.supported}
                        onClick={() => onChoose(link.id)}
                    >
                        <span className="font-bold">{link.description || link.kind}</span>
                        <span className="text-xs text-muted-foreground">
                            {[link.kind, link.registration, link.active ? null : 'inativo']
                                .filter(Boolean)
                                .join(' · ')}
                            {!link.supported && ' · ainda não suportado'}
                        </span>
                    </Button>
                </li>
            ))}
        </ul>
    );
}

export function LinkChooser({
    links,
    pending,
    onChoose,
    onClose
}: {
    links: LinkOption[] | null;
    pending: boolean;
    onChoose: (id: string) => void;
    onClose: () => void;
}) {
    return (
        <Dialog open={links !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Escolha o seu vínculo</DialogTitle>
                    <DialogDescription>
                        Sua conta tem mais de um vínculo na UnB. Para usar outro depois, saia e
                        entre de novo.
                    </DialogDescription>
                </DialogHeader>
                <LinkOptions links={links ?? []} pending={pending} onChoose={onChoose} />
            </DialogContent>
        </Dialog>
    );
}
