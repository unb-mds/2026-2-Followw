import { previewPersona } from '@followw/core/lib/wrapped.ts';
import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';

import { PERSONAS, PERSONA_STYLES } from '#/components/wrapped/PersonaArt';
import { PersonaDeck } from '#/components/wrapped/PersonaDeck';

import { useDom } from '../../helpers/dom';

const dom = useDom();
beforeEach(() => {
    spyOn(Element.prototype, 'animate').mockImplementation(() => new window.Animation());
});
afterEach(() => {
    spyOn(Element.prototype, 'animate').mockRestore();
});
const foguete = previewPersona('foguete');
const multitarefas = previewPersona('multitarefas');
const lenda = previewPersona('sabado');

test('mostra a primeira personalidade desbloqueada com as duas setas', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, lenda]} selected="foguete" year={2026} />
    );

    expect(page.getByText(foguete.title)).toBeDefined();
    expect(page.getByText(foguete.description)).toBeDefined();
    expect(page.getByText(foguete.criterion)).toBeDefined();
    expect(page.getByLabelText('Personalidade anterior')).toBeDefined();
    expect(page.getByLabelText('Próxima personalidade')).toBeDefined();
    expect(page.container.querySelector('.persona-stack')?.hasAttribute('data-locked')).toBe(false);
});

test('mostra as duas palavras da marca juntas com pesos diferentes', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete]} selected="foguete" year={2026} />
    );
    const wrapped = page.getByText('wrapped', { selector: 'span.font-medium' });
    expect(wrapped.parentElement?.textContent).toBe('followw wrapped');
    expect(wrapped.closest('.font-black')).not.toBeNull();
});

test('avança para outra personalidade desbloqueada antes das bloqueadas', () => {
    const onSelect = mock();
    const page = dom.testing.render(
        <PersonaDeck
            unlocked={[foguete, lenda]}
            selected="foguete"
            year={2026}
            onSelect={onSelect}
        />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Próxima personalidade'));
    expect(page.getByText(lenda.title)).toBeDefined();
    expect(page.queryByText('Não desbloqueado')).toBeNull();
    expect(onSelect).toHaveBeenCalledWith('sabado');
});

test('mostra o cadeado e informa quando a carta à frente está bloqueada', () => {
    const onSelect = mock();
    const page = dom.testing.render(
        <PersonaDeck
            unlocked={[foguete, multitarefas]}
            selected="multitarefas"
            year={2026}
            onSelect={onSelect}
        />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Próxima personalidade'));
    const majestade = previewPersona('majestade_ss');
    expect(page.getByText(majestade.title)).toBeDefined();
    expect(page.getByText(majestade.criterion)).toBeDefined();
    expect(page.queryByText(majestade.description)).toBeNull();
    expect(page.getByText('Não desbloqueado')).toBeDefined();
    expect(page.container.querySelector('.persona-stack[data-locked="true"]')).not.toBeNull();
    expect(onSelect).toHaveBeenCalledWith('majestade_ss');
});

test('volta à primeira personalidade desbloqueada pela seta anterior', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, multitarefas]} selected="multitarefas" year={2026} />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Personalidade anterior'));
    expect(page.getByText(foguete.title)).toBeDefined();
});

test('a seta anterior na primeira carta vai para a última do carrossel', () => {
    const onSelect = mock();
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete]} selected="foguete" year={2026} onSelect={onSelect} />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Personalidade anterior'));
    expect(page.getByText(previewPersona('constante').title)).toBeDefined();
    expect(onSelect).toHaveBeenCalledWith('constante');
});

test('a seta próxima na última carta volta para a primeira do carrossel', () => {
    const onSelect = mock();
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete]} selected="constante" year={2026} onSelect={onSelect} />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Próxima personalidade'));
    expect(page.getByText(foguete.title)).toBeDefined();
    expect(onSelect).toHaveBeenCalledWith('foguete');
});

test('mostra a primeira conquista atualizada se o usuário ainda não navegou', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[multitarefas]} selected="multitarefas" year={2026} />
    );
    page.rerender(
        <PersonaDeck unlocked={[foguete, multitarefas]} selected="foguete" year={2026} />
    );

    expect(page.getByText(foguete.title)).toBeDefined();
});

test.each([
    [lenda, 'silver'],
    [previewPersona('constante'), 'bronze']
] as const)('aplica o metal na carta e nas cartas de fundo', (card, material) => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[card]} selected={card.key} year={2026} />
    );

    expect(
        page.container.querySelector(`.persona-backs[data-material="${material}"]`)
    ).not.toBeNull();
    expect(
        page.container.querySelector(`.persona-foil[data-material="${material}"]`)
    ).not.toBeNull();
});

test('ao trocar de carta, as cartas de fundo antigas ficam até a nova aparecer', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, lenda]} selected="foguete" year={2026} />
    );

    dom.testing.fireEvent.click(page.getByLabelText('Próxima personalidade'));
    const backs = [...page.container.querySelectorAll('.persona-backs')];

    expect(backs.map((back) => back.getAttribute('data-material'))).toEqual([
        PERSONA_STYLES.foguete.cardToken,
        PERSONA_STYLES.sabado.cardToken
    ]);
});

test('Quase Lá fica logo depois de Lenda do Sábado no carrossel', () => {
    expect(PERSONAS[PERSONAS.indexOf('sabado') + 1]).toBe('quase_la');
});

function swipe(page: ReturnType<typeof dom.testing.render>, dx: number, release = true) {
    const target = page.container.querySelector('.persona-stack > .z-10');
    if (!(target instanceof HTMLElement)) throw new Error('carta não encontrada');
    target.setPointerCapture = () => {};
    const { fireEvent } = dom.testing;
    fireEvent.pointerDown(target, {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: 200,
        clientY: 0
    });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 200 + dx, clientY: 0 });
    if (release) fireEvent.pointerUp(target, { pointerId: 1, clientX: 200 + dx, clientY: 0 });
    return target;
}

test('o arrasto segue o dedo além do antigo limite de 140px', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, lenda]} selected="foguete" year={2026} />
    );

    expect(swipe(page, -260, false).style.transform).toContain('translateX(-260px)');
});

test('arrastar pouco volta a carta para o lugar e arrastar o bastante troca de carta', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, lenda]} selected="foguete" year={2026} />
    );

    expect(swipe(page, -20).style.transform).toContain('translateX(0px)');
    expect(page.getByText(foguete.description)).toBeDefined();

    swipe(page, -300);
    expect(page.getByText(lenda.description)).toBeDefined();
});

test('ao trocar de carta, o nó da carta anterior continua montado para sair sem remontar', () => {
    const page = dom.testing.render(
        <PersonaDeck unlocked={[foguete, lenda]} selected="foguete" year={2026} />
    );
    const previousCard = page.container.querySelector('.persona-foil');
    expect(previousCard).not.toBeNull();

    swipe(page, -300);

    const cards = [...page.container.querySelectorAll('.persona-foil')];
    expect(cards).toContain(previousCard!);
    expect(cards).toHaveLength(2);
});
