import { Snowflake } from 'lucide-react';

import { CandyCane, GiftBox, Ornament } from '#/components/christmas/illustrations';
import { cn } from '#/lib/shadcn';

interface HomeHeroProps {
    eyebrow: string;
    title: string;
    description: string;
    children?: React.ReactNode;
    className?: string;
}

/** Banner de destaque em lavanda, com enfeites de natal que somem no tema escuro. */
export const HomeHero: React.FC<HomeHeroProps> = ({
    eyebrow,
    title,
    description,
    children,
    className
}) => (
    <section
        className={cn(
            'relative isolate overflow-hidden rounded-3xl bg-hero p-5 pb-12 text-hero-foreground shadow-card lg:p-8 lg:pb-14 dark:pb-5 dark:lg:pb-8',
            className
        )}
    >
        <div className="flex max-w-3/5 flex-col items-start gap-2 dark:max-w-none">
            <p className="text-xs font-extrabold tracking-wider uppercase opacity-70">{eyebrow}</p>
            <h2 className="text-2xl leading-tight font-extrabold tracking-tight lg:text-4xl">
                {title}
            </h2>
            <p className="text-sm font-semibold opacity-80 lg:text-base">{description}</p>
            {children && <div className="mt-2">{children}</div>}
        </div>
        <div aria-hidden="true" className="dark:hidden">
            <Snowflake className="absolute top-4 left-1/2 -z-10 size-4 text-card/70" />
            <Snowflake className="absolute top-20 right-1/3 -z-10 size-3 text-card/60" />
            <Snowflake className="absolute right-4 bottom-20 -z-10 size-3.5 text-card/70" />
            <Ornament className="absolute top-0 right-6 -z-10 h-20" />
            <CandyCane className="absolute top-8 right-20 -z-10 h-24 rotate-12 lg:right-32" />
            <div className="absolute -bottom-10 -left-12 -z-10 h-24 w-3/4 rounded-full bg-card" />
            <div className="absolute -right-12 -bottom-12 -z-10 h-24 w-2/3 rounded-full bg-card" />
            <GiftBox className="absolute right-3 bottom-3 size-24 -rotate-6 drop-shadow-md" />
        </div>
    </section>
);
