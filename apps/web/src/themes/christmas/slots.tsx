import type { ThemeSlots } from '#/themes/types';

import { Garland } from '#/themes/christmas/Garland';
import { GreetingHero } from '#/themes/christmas/GreetingHero';
import { daySummary, firstName } from '#/themes/christmas/hero-summary';
import { Ornament, Snowman } from '#/themes/christmas/illustrations';
import { Snowfall } from '#/themes/christmas/Snowfall';

export const AppOverlay: React.FC = () => (
    <>
        <Garland />
        <Snowfall />
    </>
);

export const HomeTop: React.FC<ThemeSlots['home-top']> = ({ user, classes, isToday, label }) =>
    user && (
        <GreetingHero name={firstName(user.name)} summary={daySummary(classes, isToday, label)} />
    );

export const LoginHero: React.FC = () => (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0">
        <span className="login-ornament left-8">
            <Ornament className="h-20" />
        </span>
        <span className="login-ornament right-12">
            <Ornament className="h-14" />
        </span>
    </div>
);

export const ErrorIllustration: React.FC = () => <Snowman className="my-2 h-24" />;

export const SearchEmpty: React.FC = () => <Snowman className="h-28" />;

export const MealHighlightDecor: React.FC = () => (
    <Ornament className="absolute top-0 right-5 h-16" />
);
