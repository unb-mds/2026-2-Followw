import { Slider as SliderPrimitive } from '@base-ui/react/slider';

import { cn } from '#/lib/shadcn';

function Slider({
    className,
    thumbProps,
    marks = false,
    ...props
}: SliderPrimitive.Root.Props<number> & {
    thumbProps?: SliderPrimitive.Thumb.Props;
    // pontos em cada step da escala
    marks?: boolean;
}) {
    const { min = 0, max = 100, step = 1 } = props;
    const steps = marks ? Math.floor((max - min) / step) : -1;
    return (
        <SliderPrimitive.Root
            data-slot="slider"
            className={cn(
                'flex w-full touch-pan-y items-center select-none data-disabled:opacity-50',
                className
            )}
            {...props}
        >
            <SliderPrimitive.Control
                data-slot="slider-control"
                className="relative flex min-h-11 w-full items-center"
            >
                <SliderPrimitive.Track
                    data-slot="slider-track"
                    className="relative h-1.5 w-full rounded-full bg-muted"
                >
                    <SliderPrimitive.Indicator
                        data-slot="slider-indicator"
                        className="h-full rounded-full bg-primary"
                    />
                    {Array.from({ length: steps + 1 }, (_, index) => (
                        <span
                            key={index}
                            aria-hidden="true"
                            data-slot="slider-mark"
                            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25"
                            style={{ left: `${(index / steps) * 100}%` }}
                        />
                    ))}
                    <SliderPrimitive.Thumb
                        data-slot="slider-thumb"
                        className="size-4 rounded-full border border-primary bg-background shadow-sm outline-none transition-shadow has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                        {...thumbProps}
                    />
                </SliderPrimitive.Track>
            </SliderPrimitive.Control>
        </SliderPrimitive.Root>
    );
}

export { Slider };
