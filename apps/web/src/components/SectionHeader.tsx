import { Link, type LinkProps } from '@tanstack/react-router';

import { buttonVariants } from '#/components/ui/button';
import { cn } from '#/lib/shadcn';

interface SectionHeaderProps {
    title: string;
    actionLabel?: string;
    actionTo?: LinkProps['to'];
    className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
    title,
    actionLabel,
    actionTo,
    className
}) => {
    return (
        <div className={cn('ui-section-header mb-3 flex items-center justify-between', className)}>
            <div className="flex items-center gap-2.5">
                <h2 className="ui-section-title text-xl font-bold tracking-tight text-foreground lg:font-medium">
                    {title}
                </h2>
            </div>
            {actionLabel && actionTo && (
                <Link
                    to={actionTo}
                    className={buttonVariants({
                        variant: 'link',
                        size: 'sm',
                        className: 'ui-section-action'
                    })}
                >
                    {actionLabel}
                </Link>
            )}
        </div>
    );
};
