import { SunMoon } from 'lucide-react';

import { ThemePicker } from '#/components/settings/ThemePicker';

export function AppearanceSection() {
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Aparência</h2>
            <div className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/8">
                <div className="flex items-center gap-3">
                    <SunMoon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <h3 id="theme-label" className="text-sm font-medium">
                        Tema
                    </h3>
                </div>
                <ThemePicker labelledBy="theme-label" />
            </div>
        </section>
    );
}
