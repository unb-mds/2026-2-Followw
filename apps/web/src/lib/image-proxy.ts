/** Imagem de outra origem pela rota `/imagem`, para o canvas poder exportá-la. */
export const proxiedImage = (src: string) =>
    /^https?:\/\//i.test(src) ? `/imagem?${new URLSearchParams({ url: src })}` : src;
