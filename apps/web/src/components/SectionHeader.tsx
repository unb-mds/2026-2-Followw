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
        <div className={cn('mb-3 flex items-end justify-between', className)}>
            <div className="flex flex-col gap-1.5">
                <h2 className="text-2xl leading-none font-extrabold tracking-tight text-foreground">
                    {title}
                </h2>
                <span
                    aria-hidden="true"
                    className="candy-bar h-1.5 w-10 rounded-full dark:hidden"
                />
            </div>
            {actionLabel && actionTo && (
                <Link
                    to={actionTo}
                    className={buttonVariants({
                        variant: 'secondary',
                        size: 'sm',
                        className: 'font-bold'
                    })}
                >
                    {actionLabel}
                </Link>
            )}
        </div>
    );
};
