import { BackHeader, type BackHeaderProps } from '#/components/HeaderBar';
import { cn } from '#/lib/shadcn';

interface StandalonePageProps extends BackHeaderProps {
    children: React.ReactNode;
    // largura máxima da página
    width?: string;
    // espaçamento do conteúdo
    className?: string;
}

// páginas fora do AppLayout: header fora do main, como nas telas de detalhe
export function StandalonePage({
    children,
    className,
    width = 'max-w-2xl',
    ...header
}: StandalonePageProps) {
    return (
        <div className="min-h-dvh bg-background text-foreground">
            <div className={cn('mx-auto w-full px-4 pb-10 lg:px-8', width)}>
                <BackHeader {...header} />
                <main className={cn('flex flex-col gap-8 pt-2', className)}>{children}</main>
            </div>
        </div>
    );
}
