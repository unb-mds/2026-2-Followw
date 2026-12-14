import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeft, ChevronDown } from 'lucide-react';

import { FollowwLogo } from '#/components/FollowwLogo';
import { Button, buttonVariants } from '#/components/ui/button';
import { Progress } from '#/components/ui/progress';
import { useGoBack } from '#/components/useGoBack';
import { cn } from '#/lib/shadcn';

interface HeaderBarProps {
    children?: React.ReactNode;
    // ações alinhadas à direita
    actions?: React.ReactNode;
    showLogo?: boolean;
    // a topbar do desktop já identifica a página
    hideOnDesktop?: boolean;
    // fixa sob a topbar ao rolar no desktop
    sticky?: boolean;
    // barra fina colada na base do header, de 0 a 100
    progress?: number | null;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
    children,
    actions,
    showLogo = true,
    hideOnDesktop = false,
    sticky = false,
    progress = null
}) => {
    return (
        <header
            className={cn(
                'flex h-16 items-center justify-between max-lg:sticky max-lg:top-0 max-lg:z-30 max-lg:-mx-4 max-lg:bg-background max-lg:px-4 lg:mb-4 lg:gap-8',
                hideOnDesktop && 'lg:hidden',
                progress !== null && 'lg:relative',
                sticky && 'lg:sticky lg:top-28 lg:z-30 lg:bg-background'
            )}
        >
            <div className="flex items-center gap-2">
                {showLogo && <FollowwLogo className="size-10 shrink-0 lg:hidden" />}
                {children}
            </div>
            {actions && <div className="flex items-center gap-2">{actions}</div>}
            {progress !== null && (
                <Progress
                    value={progress}
                    aria-label="Progresso da avaliação"
                    className="absolute inset-x-0 bottom-0 gap-0 **:data-[slot=progress-track]:h-1 **:data-[slot=progress-track]:rounded-none"
                />
            )}
        </header>
    );
};

export const HeaderTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <h1 className="text-xl leading-none font-bold tracking-tight text-foreground lg:text-2xl lg:font-medium">
        {children}
    </h1>
);

interface HeaderToggleProps {
    children: React.ReactNode;
    open: boolean;
    onToggle: () => void;
    title: string;
}

export const HeaderToggle: React.FC<HeaderToggleProps> = ({ children, open, onToggle, title }) => (
    <Button
        variant="ghost"
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="group h-auto justify-start gap-1 px-0 text-left"
        title={title}
    >
        <HeaderTitle>{children}</HeaderTitle>
        <ChevronDown
            className={cn(
                'size-4 text-muted-foreground transition-transform duration-200 group-hover:text-primary',
                open && 'rotate-180 text-primary'
            )}
        />
    </Button>
);

export interface BackHeaderProps {
    to: LinkProps['to'];
    params?: LinkProps['params'];
    title: string;
    actions?: React.ReactNode;
    ariaLabel?: string;
    sticky?: boolean;
    progress?: number | null;
}

export function BackHeader({
    to,
    params,
    title,
    actions,
    ariaLabel = 'Voltar',
    sticky,
    progress
}: BackHeaderProps) {
    const goBack = useGoBack();

    return (
        <HeaderBar showLogo={false} sticky={sticky} progress={progress} actions={actions}>
            <Link
                to={to}
                params={params}
                aria-label={ariaLabel}
                onClick={goBack}
                className={buttonVariants({ variant: 'ghost', className: 'size-10' })}
            >
                <ArrowLeft className="size-5" />
            </Link>
            <HeaderTitle>{title}</HeaderTitle>
        </HeaderBar>
    );
}
