import type { ReactElement, ReactNode } from 'react';

import {
    FOLLOWW_DM_URL,
    FOLLOWW_GITHUB_URL,
    FOLLOWW_INSTAGRAM_URL
} from '@followw/core/lib/contact.ts';
import { ArrowUpRight, ChevronRight, MessageCircle, ShieldCheck } from 'lucide-react';

import { Button, buttonVariants } from '#/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from '#/components/ui/dialog';

function ExternalLinkDialog({
    trigger,
    title,
    children,
    href,
    action
}: {
    trigger: ReactElement;
    title: string;
    children: ReactNode;
    href: string;
    action: string;
}) {
    return (
        <Dialog>
            <DialogTrigger render={trigger} />
            <DialogContent className="max-h-dvh overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="pr-8 leading-snug">{title}</DialogTitle>
                    <DialogDescription
                        render={<div />}
                        className="flex flex-col gap-3 leading-relaxed"
                    >
                        {children}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
                    <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants()}
                    >
                        {action}
                        <ArrowUpRight aria-hidden="true" />
                        <span className="sr-only"> (abre em nova aba)</span>
                    </a>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function FollowwFooter() {
    return (
        <footer
            aria-label="Acompanhe o Followw"
            className="flex justify-center gap-1 border-t pt-1 text-muted-foreground lg:col-span-full"
        >
            <ExternalLinkDialog
                title="Acompanhe o Followw no Instagram"
                href={FOLLOWW_INSTAGRAM_URL}
                action="Abrir Instagram"
                trigger={
                    <Button variant="ghost" className="h-11 text-xs">
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="size-4"
                        >
                            <rect x="2" y="2" width="20" height="20" rx="6" />
                            <circle cx="12" cy="12" r="4.5" />
                            <circle cx="18" cy="6" r="1.25" stroke="none" fill="currentColor" />
                        </svg>
                        Instagram
                    </Button>
                }
            >
                Siga o @followwunb para receber novidades e dicas de uso do Followw.
            </ExternalLinkDialog>
            <ExternalLinkDialog
                title="O Followw é de código aberto"
                href={FOLLOWW_GITHUB_URL}
                action="Abrir GitHub"
                trigger={
                    <Button variant="ghost" className="h-11 text-xs">
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 16 16"
                            fill="currentColor"
                            className="size-4"
                        >
                            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.4 7.4 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                        </svg>
                        GitHub
                    </Button>
                }
            >
                O GitHub é a plataforma onde desenvolvemos o Followw. Lá você pode ver o código,
                acompanhar melhorias e contribuir com o projeto.
            </ExternalLinkDialog>
        </footer>
    );
}

export function ReportProblem() {
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Ajuda e suporte</h2>
            <div className="overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/8">
                <ExternalLinkDialog
                    title="Encontrou um problema ou tem uma sugestão?"
                    href={FOLLOWW_DM_URL}
                    action="Enviar mensagem"
                    trigger={
                        <Button
                            variant="ghost"
                            className="h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4"
                        >
                            <MessageCircle
                                className="size-5 shrink-0 text-primary"
                                aria-hidden="true"
                            />
                            <span className="flex-1 text-left">Problemas e sugestões</span>
                            <ChevronRight
                                className="size-4 text-muted-foreground"
                                aria-hidden="true"
                            />
                        </Button>
                    }
                >
                    <p>
                        Mande sua ideia pelo Instagram. Se algo não funcionou, conte o que aconteceu
                        e em qual tela. Uma captura de tela pode ajudar.
                    </p>
                    <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-foreground">
                        <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                        Não envie senhas ou dados sensíveis.
                    </p>
                    <p>
                        Se a conversa não abrir, procure{' '}
                        <a
                            className="underline underline-offset-4"
                            href={FOLLOWW_INSTAGRAM_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            @followwunb
                            <span className="sr-only"> (abre em nova aba)</span>
                        </a>{' '}
                        no Instagram.
                    </p>
                </ExternalLinkDialog>
            </div>
        </section>
    );
}
