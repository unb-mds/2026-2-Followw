import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { Garland } from '#/themes/christmas/Garland';
import { LoginHero } from '#/themes/christmas/slots';
import { Snowfall } from '#/themes/christmas/Snowfall';
import { ThemeSlot } from '#/themes/ThemeSlot';

describe('decoração de natal', () => {
    test('o logo natalino recebe neve e pontas de gelo decorativas', () => {
        const markup = renderToStaticMarkup(<ThemeSlot name="logo-accessory" />);

        expect(markup).toContain('data-theme-slot="christmas"');
        expect(markup).toContain('class="fill-tint-sky"');
        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
    });

    test('o segundo o recebe um sininho dourado e decorativo no tema natalino', () => {
        const markup = renderToStaticMarkup(<ThemeSlot name="login-title-letter" as="span" />);

        expect(markup).toContain('<span class="theme-slot" data-theme-slot="christmas"');
        expect(markup).toContain('class="login-title-bell pointer-events-none"');
        expect(markup).toContain('class="fill-gold stroke-warning"');
        expect(markup).toContain('aria-hidden="true"');
    });

    test('os títulos das seções não têm decoração listrada', async () => {
        const css = await Bun.file('src/themes/christmas/christmas.css').text();
        const titleStyles = css.match(/\.ui-section-title\s*\{([^}]*)\}/)?.[1] ?? '';

        expect(titleStyles).toContain('@apply');
        expect(titleStyles).not.toContain('repeating-linear-gradient');
    });

    test('a tela de erro exibe o boneco de neve do banner', () => {
        const markup = renderToStaticMarkup(<ThemeSlot name="error-illustration" />);

        expect(markup).toContain('viewBox="0 0 110 150" class="pointer-events-none my-2 h-24"');
        expect(markup).not.toContain('snowman-arm');
    });

    test('a busca sem resultados exibe o boneco de neve do banner', () => {
        const markup = renderToStaticMarkup(<ThemeSlot name="search-empty" />);

        expect(markup).toContain('viewBox="0 0 110 150" class="pointer-events-none h-28"');
        expect(markup).not.toContain('snowman-arm');
    });

    test('a neve é decorativa, ignora cliques e some com movimento reduzido', () => {
        const markup = renderToStaticMarkup(<Snowfall />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('motion-reduce:hidden');
    });

    test('a neve fica na camada de fundo, atrás do conteúdo de todas as páginas', async () => {
        const css = await Bun.file('src/themes/christmas/christmas.css').text();
        const markup = renderToStaticMarkup(<Snowfall />);

        expect(css).toMatch(/body \{[^}]*isolation: isolate/);
        expect(markup).toContain('fixed inset-0 -z-10');
    });

    test('a neve renderiza o mesmo HTML sempre, sem diferença entre SSR e cliente', () => {
        expect(renderToStaticMarkup(<Snowfall />)).toBe(renderToStaticMarkup(<Snowfall />));
    });

    test('o fio de luzes é decorativo, ignora cliques e pisca', () => {
        const markup = renderToStaticMarkup(<Garland />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('garland-twinkle');
    });

    test('o fio dos LEDs mantém a curva', () => {
        const markup = renderToStaticMarkup(<Garland />);

        expect(markup).toContain('d="M0 0 Q48 14 96 0"');
        expect(markup).toContain('<line x1="48" y1="7" x2="48" y2="12"');
    });

    test('as bolinhas do login têm fios próprios', () => {
        const markup = renderToStaticMarkup(<LoginHero />);

        expect(markup.match(/class="login-ornament /g)).toHaveLength(2);
    });
});
