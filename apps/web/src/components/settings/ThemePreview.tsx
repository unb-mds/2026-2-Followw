import { THEMES } from '#/themes';
import { MiniScreen } from '#/themes/MiniScreen';

/** Miniatura de um tema registrado; qualquer outro valor (como 'system') divide claro e escuro. */
export function ThemePreview({ theme }: { theme: string }) {
    const definition = THEMES.find((item) => item.id === theme);
    if (!definition) {
        return (
            <div className="relative size-full">
                <MiniScreen theme="light" />
                <MiniScreen
                    theme="dark"
                    className="absolute inset-0 [clip-path:polygon(50%_0,100%_0,100%_100%,50%_100%)]"
                />
            </div>
        );
    }

    const Preview = definition.Preview;
    return Preview ? <Preview /> : <MiniScreen theme={definition.id} />;
}
