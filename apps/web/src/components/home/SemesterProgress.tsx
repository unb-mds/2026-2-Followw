import { useEffect, useRef, useState } from 'react';

export function SemesterProgress({ value }: { value: number }) {
    const ref = useRef<SVGSVGElement>(null);
    const [size, setSize] = useState({ width: 300, height: 120 });

    useEffect(() => {
        const element = ref.current?.parentElement;
        if (!element) return undefined;
        const update = () => {
            const width = element.clientWidth;
            const height = element.clientHeight;
            if (width > 0 && height > 0) setSize({ width, height });
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const inset = 8;
    const radius = 12;
    const corner = inset + radius;
    const diagonal = corner - radius / Math.SQRT2;
    const right = size.width - inset;
    const bottom = size.height - inset;
    const outline = `M ${diagonal} ${diagonal} A ${radius} ${radius} 0 0 0 ${inset} ${corner} V ${bottom - radius} A ${radius} ${radius} 0 0 0 ${corner} ${bottom} H ${right - radius} A ${radius} ${radius} 0 0 0 ${right} ${bottom - radius} V ${corner} A ${radius} ${radius} 0 0 0 ${right - radius} ${inset} H ${corner} A ${radius} ${radius} 0 0 0 ${diagonal} ${diagonal} Z`;

    return (
        <>
            <progress
                aria-label="Progresso do período de aulas"
                max={100}
                value={value}
                className="sr-only"
            />
            <svg
                ref={ref}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full text-primary"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
            >
                <path d={outline} className="opacity-10" />
                <path
                    d={outline}
                    pathLength={100}
                    strokeDasharray="100 100"
                    strokeDashoffset={100 - value}
                    strokeLinecap="butt"
                    className="duration-300 motion-reduce:duration-0"
                    style={{ transitionProperty: 'stroke-dashoffset' }}
                />
            </svg>
        </>
    );
}
