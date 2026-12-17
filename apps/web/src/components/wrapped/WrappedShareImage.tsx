import { DIGIT_FONTS } from '#/components/wrapped/ransom-digits';

// prévia do link /wrapped (1200x630), inspirada no card da home; o renderer só aceita hex
const COLORS = {
    blue: '#0f60fa',
    sky: '#0961bb',
    lilac: '#974391',
    lime: '#a8ed4d',
    tape: '#00b04d',
    mint: '#4dbc92',
    ink: '#161310'
};

// mesmas bordas rasgadas de `wrapped-torn`, `wrapped-tape` e `.not-found-photo` em styles.css
const TORN =
    'polygon(0 2%, 9% 0.5%, 21% 1.8%, 34% 0, 47% 1.5%, 61% 0.3%, 74% 1.9%, 88% 0.4%, 100% 1.6%, 99.4% 18%, 100% 37%, 99.2% 56%, 100% 76%, 99.5% 98%, 86% 99.4%, 72% 98.2%, 57% 100%, 43% 98.5%, 28% 99.7%, 14% 98.3%, 0 100%, 0.7% 79%, 0 58%, 0.8% 37%, 0 18%)';
const TAPE =
    'polygon(2% 0, 98% 0, 100% 15%, 97% 32%, 100% 50%, 97% 68%, 100% 85%, 98% 100%, 2% 100%, 0 85%, 3% 68%, 0 50%, 3% 32%, 0 15%)';
const PHOTO =
    'polygon(0 4%, 14% 1%, 27% 3%, 42% 0, 58% 3%, 74% 1%, 89% 4%, 100% 0, 98% 26%, 100% 49%, 97% 72%, 100% 97%, 83% 100%, 65% 97%, 48% 100%, 29% 96%, 12% 100%, 0 96%, 2% 69%, 0 47%, 3% 22%)';

// os mesmos papéis do `RansomYear`, em escala maior
const DIGITS = [
    { font: DIGIT_FONTS.serif, rotate: -6, paper: COLORS.lime, height: 92 },
    { font: DIGIT_FONTS.condensed, rotate: 3, paper: COLORS.tape, height: 128 },
    { font: DIGIT_FONTS.mono, rotate: -2, paper: COLORS.mint, height: 72 },
    { font: DIGIT_FONTS.italic, rotate: 6, paper: COLORS.lime, height: 110 }
];

const glow = (color: string, alpha: string) =>
    `radial-gradient(circle, ${color}${alpha} 0%, ${color}00 70%)`;

export function WrappedShareImage({ year, photo }: { year: number; photo: string }) {
    return (
        <div
            style={{
                position: 'relative',
                display: 'flex',
                width: 1200,
                height: 630,
                overflow: 'hidden',
                backgroundColor: COLORS.blue,
                color: 'white',
                fontFamily: 'DM Sans'
            }}
        >
            <img
                src={photo}
                alt=""
                width={700}
                height={720}
                style={{
                    position: 'absolute',
                    top: -40,
                    right: -90,
                    objectFit: 'cover',
                    opacity: 0.28,
                    transform: 'rotate(6deg)',
                    clipPath: PHOTO
                }}
            />
            <div
                style={{
                    position: 'absolute',
                    left: -260,
                    bottom: -380,
                    width: 760,
                    height: 760,
                    backgroundImage: glow(COLORS.sky, 'e6')
                }}
            />
            <div
                style={{
                    position: 'absolute',
                    top: -360,
                    right: 260,
                    width: 640,
                    height: 640,
                    backgroundImage: glow(COLORS.lilac, '99')
                }}
            />

            <div
                style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 88,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 40
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    {String(year)
                        .split('')
                        .map((digit, index, digits) => {
                            const { font, rotate, paper, height } = DIGITS[index % DIGITS.length];
                            const [width, digitHeight, path] = font[Number(digit)];
                            return (
                                <div
                                    key={digits.slice(0, index + 1).join('')}
                                    style={{
                                        display: 'flex',
                                        padding: 18,
                                        backgroundColor: paper,
                                        clipPath: TORN,
                                        transform: `rotate(${rotate}deg)`
                                    }}
                                >
                                    <svg
                                        viewBox={`0 0 ${width} ${digitHeight}`}
                                        width={(height * width) / digitHeight}
                                        height={height}
                                        fill={COLORS.ink}
                                    >
                                        <path d={path} />
                                    </svg>
                                </div>
                            );
                        })}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div
                        style={{
                            fontSize: 92,
                            fontWeight: 900,
                            lineHeight: 1,
                            letterSpacing: -3
                        }}
                    >
                        Seu ano na UnB
                    </div>
                    <div style={{ fontSize: 32, color: 'rgba(255, 255, 255, 0.8)' }}>
                        Relembre os números que marcaram suas aulas no campus
                    </div>
                </div>

                <div style={{ position: 'relative', display: 'flex', alignSelf: 'flex-start' }}>
                    {/* o recorte fica numa camada própria: no texto, ele corta as palavras */}
                    <div
                        style={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            bottom: 0,
                            left: 0,
                            backgroundColor: 'white',
                            clipPath: TORN
                        }}
                    />
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            padding: '22px 34px',
                            color: COLORS.blue,
                            fontSize: 32,
                            fontWeight: 900
                        }}
                    >
                        <span>Ver meu Wrapped</span>
                        <svg
                            viewBox="0 0 24 24"
                            width={34}
                            height={34}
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
                    <div
                        style={{
                            position: 'absolute',
                            top: -16,
                            left: -24,
                            width: 84,
                            height: 34,
                            backgroundColor: COLORS.tape,
                            opacity: 0.85,
                            clipPath: TAPE,
                            transform: 'rotate(-12deg)'
                        }}
                    />
                </div>
            </div>

            <div
                style={{
                    position: 'absolute',
                    right: 56,
                    bottom: 44,
                    fontSize: 22,
                    fontWeight: 900,
                    letterSpacing: 4
                }}
            >
                FOLLOWW.APP/WRAPPED
            </div>
        </div>
    );
}
