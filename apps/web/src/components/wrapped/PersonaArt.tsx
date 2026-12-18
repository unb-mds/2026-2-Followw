import type { PersonaKey } from '@followw/core/lib/wrapped.ts';

import { PERSONA_ART } from '#/components/wrapped/persona-art';

export interface PersonaStyle {
    cardToken: string;
    ambientToken?: string;
    petals?: number;
}

export const PERSONA_STYLES: Record<PersonaKey, PersonaStyle> = {
    quase_la: {
        cardToken: 'diamond'
    },
    majestade_ss: {
        cardToken: 'gold',
        petals: 16
    },
    foguete: {
        cardToken: 'ruby',
        petals: 6
    },
    multitarefas: {
        cardToken: 'abyss',
        ambientToken: 'amethyst',
        petals: 12
    },
    inabalavel: {
        cardToken: 'emerald',
        petals: 12
    },
    sabado: {
        cardToken: 'silver',
        petals: 10
    },
    matinal: {
        cardToken: 'amber'
    },
    noturna: {
        cardToken: 'amethyst'
    },
    estrategista: {
        cardToken: 'garnet'
    },
    maratona: {
        cardToken: 'cobalt'
    },
    social: {
        cardToken: 'tourmaline'
    },
    constante: {
        cardToken: 'bronze'
    }
};

/** Todas as personalidades, da mais rara à mais comum. */
export const PERSONAS: PersonaKey[] = [
    'majestade_ss',
    'foguete',
    'multitarefas',
    'inabalavel',
    'sabado',
    'quase_la',
    'matinal',
    'noturna',
    'estrategista',
    'maratona',
    'social',
    'constante'
];

const sparkle = ([x, y, size]: [number, number, number]) =>
    `M${x} ${y - size} Q${x} ${y} ${x + size} ${y} Q${x} ${y} ${x} ${y + size} Q${x} ${y} ${x - size} ${y} Q${x} ${y} ${x} ${y - size} Z`;

// A máscara deixa os recortes vazados sobre qualquer acabamento da carta.
export function personaSvg(persona: PersonaKey, ink: 'black' | 'white' = 'black'): string {
    const { shapes, sparkles } = PERSONA_ART[persona];
    const stencil = shapes.map(
        ([kind, d]) => `<path d="${d}" fill="${kind === 'ink' ? 'white' : 'black'}"/>`
    );
    const stars = [
        ...shapes.filter(([kind]) => kind === 'star').map(([, d]) => d),
        ...sparkles.map(sparkle)
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
        <defs><mask id="symbol">${stencil.join('')}</mask></defs>
        <rect width="120" height="120" fill="${ink}" mask="url(#symbol)"/>
        <path fill="white" d="${stars.join(' ')}"/>
    </svg>`;
}

const iconSources = new Map<string, string>();

export function personaSrc(persona: PersonaKey, ink: 'black' | 'white' = 'black') {
    const key = `${persona}:${ink}`;
    let src = iconSources.get(key);
    if (!src) {
        src = `data:image/svg+xml,${encodeURIComponent(personaSvg(persona, ink))}`;
        iconSources.set(key, src);
    }
    return src;
}

export function PersonaIcon({
    persona,
    className,
    ink = 'black'
}: {
    persona: PersonaKey;
    className?: string;
    ink?: 'black' | 'white';
}) {
    return <img alt="" draggable={false} className={className} src={personaSrc(persona, ink)} />;
}
