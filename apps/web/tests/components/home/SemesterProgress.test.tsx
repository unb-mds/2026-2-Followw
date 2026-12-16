import { expect, test } from 'bun:test';

import { SemesterProgress } from '#/components/home/SemesterProgress';

import { useDom } from '../../helpers/dom';

const dom = useDom();

test('preenche o fundo do card conforme o progresso e anuncia a porcentagem', async () => {
    const view = dom.testing.render(
        <SemesterProgress percent={25} remaining={90} countdownLabel="até o fim das aulas" />
    );
    const progress = view.getByRole('progressbar', { name: 'Progresso do período de aulas' });
    const fill = view.container.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(progress.getAttribute('max')).toBe('100');
    expect(progress.getAttribute('value')).toBe('25');
    expect(fill?.style.transform).toBe('scaleX(0.25)');

    view.rerender(
        <SemesterProgress percent={100} remaining={0} countdownLabel="Último dia de aulas" />
    );
    expect(progress.getAttribute('value')).toBe('100');
    await dom.testing.waitFor(() => expect(fill?.style.transform).toBe('scaleX(1)'));
});

test('omite o botão de repetir animação com progresso zero ou movimento reduzido', () => {
    const replayName = 'Repetir animação do progresso';
    const zero = dom.testing.render(
        <SemesterProgress percent={0} remaining={90} countdownLabel="até o fim das aulas" />
    );
    dom.testing.fireEvent.click(
        zero.getByRole('button', { name: 'Mostrar porcentagem do período de aulas' })
    );
    expect(zero.queryByRole('button', { name: replayName })).toBeNull();
    zero.unmount();

    const original = window.matchMedia;
    window.matchMedia = (query: string) => {
        const media = original.call(window, query);
        if (query === '(prefers-reduced-motion: reduce)')
            Object.defineProperty(media, 'matches', { get: () => true });
        return media;
    };
    try {
        const reduced = dom.testing.render(
            <SemesterProgress percent={50} remaining={45} countdownLabel="até o fim das aulas" />
        );
        dom.testing.fireEvent.click(
            reduced.getByRole('button', { name: 'Mostrar porcentagem do período de aulas' })
        );
        expect(reduced.queryByRole('button', { name: replayName })).toBeNull();
    } finally {
        window.matchMedia = original;
    }
});

test('renderiza apenas a contagem sem barra ou botão de porcentagem quando fora das aulas', () => {
    const view = dom.testing.render(
        <SemesterProgress remaining={26} countdownLabel="até o início das aulas de verão" />
    );
    expect(view.getByRole('heading', { name: '26 dias' })).toBeTruthy();
    expect(view.getByText('até o início das aulas de verão')).toBeTruthy();
    expect(view.queryByRole('progressbar')).toBeNull();
    expect(view.queryByRole('button')).toBeNull();
});
