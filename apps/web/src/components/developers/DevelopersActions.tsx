import { BookOpen, Plus } from 'lucide-react';

import { Button, buttonVariants } from '#/components/ui/button';

export function DevelopersActions({
    disabled,
    onCreate
}: {
    disabled: boolean;
    onCreate: () => void;
}) {
    return (
        <>
            <a
                href="https://docs.followw.app"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Documentação da API"
                title="Documentação da API"
                className={buttonVariants({ variant: 'ghost', size: 'icon' })}
            >
                <BookOpen aria-hidden="true" />
            </a>
            <Button onClick={onCreate} disabled={disabled} className="gap-2">
                <Plus className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Nova aplicação</span>
            </Button>
        </>
    );
}
