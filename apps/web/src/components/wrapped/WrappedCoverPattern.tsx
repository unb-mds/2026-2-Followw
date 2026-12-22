import { memo } from 'react';

const ROWS = Array.from({ length: 15 }, (_, index) => index);
const REPEATS = [0, 1, 2, 3];

/** Faixas inclinadas de "WRAPPED 2026" ao fundo da capa. Exige um pai `isolate` e `@container`. */
export const WrappedCoverPattern = memo(function WrappedCoverPattern({
    year,
    word = 'WRAPPED',
    animated = false
}: {
    year: number | string;
    word?: string;
    animated?: boolean;
}) {
    return (
        <div
            aria-hidden
            className="wrapped-cover-pattern pointer-events-none"
            data-animated={animated || undefined}
        >
            {ROWS.map((row) => (
                <div key={row} className="wrapped-cover-row">
                    {REPEATS.map((repeat) => (
                        <span key={repeat} className="flex items-center gap-4 pe-4">
                            {word}
                            <span className="font-medium">{year}</span>
                            <i className="wrapped-cover-mark block shrink-0" />
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );
});
