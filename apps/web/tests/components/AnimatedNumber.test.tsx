import { expect, jest, test } from 'bun:test';

import { AnimatedNumber } from '#/components/AnimatedNumber';

import { useDom } from '../helpers/dom';

const dom = useDom();

test('contador continua funcionando após desmontar uma animação e restaurar o relógio simulado', async () => {
    jest.useFakeTimers();
    try {
        const previous = dom.testing.render(<AnimatedNumber value={12} />);
        previous.unmount();
    } finally {
        await dom.testing.act(() => jest.runOnlyPendingTimers());
        jest.useRealTimers();
    }
    const page = dom.testing.render(<AnimatedNumber value={37} />);
    expect(await page.findByText('37')).toBeTruthy();
    page.rerender(<AnimatedNumber value={42} />);
    expect(await page.findByText('42')).toBeTruthy();
});
