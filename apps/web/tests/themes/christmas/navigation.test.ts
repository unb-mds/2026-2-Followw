import { expect, test } from 'bun:test';

test('a barra natalina usa o fundo da página e o vermelho claro dos ícones do perfil', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toContain('--nav: var(--background);');
    expect(css).toContain('--nav-active: color-mix(in oklab, var(--primary) 10%, transparent);');
    expect(css).toContain('--nav-active-foreground: var(--destructive);');
});
