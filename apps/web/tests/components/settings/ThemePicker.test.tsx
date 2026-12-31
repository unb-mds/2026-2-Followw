import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { beforeEach, expect, test } from 'bun:test';

import { localStorageRepository } from '#/lib/local-storage';

import { useDom } from '../../helpers/dom';

const dom = useDom();

beforeEach(() => localStorage.clear());

async function renderPicker() {
    const { AppearanceSection } = await import('#/components/settings/AppearanceSection');
    const page = dom.testing.render(<AppearanceSection />);
    const option = (name: string) => page.getByRole('radio', { name });
    const choose = (name: string) =>
        dom.testing.act(async () => dom.testing.fireEvent.click(option(name)));
    return { page, option, choose };
}

test('começa no tema do sistema e mostra uma miniatura por opção', async () => {
    const { page, option } = await renderPicker();
    expect(page.getByRole('radiogroup', { name: 'Tema' })).toBeTruthy();
    expect(option('Padrão do dispositivo').getAttribute('aria-checked')).toBe('true');
    const previews = (name: string) =>
        [...option(name).querySelectorAll<HTMLElement>('[data-theme]')].map(
            ({ dataset }) => dataset.theme
        );
    expect(previews('Padrão do dispositivo')).toEqual(['light', 'dark']);
    expect(previews('Claro')).toEqual(['light']);
    expect(previews('Escuro')).toEqual(['dark']);
});

test('aplica e salva o tema escolhido, e volta ao do sistema', async () => {
    const { option, choose } = await renderPicker();
    await choose('Escuro');
    expect(option('Escuro').getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorageRepository.get(STORAGE_KEYS.THEME)).toBe('dark');
    await choose('Claro');
    expect(document.documentElement.dataset.theme).toBe('light');
    await choose('Padrão do dispositivo');
    expect(option('Padrão do dispositivo').getAttribute('aria-checked')).toBe('true');
    expect(localStorageRepository.get(STORAGE_KEYS.THEME)).toBeNull();
});
