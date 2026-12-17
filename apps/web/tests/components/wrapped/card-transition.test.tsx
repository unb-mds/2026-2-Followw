import { afterEach, expect, spyOn, test } from 'bun:test';

import { useCardTransition } from '#/components/wrapped/card-transition';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const stubReducedMotion = (matches: boolean) =>
    spyOn(window, 'matchMedia').mockImplementation(
        () =>
            ({
                matches,
                addEventListener: () => {},
                removeEventListener: () => {}
            }) as unknown as MediaQueryList
    );

afterEach(() => {
    spyOn(window, 'matchMedia').mockRestore();
});

test('o card e o loading navegam com a transição do card', () => {
    stubReducedMotion(false);
    const { result } = dom.testing.renderHook(() => useCardTransition());

    expect(result.current).toEqual({ types: ['wrapped-card'] });
});

test('com movimento reduzido a navegação não tem transição', () => {
    stubReducedMotion(true);
    const { result } = dom.testing.renderHook(() => useCardTransition());

    expect(result.current).toBe(false);
});
