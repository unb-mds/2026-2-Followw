import { afterEach, expect, spyOn, test } from 'bun:test';

import { useCardTransition, WRAPPED_TRANSITION_MS } from '#/components/wrapped/card-transition';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const stubReducedMotion = (matches: boolean) => {
    const original = window.matchMedia;
    return spyOn(window, 'matchMedia').mockImplementation((query: string) => {
        const media = original.call(window, query);
        Object.defineProperty(media, 'matches', { get: () => matches });
        return media;
    });
};

afterEach(() => {
    spyOn(window, 'matchMedia').mockRestore();
});

test('abrir o Wrapped usa o slide de entrada', () => {
    stubReducedMotion(false);
    const { result } = dom.testing.renderHook(() => useCardTransition('open'));

    expect(result.current).toEqual({ types: ['wrapped-open'] });
});

test('voltar para a home usa o slide inverso', () => {
    stubReducedMotion(false);
    const { result } = dom.testing.renderHook(() => useCardTransition('close'));

    expect(result.current).toEqual({ types: ['wrapped-close'] });
});

test('com movimento reduzido a navegação não tem transição', () => {
    stubReducedMotion(true);
    const { result } = dom.testing.renderHook(() => useCardTransition('open'));

    expect(result.current).toBe(false);
});

test('cada tipo de transição tem a animação no CSS', async () => {
    const css = await Bun.file(new URL('../../../src/styles.css', import.meta.url)).text();

    for (const type of ['wrapped-open', 'wrapped-close'])
        expect(css).toContain(`:active-view-transition-type(${type})`);
    expect(css).toContain(`animation-duration: ${WRAPPED_TRANSITION_MS}ms`);
});
