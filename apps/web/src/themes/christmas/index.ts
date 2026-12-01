import type { ThemeDefinition } from '#/themes/types';

import { HeroDecor } from '#/themes/christmas/HeroDecor';
import { Preview } from '#/themes/christmas/Preview';
import {
    AppOverlay,
    ErrorIllustration,
    HomeTop,
    LoginHeading,
    LoginHero,
    LogoAccessory,
    MealHighlightDecor,
    ProfileDecor,
    SearchEmpty
} from '#/themes/christmas/slots';

export const christmasTheme: ThemeDefinition = {
    id: 'christmas',
    label: 'Natal',
    Preview,
    slots: {
        'app-overlay': AppOverlay,
        'logo-accessory': LogoAccessory,
        'home-top': HomeTop,
        'hero-decor': HeroDecor,
        'login-hero': LoginHero,
        'login-heading': LoginHeading,
        'error-illustration': ErrorIllustration,
        'search-empty': SearchEmpty,
        'meal-highlight-decor': MealHighlightDecor,
        'profile-decor': ProfileDecor
    }
};
