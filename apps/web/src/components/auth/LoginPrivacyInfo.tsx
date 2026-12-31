import { FOLLOWW_GITHUB_URL } from '@followw/core/lib/contact.ts';
import { ShieldCheck, X } from 'lucide-react';

import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from '#/components/ui/dialog';

export function LoginPrivacyInfo() {
    return (
        <Dialog>
            <div className="mt-8 max-w-96 text-center text-sm leading-5 text-muted-foreground">
                <p>
                    Suas credenciais <strong>não são armazenadas</strong> no Followw.{' '}
                    <DialogTrigger
                        render={<Button variant="link" className="h-auto p-0 font-semibold" />}
                    >
                        Por que pedimos a senha do SIGAA?
                    </DialogTrigger>
                </p>
            </div>

            <DialogContent
                className="max-h-dvh max-w-110 gap-0 overflow-y-auto p-6 pb-8"
                showCloseButton={false}
            >
                <div className="flex items-start justify-between gap-4">
                    <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <ShieldCheck className="size-6" aria-hidden="true" />
                    </div>
                    <DialogClose
                        render={<Button variant="ghost" size="icon-lg" className="rounded-full" />}
                        aria-label="Fechar informações de privacidade"
                    >
                        <X className="size-5" aria-hidden="true" />
                    </DialogClose>
                </div>

                <DialogHeader className="my-4">
                    <DialogTitle className="text-xl font-bold tracking-tight">
                        Por que pedimos a senha do SIGAA?
                    </DialogTitle>
                </DialogHeader>
                <div className="flex flex-col gap-4 text-sm">
                    <p className="leading-6 text-muted-foreground">
                        O SIGAA da UnB não oferece um login oficial (como &ldquo;Entrar com
                        UnB&rdquo; / OAuth) nem uma API pública para aplicativos de estudantes. Por
                        isso, autenticar com sua matrícula e senha é a única forma de consultar suas
                        turmas, horários, etc.
                    </p>
                    <p className="leading-6 text-muted-foreground">
                        Sua senha <strong>nunca é gravada</strong> no banco de dados ou em qualquer
                        lugar do servidor. Ela fica apenas no seu navegador para não precisar
                        digitá-la toda vez. Ao acessar o Followw, ela é usada apenas para falar com
                        o SIGAA e descartada logo após.
                    </p>
                    <p className="leading-6 text-muted-foreground">
                        O Followw é um projeto independente e de código aberto, auditável no{' '}
                        <a
                            className="text-primary underline underline-offset-4"
                            href={FOLLOWW_GITHUB_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            GitHub
                        </a>
                        , e você pode exportar ou excluir seus dados a qualquer momento.
                    </p>
                </div>
                <DialogClose
                    render={<Button className="mt-6 h-11 w-full rounded-full font-bold" />}
                >
                    Entendi
                </DialogClose>
            </DialogContent>
        </Dialog>
    );
}
