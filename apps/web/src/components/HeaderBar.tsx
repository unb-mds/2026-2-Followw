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
    // barra fina colada na base do header, de 0 a 100
    progress?: number | null;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
    children,
    actions,
    showLogo = true,
    progress = null
}) => {
    return (
        <header className="sticky top-0 z-30 -mx-4 flex h-16 items-center justify-between gap-4 bg-background px-4 lg:-mx-8 lg:px-8">
            <div className="flex items-center gap-2">
                {/* no desktop, o logo fica na sidebar */}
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
    <h1 className="text-xl leading-none font-bold tracking-tight text-foreground">{children}</h1>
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
    progress?: number | null;
}

export function BackHeader({
    to,
    params,
    title,
    actions,
    ariaLabel = 'Voltar',
    progress
}: BackHeaderProps) {
    const goBack = useGoBack();

    return (
        <HeaderBar showLogo={false} progress={progress} actions={actions}>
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
