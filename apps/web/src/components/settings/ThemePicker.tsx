import { Radio } from '@base-ui/react/radio';
import { THEME_LABELS, THEMES, type Theme } from '@followw/core/lib/theme.ts';
import { useRef, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { ThemePreview } from '#/components/settings/ThemePreview';
import { RadioGroup } from '#/components/ui/radio-group';
import { prefersReducedMotion } from '#/lib/motion';
import { applyTheme, readTheme, saveTheme, subscribeTheme } from '#/lib/theme';

export function ThemePicker({ labelledBy }: { labelledBy: string }) {
    // No SSR não há localStorage: renderiza 'system' e o cliente corrige ao hidratar.
    const theme = useSyncExternalStore(subscribeTheme, readTheme, () => 'system' as const);
    const options = useRef(new Map<Theme, HTMLElement>());

    const select = (next: Theme) => {
        const commit = () => {
            flushSync(() => saveTheme(next));
            applyTheme(next);
        };
        const rect = options.current.get(next)?.getBoundingClientRect();
        if (!rect || !document.startViewTransition || prefersReducedMotion()) {
            commit();
            return;
        }

        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        const transition = document.startViewTransition(commit);
        void transition.ready.then(() =>
            document.documentElement.animate(
                {
                    clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]
                },
                {
                    duration: 500,
                    easing: 'ease-in-out',
                    pseudoElement: '::view-transition-new(root)'
                }
            )
        );
    };

    return (
        <RadioGroup<Theme>
            aria-labelledby={labelledBy}
            value={theme}
            onValueChange={select}
            className="flex justify-center gap-4"
        >
            {THEMES.map((option) => (
                <Radio.Root
                    key={option}
                    value={option}
                    ref={(element: HTMLElement | null) => {
                        if (element) options.current.set(option, element);
                        else options.current.delete(option);
                    }}
                    aria-label={THEME_LABELS[option]}
                    className="group flex max-w-24 min-w-0 flex-1 cursor-pointer flex-col items-center gap-2 text-center text-sm text-muted-foreground outline-none data-checked:font-medium data-checked:text-foreground"
                >
                    <span className="w-full rounded-xl p-1 ring-1 ring-foreground/10 transition-shadow group-hover:ring-foreground/30 group-focus-visible:focus-ring group-data-checked:ring-2 group-data-checked:ring-primary">
                        <ThemePreview theme={option} />
                    </span>
                    {THEME_LABELS[option]}
                </Radio.Root>
            ))}
        </RadioGroup>
    );
}
