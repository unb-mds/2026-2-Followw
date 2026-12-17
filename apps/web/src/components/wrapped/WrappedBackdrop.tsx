import { ICC_EXTERIOR } from '#/components/wrapped/effects';

/** Fundo do card do Wrapped, igual na home e na tela de loading. Exige um pai `isolate`. */
export function WrappedBackdrop() {
    return (
        <>
            <img
                aria-hidden
                src={ICC_EXTERIOR}
                alt=""
                className="not-found-photo pointer-events-none absolute -top-4 -right-10 -z-10 h-48 w-2/3 rotate-6 object-cover opacity-25 mix-blend-luminosity grayscale sm:h-full sm:w-1/2"
            />
            <div
                aria-hidden
                className="absolute -bottom-16 -left-10 -z-10 size-48 rounded-full bg-wrapped-sky/80 blur-3xl"
            />
            <div
                aria-hidden
                className="absolute -top-20 right-1/3 -z-10 size-40 rounded-full bg-wrapped-lilac/50 blur-3xl"
            />
            <div aria-hidden className="absolute inset-0 -z-10 wrapped-grain opacity-30" />
        </>
    );
}
