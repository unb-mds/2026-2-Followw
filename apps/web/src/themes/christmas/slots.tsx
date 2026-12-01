import type { ThemeSlots } from '#/themes/types';

import { Garland } from '#/themes/christmas/Garland';
import { GreetingHero } from '#/themes/christmas/GreetingHero';
import { daySummary, firstName } from '#/themes/christmas/hero-summary';
import { ChristmasTree, GiftBox, Ornament, Snowman } from '#/themes/christmas/illustrations';
import { SantaHat } from '#/themes/christmas/SantaHat';
import { Snowfall } from '#/themes/christmas/Snowfall';

export const AppOverlay: React.FC = () => (
    <>
        <Garland />
        <Snowfall />
    </>
);

export const LogoAccessory: React.FC = () => (
    <SantaHat className="absolute -top-1 -right-2 w-1/2 rotate-12" />
);

export const HomeTop: React.FC<ThemeSlots['home-top']> = ({ user, classes, isToday, label }) =>
    user && (
        <GreetingHero name={firstName(user.name)} summary={daySummary(classes, isToday, label)} />
    );

export const LoginHero: React.FC = () => (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <Ornament className="absolute top-0 left-8 h-20" />
        <Ornament className="absolute top-0 right-12 h-14" />
        <ChristmasTree className="absolute bottom-14 left-3 h-36" />
        <GiftBox className="absolute right-4 bottom-12 size-24 rotate-6" />
        <GiftBox className="absolute right-24 bottom-12 size-14 -rotate-6" />
    </div>
);

export const LoginHeading: React.FC = () => (
    <div className="flex flex-col items-center">
        <h2 className="text-2xl font-extrabold tracking-tight">Entre com o SIGAA</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Use sua matrícula e senha da UnB.
        </p>
    </div>
);

export const ErrorIllustration: React.FC = () => <Snowman className="my-2 h-24" />;

export const SearchEmpty: React.FC = () => <Snowman className="h-28" />;

export const MealHighlightDecor: React.FC = () => (
    <Ornament className="absolute top-0 right-5 h-16" />
);

export const ProfileDecor: React.FC = () => (
    <Ornament className="absolute top-0 right-6 -z-10 h-16" />
);
