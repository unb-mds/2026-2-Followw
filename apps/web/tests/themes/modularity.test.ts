import { describe, expect, test } from 'bun:test';

// O que é de um tema sazonal fica na pasta dele; o app só o enxerga pelo registro.
const THEME_FOLDER = 'src/themes/christmas/';
const ALLOWED = new Set(['src/themes/index.ts', 'src/styles.css']);
const SEASONAL = /christmas|natal|festas|snow|garland|santa/i;

async function mentions(file: string) {
    return (await Bun.file(file).text()).split('\n').filter((line) => /christmas/i.test(line));
}

async function appSources() {
    const files: string[] = [];
    for await (const file of new Bun.Glob('src/**/*.{ts,tsx,css}').scan('.')) {
        if (file.startsWith(THEME_FOLDER) || ALLOWED.has(file)) continue;
        if (file.endsWith('routeTree.gen.ts')) continue;
        files.push(file);
    }
    return files;
}

describe('tema sazonal desacoplado', () => {
    test('nenhum código do app, fora do registro, cita o tema de natal', async () => {
        const files = await appSources();
        const texts = await Promise.all(files.map((file) => Bun.file(file).text()));

        expect(files.filter((_, index) => SEASONAL.test(texts[index]))).toEqual([]);
    });

    test('o registro (import, lista e padrão) e o styles.css (import) são a única ligação', async () => {
        expect(await mentions('src/themes/index.ts')).toHaveLength(3);
        expect(await mentions('src/styles.css')).toHaveLength(1);
    });

    test('a pasta do tema traz o próprio CSS, que o styles.css importa', async () => {
        expect(await Bun.file(`${THEME_FOLDER}christmas.css`).exists()).toBe(true);
        expect(await Bun.file('src/styles.css').text()).toContain(
            "@import './themes/christmas/christmas.css';"
        );
    });
});
