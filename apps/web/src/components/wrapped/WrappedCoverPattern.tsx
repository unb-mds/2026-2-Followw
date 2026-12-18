const ROWS = Array.from({ length: 15 }, (_, index) => index);
const REPEATS = [0, 1, 2];

/** Faixas inclinadas de "WRAPPED 2026" ao fundo da capa. Exige um pai `isolate` e `@container`. */
export function WrappedCoverPattern({ year }: { year: number }) {
    return (
        <div aria-hidden className="wrapped-cover-pattern pointer-events-none">
            {ROWS.map((row) => (
                <div key={row} className="wrapped-cover-row">
                    {REPEATS.map((repeat) => (
                        <span key={repeat} className="flex items-center gap-4">
                            WRAPPED<span className="font-medium">{year}</span>
                            <i className="wrapped-cover-mark block shrink-0" />
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );
}
