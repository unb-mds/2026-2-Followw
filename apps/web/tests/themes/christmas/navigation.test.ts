import { expect, test } from 'bun:test';

test('a barra natalina usa o fundo da página e o vermelho claro dos ícones do perfil', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toContain('--nav: var(--background);');
    expect(css).toContain('--nav-active: color-mix(in oklab, var(--primary) 10%, transparent);');
    expect(css).toContain('--nav-active-foreground: var(--destructive);');
});

test('destaca abas do desktop e do mobile no hover, no foco e no toque', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(
        /:is\(\.ui-desktop-nav-item, \.ui-desktop-nav-profile\)[^{]+\{[^}]+hover:bg-nav-active[^}]+focus-visible:bg-nav-active[^}]+active:bg-nav-active/
    );
    expect(css).toMatch(
        /&:is\(:focus-visible, :active\) \.ui-bottom-nav-hover\s*\{[^}]+bg-nav-active/
    );
    expect(css).toMatch(
        /@media \(hover: hover\)\s*\{\s*&:hover \.ui-bottom-nav-hover\s*\{[^}]+bg-nav-active/
    );
});

test('a aba atual mantém o indicador original ao passar o mouse', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-desktop-nav-item\[aria-current='page'\]\s*\{[^}]+bg-transparent/);
    expect(css).toMatch(
        /\.ui-bottom-nav-item\[aria-current='page'\] \.ui-bottom-nav-hover\s*\{[^}]+bg-transparent/
    );
    expect(css).toMatch(
        /\.ui-desktop-nav-profile\s*\{[^}]+&\[aria-current='page'\]\s*\{[^}]+bg-nav-active/
    );
});
