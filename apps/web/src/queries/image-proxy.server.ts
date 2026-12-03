// mesmo nome de api/cookies.py
const SESSION_COOKIE = 'refresh_token';
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

// IPv4 privado, loopback, link-local e "esta rede"
const PRIVATE_IPV4 = /^(0|10|127)\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^192\.168\./;

/** Hosts da rede interna do servidor, que o proxy nunca consulta. */
export function isPrivateHost(hostname: string) {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
        host === 'localhost' ||
        /\.(localhost|local|internal)$/.test(host) ||
        PRIVATE_IPV4.test(host) ||
        host === '::1' ||
        host === '::' ||
        /^(fc|fd|fe8|fe9|fea|feb)[0-9a-f]*:/.test(host) ||
        host.startsWith('::ffff:')
    );
}

function publicUrl(value: string | null | undefined, base?: URL) {
    if (!value) return null;
    try {
        const url = new URL(value, base);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        return isPrivateHost(url.hostname) ? null : url;
    } catch {
        return null;
    }
}

const failure = (status: number, message: string) =>
    new Response(message, { status, headers: { 'cache-control': 'no-store' } });

/** Imagem de qualquer origem pública servida pela mesma origem, para o canvas poder lê-la. */
export async function imageProxyResponse(request: Request) {
    if (!request.headers.get('cookie')?.includes(`${SESSION_COOKIE}=`)) {
        return failure(401, 'Entre no Followw para carregar a imagem.');
    }
    let url = publicUrl(new URL(request.url).searchParams.get('url'));
    if (!url) return failure(400, 'Endereço de imagem inválido.');

    // redirecionamentos seguidos à mão: cada destino passa pela mesma checagem
    let response: Response | undefined;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- cada salto depende do anterior
        response = await globalThis
            .fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) })
            .catch(() => undefined);
        if (!response || response.status < 300 || response.status >= 400) break;
        const next = publicUrl(response.headers.get('location'), url);
        if (!next) return failure(400, 'Endereço de imagem inválido.');
        url = next;
    }

    const type = response?.headers.get('content-type') ?? '';
    if (!response?.ok) return failure(502, 'A imagem não respondeu.');
    if (!type.startsWith('image/')) return failure(415, 'O endereço não é uma imagem.');
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
        return failure(413, 'Imagem grande demais.');
    }
    const body = await response.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return failure(413, 'Imagem grande demais.');

    return new Response(body, {
        headers: {
            'content-type': type,
            'cache-control': 'private, max-age=86400',
            'x-content-type-options': 'nosniff',
            // um SVG aberto direto não roda script na origem do Followw
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        }
    });
}
