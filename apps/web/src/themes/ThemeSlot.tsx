import { createElement, type ComponentType } from 'react';

import type { SlotName, ThemeSlots } from '#/themes/types';

import { THEMES } from '#/themes';

type ThemeSlotProps<K extends SlotName> = { name: K; as?: 'div' | 'span' } & (Record<
    string,
    never
> extends ThemeSlots[K]
    ? { props?: ThemeSlots[K] }
    : { props: ThemeSlots[K] });

/**
 * Encaixe do app para conteúdo de tema. Renderiza o de todos os temas e o CSS de cada um
 * mostra só o do tema ativo, para o HTML do SSR não depender do tema escolhido.
 */
export function ThemeSlot<K extends SlotName>({
    name,
    props,
    as: Wrapper = 'div'
}: ThemeSlotProps<K>) {
    return THEMES.map((theme) => {
        const Slot: ComponentType<ThemeSlots[K]> | undefined = theme.slots?.[name];
        if (!Slot) return null;
        return (
            <Wrapper key={theme.id} className="theme-slot" data-theme-slot={theme.id}>
                {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion -- props casam com o slot */}
                {createElement(Slot, props as ThemeSlots[K])}
            </Wrapper>
        );
    });
}
