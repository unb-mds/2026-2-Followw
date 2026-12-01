import { ThemePicker } from '#/components/settings/ThemePicker';

export function AppearanceSection() {
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Aparência</h2>
            <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
                <div>
                    <h3 className="font-medium">Tema da interface</h3>
                    <p className="text-sm text-muted-foreground">
                        Personalize a aparência do aplicativo.
                    </p>
                </div>
                <ThemePicker />
            </div>
        </section>
    );
}
