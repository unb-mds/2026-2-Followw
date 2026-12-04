import type { ThemeDefinition } from '#/themes/types';

import { HeroDecor } from '#/themes/christmas/HeroDecor';
import { LoginTitleBell } from '#/themes/christmas/illustrations';
import { LogoSnow } from '#/themes/christmas/LogoSnow';
import { Preview } from '#/themes/christmas/Preview';
import {
    AppOverlay,
    ErrorIllustration,
    HomeTop,
    LoginHero,
    MealHighlightDecor,
    SearchEmpty
} from '#/themes/christmas/slots';

export const christmasTheme: ThemeDefinition = {
    id: 'christmas',
    label: 'Natal',
    Preview,
    slots: {
        'app-overlay': AppOverlay,
        'logo-accessory': LogoSnow,
        'home-top': HomeTop,
        'hero-decor': HeroDecor,
        'login-hero': LoginHero,
        'login-title-letter': LoginTitleBell,
        'error-illustration': ErrorIllustration,
        'search-empty': SearchEmpty,
        'meal-highlight-decor': MealHighlightDecor
    }
};
