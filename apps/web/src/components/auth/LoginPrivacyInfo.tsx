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
            <div className="mt-8 max-w-80 text-center text-xs leading-5 text-muted-foreground">
                <p>
                    Sua senha <strong>não é salva no servidor</strong>.{' '}
                    <DialogTrigger
                        render={
                            <Button variant="link" className="h-auto p-0 text-xs font-semibold" />
                        }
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

                <DialogHeader className="mt-5">
                    <DialogTitle className="text-xl font-bold tracking-tight">
                        Por que pedimos a senha do SIGAA?
                    </DialogTitle>
                </DialogHeader>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    O SIGAA e o CAS da UnB não oferecem login oficial (como &ldquo;Entrar com
                    UnB&rdquo; / OAuth) nem uma API pública para aplicativos de estudantes. Por
                    isso, autenticar com sua matrícula e senha é a única forma técnica de consultar
                    suas turmas, notas e horários.
                </p>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    Sua senha <strong>nunca é gravada</strong> no banco de dados, em logs ou em
                    arquivos do servidor. Ela fica apenas no seu navegador em um cookie{' '}
                    <code>HttpOnly</code> cifrado com AES-256-GCM para renovar sua sessão do SIGAA
                    automaticamente, decifrado só em memória quando a API precisa buscar seus dados.
                </p>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    O Followw é um projeto de código aberto auditável no{' '}
                    <a
                        className="text-primary underline underline-offset-4"
                        href="https://github.com/unb-mds/2026-2-Followw"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        GitHub
                    </a>
                    , e você pode exportar ou excluir seus dados a qualquer momento.
                </p>
                <DialogClose
                    render={<Button className="mt-6 h-11 w-full rounded-full font-bold" />}
                >
                    Entendi
                </DialogClose>
            </DialogContent>
        </Dialog>
    );
}
