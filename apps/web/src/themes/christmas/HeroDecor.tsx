import { Snowflake } from 'lucide-react';

import { Snowman } from '#/themes/christmas/illustrations';

/** Enfeites atrás do cartão de destaque; o cartão precisa ser `relative isolate`. */
export const HeroDecor: React.FC = () => (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-x-0 top-0 h-25 overflow-hidden">
            <Snowflake className="absolute top-4 left-1/3 size-3 text-card/65" />
            <Snowflake className="absolute top-9 left-2/5 size-2.5 text-card/55" />
            <Snowflake className="absolute top-2 left-1/2 size-2.5 text-card/60" />
            <Snowflake className="absolute top-7 left-3/5 size-4 text-card/80 lg:left-2/3" />
            <Snowflake className="absolute top-5 right-6 size-3 text-card/75" />
            <Snowflake className="absolute top-13 right-2 size-3.5 text-card/70" />
            <Snowflake className="absolute top-21 right-4 size-2.5 text-card/55" />
            <Snowflake className="absolute top-12 right-35 hidden size-3 text-card/60 sm:block lg:right-55" />
            <Snowflake className="absolute top-18 left-3/5 size-3.5 text-card/70 lg:right-46 lg:left-auto" />
        </div>
        <div className="hero-snowbank absolute -bottom-10 -left-12 h-24 w-3/4 rounded-full bg-card" />
        <div className="hero-snowbank absolute -right-12 -bottom-12 h-24 w-2/3 rounded-full bg-card" />
        <Snowman
            wave
            className="absolute right-3 bottom-4 h-40 max-w-2/5 overflow-visible lg:right-8 lg:h-44"
        />
    </div>
);
