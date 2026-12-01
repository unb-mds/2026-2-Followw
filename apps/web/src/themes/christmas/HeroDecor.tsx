import { Snowflake } from 'lucide-react';

import { CandyCane, GiftBox, Ornament } from '#/themes/christmas/illustrations';

/** Enfeites atrás do cartão de destaque; o cartão precisa ser `relative isolate`. */
export const HeroDecor: React.FC = () => (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <Snowflake className="absolute top-4 left-1/2 size-4 text-card/70" />
        <Snowflake className="absolute top-20 right-1/3 size-3 text-card/60" />
        <Snowflake className="absolute right-4 bottom-20 size-3.5 text-card/70" />
        <Ornament className="absolute top-0 right-6 h-20" />
        <CandyCane className="absolute top-8 right-20 h-24 rotate-12 lg:right-32" />
        <div className="absolute -bottom-10 -left-12 h-24 w-3/4 rounded-full bg-card" />
        <div className="absolute -right-12 -bottom-12 h-24 w-2/3 rounded-full bg-card" />
        <GiftBox className="absolute right-3 bottom-3 size-24 -rotate-6 drop-shadow-md" />
    </div>
);
