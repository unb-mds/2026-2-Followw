import { expect, test } from 'bun:test';

test('colore os cartões e o ícone da avaliação na home', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-empty-day\s*\{[^}]+bg-tint-sky/);
    expect(css).toMatch(/\.ui-ru-preview\s*\{[^}]+bg-tint-gold/);
    expect(css).toMatch(/\.ui-eval-link-icon\s*\{\s*@apply size-10 p-2\.5 text-primary;/);
});

test('dá contraste ao simulador de IRA', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-ira-simulator\s*\{[^}]+bg-primary[^}]+text-primary-foreground/);
});

test('diferencia os marcadores de falta com verde-claro e contorno', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-absence-marker\s*\{[^}]+bg-tint-mint[^}]+outline-holly/);
});

test('colore o total e os segmentos de presença de verde no resumo de frequência', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-presence-text\s*\{[^}]+text-holly/);
    expect(css).toMatch(/\.ui-presence-marker\s*\{[^}]+bg-holly/);
});

test('a foto do perfil tem borda grossa com listras vermelhas e brancas', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    const photo = css.match(/\.ui-profile-photo\s*\{([^}]+)\}/)?.[1];

    expect(photo).toContain('border-6 border-transparent');
    expect(photo).toContain(
        'repeating-linear-gradient(135deg, var(--primary) 0 7px, var(--card) 7px 14px)'
    );
});
