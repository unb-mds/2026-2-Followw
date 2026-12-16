import type { PersonaKey } from '@followw/core/lib/wrapped.ts';

import { useId } from 'react';

import { type ArtFill, PERSONA_ART } from '#/components/wrapped/persona-art';

// nome da cor da paleta do Wrapped, sem o prefixo `--color-wrapped-`
type Token = string;

export interface PersonaStyle {
    /** Fundo do story; `dark` pede texto branco. */
    background: string;
    dark?: boolean;
    card: string;
    /** As duas cartas atrás, à esquerda e à direita. */
    stack: [string, string];
    /** A cor do cartão como token, para desenhar fora do DOM. */
    cardToken: Token;
    gradient: [Token, Token];
    spark: Token;
}

// classes inteiras para o Tailwind encontrar
export const PERSONA_STYLES: Record<PersonaKey, PersonaStyle> = {
    quase_la: {
        background: 'bg-wrapped-cyan',
        card: 'bg-wrapped-yellow',
        cardToken: 'yellow',
        stack: ['bg-wrapped-purple', 'bg-wrapped-pink'],
        gradient: ['blue', 'purple'],
        spark: 'red'
    },
    majestade_ss: {
        background: 'bg-wrapped-orange',
        card: 'bg-wrapped-pink',
        cardToken: 'pink',
        stack: ['bg-wrapped-purple', 'bg-wrapped-yellow'],
        gradient: ['ipe', 'earth'],
        spark: 'purple'
    },
    foguete: {
        background: 'bg-wrapped-violet',
        card: 'bg-wrapped-lime',
        cardToken: 'lime',
        stack: ['bg-wrapped-blue', 'bg-wrapped-orange'],
        gradient: ['red', 'purple'],
        spark: 'blue'
    },
    inabalavel: {
        background: 'bg-wrapped-mint',
        card: 'bg-wrapped-paper',
        cardToken: 'paper',
        stack: ['bg-wrapped-teal', 'bg-wrapped-yellow'],
        gradient: ['teal', 'blue'],
        spark: 'red'
    },
    sabado: {
        background: 'bg-wrapped-yellow',
        card: 'bg-wrapped-orange',
        cardToken: 'orange',
        stack: ['bg-wrapped-purple', 'bg-wrapped-cyan'],
        gradient: ['purple', 'red'],
        spark: 'blue'
    },
    matinal: {
        background: 'bg-wrapped-ipe',
        card: 'bg-wrapped-cyan',
        cardToken: 'cyan',
        stack: ['bg-wrapped-orange', 'bg-wrapped-pink'],
        gradient: ['orange', 'red'],
        spark: 'purple'
    },
    noturna: {
        background: 'bg-wrapped-purple',
        dark: true,
        card: 'bg-wrapped-violet',
        cardToken: 'violet',
        stack: ['bg-wrapped-blue', 'bg-wrapped-yellow'],
        gradient: ['yellow', 'orange'],
        spark: 'paper'
    },
    estrategista: {
        background: 'bg-wrapped-lime',
        card: 'bg-wrapped-violet',
        cardToken: 'violet',
        stack: ['bg-wrapped-red', 'bg-wrapped-ink'],
        gradient: ['tape', 'teal'],
        spark: 'yellow'
    },
    maratona: {
        background: 'bg-wrapped-pink',
        card: 'bg-wrapped-yellow',
        cardToken: 'yellow',
        stack: ['bg-wrapped-blue', 'bg-wrapped-tape'],
        gradient: ['blue', 'purple'],
        spark: 'red'
    },
    social: {
        background: 'bg-wrapped-tape',
        card: 'bg-wrapped-pink',
        cardToken: 'pink',
        stack: ['bg-wrapped-yellow', 'bg-wrapped-purple'],
        gradient: ['red', 'earth'],
        spark: 'blue'
    },
    constante: {
        background: 'bg-wrapped-stone',
        card: 'bg-wrapped-mint',
        cardToken: 'mint',
        stack: ['bg-wrapped-orange', 'bg-wrapped-blue'],
        gradient: ['purple', 'blue'],
        spark: 'red'
    }
};

/** Todas as personalidades, da mais rara à mais comum. */
export const PERSONAS: PersonaKey[] = [
    'quase_la',
    'majestade_ss',
    'foguete',
    'inabalavel',
    'sabado',
    'matinal',
    'noturna',
    'estrategista',
    'maratona',
    'social',
    'constante'
];

const sparkle = ([x, y, size]: [number, number, number]) =>
    `M${x} ${y - size} Q${x} ${y} ${x + size} ${y} Q${x} ${y} ${x} ${y + size} Q${x} ${y} ${x - size} ${y} Q${x} ${y} ${x} ${y - size} Z`;

/** O desenho como texto SVG, com as cores já resolvidas; serve ao canvas. */
export function personaSvg(persona: PersonaKey, color: (token: string) => string): string {
    const style = PERSONA_STYLES[persona];
    const token = (name: string) => color(`--color-wrapped-${name}`);
    const colors: Record<ArtFill, string> = {
        art: 'url(#arte)',
        ink: token('ink'),
        spark: token(style.spark),
        card: token(style.cardToken)
    };
    const { shapes, sparkles } = PERSONA_ART[persona];
    const paths = [
        ...shapes.map(([fill, d]) => `<path d="${d}" fill="${colors[fill]}"/>`),
        ...sparkles.map((item) => `<path d="${sparkle(item)}" fill="${colors.spark}"/>`)
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="arte" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${token(style.gradient[0])}"/><stop offset="1" stop-color="${token(style.gradient[1])}"/></linearGradient></defs>${paths.join('')}</svg>`;
}

const variable = (name: string) => `var(--color-wrapped-${name})`;

/** Desenho da personalidade; também é a base da badge de perfil. */
export function PersonaIcon({ persona, className }: { persona: PersonaKey; className?: string }) {
    const id = useId();
    const style = PERSONA_STYLES[persona];
    const { shapes, sparkles } = PERSONA_ART[persona];
    const fills: Record<ArtFill, string> = {
        art: `url(#${id})`,
        ink: variable('ink'),
        spark: variable(style.spark),
        card: variable(style.cardToken)
    };
    return (
        <svg aria-hidden viewBox="0 0 120 120" className={className}>
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor={variable(style.gradient[0])} />
                    <stop offset="1" stopColor={variable(style.gradient[1])} />
                </linearGradient>
            </defs>
            {shapes.map(([kind, d]) => (
                <path key={d} d={d} fill={fills[kind]} />
            ))}
            {sparkles.map((item) => (
                <path key={item.join()} d={sparkle(item)} fill={fills.spark} />
            ))}
        </svg>
    );
}
