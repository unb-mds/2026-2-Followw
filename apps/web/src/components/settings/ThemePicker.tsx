import { Check } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { ThemePreview } from '#/components/settings/ThemePreview';
import { applyTheme, readTheme, saveTheme, subscribeTheme } from '#/lib/theme';
import { DEFAULT_THEME, THEMES } from '#/themes';

const CHOICES = [{ id: 'default', label: 'Padrão' }, ...THEMES];

// No SSR não há localStorage: renderiza o padrão e o cliente corrige ao hidratar.
const serverTheme = () => 'default';

function changeTheme(next: string, origin: HTMLElement) {
    const commit = () => {
        flushSync(() => saveTheme(next));
        applyTheme(next);
    };
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduceMotion) return commit();

    const rect = origin.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(commit);
    void transition.ready.then(() =>
        document.documentElement.animate(
            { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 500, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }
        )
    );
}

export const ThemePicker: React.FC = () => {
    const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);

    return (
        <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <legend className="sr-only">Tema da interface</legend>
            {CHOICES.map((choice) => (
                <label
                    key={choice.id}
                    className="group/option flex cursor-pointer flex-col items-center gap-2"
                >
                    <input
                        type="radio"
                        name="theme"
                        value={choice.id}
                        checked={theme === choice.id}
                        onChange={(event) =>
                            changeTheme(choice.id, event.currentTarget.parentElement!)
                        }
                        className="peer sr-only"
                    />
                    <span className="relative block aspect-16/10 w-full overflow-hidden rounded-xl ring-1 ring-border transition-shadow group-hover/option:ring-2 group-hover/option:ring-primary/40 peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50">
                        <ThemePreview theme={choice.id === 'default' ? DEFAULT_THEME : choice.id} />
                        <span
                            aria-hidden="true"
                            className="absolute bottom-1.5 left-1.5 hidden size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm group-has-checked/option:flex"
                        >
                            <Check className="size-3" />
                        </span>
                    </span>
                    <span className="text-sm font-medium text-muted-foreground peer-checked:text-primary">
                        {choice.label}
                    </span>
                </label>
            ))}
        </fieldset>
    );
};
