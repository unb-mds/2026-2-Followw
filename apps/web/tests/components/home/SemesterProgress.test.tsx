import { expect, test } from 'bun:test';

import { SemesterProgress } from '#/components/home/SemesterProgress';

import { useDom } from '../../helpers/dom';

const dom = useDom();

test('mede o card e adapta o contorno ao redimensionar sem medir o próprio desenho', () => {
    const OriginalObserver = globalThis.ResizeObserver;
    let observed: Element | undefined;
    let notify: (() => void) | undefined;
    globalThis.ResizeObserver = class extends OriginalObserver {
        constructor(callback: ResizeObserverCallback) {
            super(callback);
            notify = () => callback([], this);
        }
        override observe(target: Element) {
            observed = target;
        }
    };
    try {
        const view = dom.testing.render(
            <div data-testid="card">
                <SemesterProgress value={90} />
            </div>
        );
        const card = view.getByTestId('card');
        let width = 200;
        Object.defineProperties(card, {
            clientWidth: { get: () => width },
            clientHeight: { get: () => 128 }
        });
        expect(observed).toBe(card);
        dom.testing.act(() => notify?.());
        const outline = () => card.querySelector('path')!.getAttribute('d');
        expect(outline()).toContain('192 108');
        width = 320;
        dom.testing.act(() => notify?.());
        expect(outline()).toContain('312 108');
        expect(view.getByRole('progressbar').getAttribute('value')).toBe('90');
    } finally {
        dom.testing.cleanup();
        globalThis.ResizeObserver = OriginalObserver;
    }
});
