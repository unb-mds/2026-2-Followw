import type { PersonaKey } from '@followw/core/lib/wrapped.ts';

import { personaSvg } from '#/components/wrapped/PersonaArt';

// prévia do link /wrapped (1200x630), no estilo do card da home; o renderer só aceita hex/rgba
const COLORS = {
    blue: '#0f60fa',
    tape: '#00b04d',
    cobalt: '#4b90ee',
    diamond: '#96d0dc',
    silver: '#bec2c7',
    ink: '#161310'
};

// mesmas bordas rasgadas de `wrapped-torn` e `wrapped-tape` em styles.css (SVG funciona no @vercel/og)
const TORN_POINTS =
    '0,2 9,0.5 21,1.8 34,0 47,1.5 61,0.3 74,1.9 88,0.4 100,1.6 99.4,18 100,37 99.2,56 100,76 99.5,98 86,99.4 72,98.2 57,100 43,98.5 28,99.7 14,98.3 0,100 0.7,79 0,58 0.8,37 0,18';
const TAPE_POINTS =
    '2,0 98,0 100,15 97,32 100,50 97,68 100,85 98,100 2,100 0,85 3,68 0,50 3,32 0,15';

// caminhos do ícone em src/assets/followw.svg para o padrão inclinado ao fundo
const FOLLOWW_PATHS = [
    'M3772.804,2481.7c-72.754,-14.8 -541.387,-110.113 -865.958,-333.767c-599.646,-413.204 -608.888,-951.387 -588.146,-979.625c15.892,-21.633 21.062,-27.054 868.071,-25.617c588.292,1 700.021,-39.396 699.825,207.35c-0.8,1019.442 2.158,1018.888 -0.513,1107.446c-2.258,74.904 -39.688,35.675 -113.271,24.208l-0.004,0.004l-0.004,0Z',
    'M670.917,2482.063c-71.625,12.2 -108.842,50.158 -110.121,-23.808c-1.579,-91.321 -10.717,-620.329 -0.404,-1141.637c4.221,-213.396 199.896,-173.354 578.971,-173.788c962.338,-1.096 969.504,-1.388 988.646,23.608c63.217,82.562 -119.225,953.017 -1155.833,1242.767c-93.171,26.042 -92.763,24.05 -301.263,72.85l0,0.004l0.004,0.004Z',
    'M1391.867,2475.658c130.462,-80.817 535.171,-304.075 711.55,-769.196c22.171,-58.471 39.387,-23.413 39.283,-19.892c-22.2,772.812 -2.638,771.358 -7.692,1543.125c-0.587,89.608 -96.671,66.533 -240.442,68.017c-1223.846,12.621 -1245.688,15.396 -1307.692,-69.046c-39.817,-54.217 -42.871,-415.092 0.462,-431.017c254.796,-93.642 274.938,-42.563 804.525,-321.996l0.004,0.004Z',
    'M2578.012,2092.65c78.538,81.05 296.95,364.138 975.158,607.446c288.225,103.404 332.292,78.271 332.892,143.517c2.95,319.825 32.742,451.15 -195.883,453.446c-108.417,1.088 -1315.654,13.204 -1355.242,-7.279c-34.883,-18.05 -14.629,-252.133 -19.867,-949.617c-4.654,-619.425 -13.983,-682.138 17.233,-641.392c11.479,14.987 -1.508,20.654 110.158,208.7c58.821,99.05 62.696,95.058 135.546,185.179l0.004,-0Z'
];

// opacidade por faixa imitando a máscara vertical de `wrapped-cover-pattern` em styles.css
const PATTERN_ROWS = [0.22, 0.2, 0.14, 0.06, 0.03, 0.03, 0.06, 0.14, 0.2, 0.22].map(
    (opacity, index) => ({ id: `row-${index}`, opacity, offset: index % 2 === 1 ? -220 : -40 })
);
const PATTERN_REPEATS = [0, 1, 2, 3];

const CARD_MATERIALS = {
    cobalt: {
        base: COLORS.cobalt,
        gradient:
            'linear-gradient(125deg, rgba(255,255,255,0.42) 0%, rgba(75,144,238,0.1) 30%, rgba(125,211,252,0.5) 62%, rgba(255,255,255,0.32) 76%, rgba(15,40,120,0.28) 100%)',
        border: 'rgba(255, 255, 255, 0.65)'
    },
    diamond: {
        base: COLORS.diamond,
        gradient:
            'linear-gradient(130deg, rgba(255,255,255,0.8) 0%, rgba(150,208,220,0.2) 28%, rgba(255,255,255,0.7) 48%, rgba(167,139,250,0.28) 66%, rgba(96,165,250,0.42) 84%, rgba(255,255,255,0.65) 100%)',
        border: 'rgba(255, 255, 255, 0.85)'
    },
    silver: {
        base: COLORS.silver,
        gradient:
            'linear-gradient(125deg, #86919c 0%, #c0c8d0 28%, #eef2f6 42%, #b8c2cc 56%, #7d8894 82%, #c4ccd4 100%)',
        border: 'rgba(255, 255, 255, 0.72)'
    }
} as const;

function personaDataUri(persona: PersonaKey) {
    return `data:image/svg+xml;base64,${Buffer.from(personaSvg(persona, 'black')).toString('base64')}`;
}

function CoverPattern({ year }: { year: number }) {
    return (
        <div
            style={{
                position: 'absolute',
                top: -140,
                left: -260,
                width: 2800,
                height: 920,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                transform: 'rotate(-7deg)'
            }}
        >
            {PATTERN_ROWS.map(({ id, opacity, offset }) => {
                const ink = `rgba(255, 255, 255, ${opacity})`;
                return (
                    <div
                        key={id}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            height: 82,
                            fontSize: 94,
                            lineHeight: 0.85,
                            letterSpacing: -6,
                            color: ink,
                            marginLeft: offset
                        }}
                    >
                        {PATTERN_REPEATS.flatMap((repeat) => [
                            <div
                                key={`label-${repeat}`}
                                style={{
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    flexShrink: 0,
                                    paddingRight: 20
                                }}
                            >
                                <span style={{ fontWeight: 900 }}>WRAPPED</span>
                                <span style={{ fontWeight: 400 }}>{year}</span>
                            </div>,
                            <svg
                                key={`mark-${repeat}`}
                                viewBox="0 0 4446 4446"
                                width={84}
                                height={84}
                                fill={ink}
                                style={{ flexShrink: 0, marginRight: 20 }}
                            >
                                {FOLLOWW_PATHS.map((d) => (
                                    <path key={d.slice(0, 16)} d={d} />
                                ))}
                            </svg>
                        ])}
                    </div>
                );
            })}
        </div>
    );
}

function PersonaTeaser({
    persona,
    material,
    year,
    style
}: {
    persona?: PersonaKey;
    material: keyof typeof CARD_MATERIALS;
    year: number;
    style: React.CSSProperties;
}) {
    const finish = CARD_MATERIALS[material];
    return (
        <div
            style={{
                position: 'absolute',
                width: 196,
                height: 274,
                boxSizing: 'border-box',
                borderRadius: 20,
                backgroundColor: finish.base,
                backgroundImage: finish.gradient,
                boxShadow:
                    '0 22px 42px rgba(0, 0, 0, 0.42), 0 6px 14px rgba(0, 0, 0, 0.35), inset 1px 2px 2px rgba(255, 255, 255, 0.85)',
                display: 'flex',
                flexDirection: 'column',
                padding: 15,
                color: '#000000',
                ...style
            }}
        >
            <div
                style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    bottom: 8,
                    left: 8,
                    borderRadius: 14,
                    border: `1.5px solid ${finish.border}`,
                    display: 'flex'
                }}
            />
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    lineHeight: 1,
                    padding: '2px 2px 0'
                }}
            >
                <div style={{ display: 'flex' }}>
                    <span style={{ fontWeight: 900 }}>followw</span>
                    <span style={{ fontWeight: 400, marginLeft: 3 }}>wrapped</span>
                </div>
                <span style={{ fontWeight: 700, letterSpacing: 1.2 }}>{year}</span>
            </div>
            <div
                style={{
                    display: 'flex',
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center'
                }}
            >
                {persona ? (
                    <img src={personaDataUri(persona)} alt="" width={118} height={118} />
                ) : (
                    <span style={{ fontSize: 112, lineHeight: 1, fontWeight: 900 }}>?</span>
                )}
            </div>
            {!persona && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'center',
                        fontSize: 18,
                        fontWeight: 900,
                        letterSpacing: -0.5,
                        paddingBottom: 2
                    }}
                >
                    A sua
                </div>
            )}
        </div>
    );
}

export function WrappedShareImage({ year }: { year: number }) {
    return (
        <div
            style={{
                position: 'relative',
                display: 'flex',
                width: 1200,
                height: 630,
                backgroundColor: COLORS.blue,
                color: 'white',
                fontFamily: 'DM Sans'
            }}
        >
            <CoverPattern year={year} />

            <div
                style={{
                    position: 'relative',
                    display: 'flex',
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '56px 76px 76px'
                }}
            >
                <div
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 24,
                        maxWidth: 620
                    }}
                >
                    <div
                        style={{
                            fontSize: 74,
                            fontWeight: 900,
                            lineHeight: 1,
                            letterSpacing: -3
                        }}
                    >
                        {`Seu Wrapped ${year} já tá te esperando.`}
                    </div>
                    <div
                        style={{
                            fontSize: 29,
                            fontWeight: 400,
                            lineHeight: 1.32,
                            color: 'rgba(255, 255, 255, 0.84)',
                            maxWidth: 520
                        }}
                    >
                        Relembre os números que marcaram suas aulas no campus
                    </div>
                </div>

                <div
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        gap: 32
                    }}
                >
                    <div style={{ position: 'relative', width: 420, height: 318, display: 'flex' }}>
                        <PersonaTeaser
                            persona="maratona"
                            material="cobalt"
                            year={year}
                            style={{ top: 34, left: 0, transform: 'rotate(-12deg)' }}
                        />
                        <PersonaTeaser
                            persona="quase_la"
                            material="diamond"
                            year={year}
                            style={{ top: 34, right: 0, transform: 'rotate(12deg)' }}
                        />
                        <PersonaTeaser
                            material="silver"
                            year={year}
                            style={{ top: 0, left: 112 }}
                        />
                    </div>

                    <div
                        style={{
                            position: 'relative',
                            display: 'flex',
                            transform: 'rotate(-1deg)'
                        }}
                    >
                        <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                height: '100%'
                            }}
                        >
                            <polygon points={TORN_POINTS} fill="white" />
                        </svg>
                        <div
                            style={{
                                position: 'relative',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 12,
                                padding: '18px 34px',
                                color: COLORS.blue,
                                fontSize: 30,
                                fontWeight: 900,
                                letterSpacing: -0.6
                            }}
                        >
                            <span>Iniciar</span>
                            <svg
                                viewBox="0 0 24 24"
                                width={30}
                                height={30}
                                fill="none"
                                stroke={COLORS.blue}
                                strokeWidth={3}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M5 12h14" />
                                <path d="m12 5 7 7-7 7" />
                            </svg>
                        </div>
                        <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            width={82}
                            height={28}
                            style={{
                                position: 'absolute',
                                top: -15,
                                left: -22,
                                opacity: 0.85,
                                transform: 'rotate(-12deg)'
                            }}
                        >
                            <polygon points={TAPE_POINTS} fill={COLORS.tape} />
                        </svg>
                    </div>
                </div>
            </div>

            <div
                style={{
                    position: 'absolute',
                    left: 76,
                    bottom: 36,
                    fontSize: 20,
                    fontWeight: 700,
                    letterSpacing: 3,
                    color: 'rgba(255, 255, 255, 0.85)'
                }}
            >
                FOLLOWW.APP/WRAPPED
            </div>
        </div>
    );
}
