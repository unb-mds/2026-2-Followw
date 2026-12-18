import { expect, test } from 'bun:test';

test('o granulado do Wrapped usa uma textura pré-renderizada', async () => {
    const stylesheet = new URL('../../../src/styles.css', import.meta.url);
    const css = await Bun.file(stylesheet).text();
    const texture = Bun.file(new URL('./assets/wrapped-grain.png', stylesheet));

    expect(css).toMatch(
        /@utility wrapped-grain \{\s*background-image: url\(['"]\.\/assets\/wrapped-grain\.png['"]\)/
    );
    expect(await texture.exists()).toBe(true);
});
