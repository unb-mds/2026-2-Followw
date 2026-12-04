import { expect, test } from 'bun:test';

test('o login natalino tem um único fundo diferente do fundo da home', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toContain('--login-background: #ebf6ff;');
    expect(css).toContain(
        'body:has(.ui-login) {\n        background-color: var(--login-background);'
    );
});

test('o título natalino usa vermelho profundo sem desenhar a letra atrás do sino', async () => {
    const css = await Bun.file('src/themes/christmas/christmas.css').text();

    expect(css).toMatch(/\.ui-login-title \{[^}]*text-destructive/);
    expect(css).toMatch(/\.ui-login-title-letter \{[^}]*text-transparent[^}]*text-shadow: none/);
});
