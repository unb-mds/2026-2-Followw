import { ApiError } from '../queries/errors.ts';

export const studentDocuments = {
    'student-card': { label: 'Carteirinha estudantil', filename: 'carteirinha.pdf' },
    transcript: { label: 'Histórico acadêmico', filename: 'historico.pdf' },
    'enrollment-certificate': {
        label: 'Atestado de matrícula',
        filename: 'atestado-de-matricula.pdf'
    },
    grades: { label: 'Minhas Notas', filename: 'minhas-notas.pdf' }
} as const;

export type StudentDocument = keyof typeof studentDocuments;

export const EMPTY_DOCUMENT_MESSAGE = 'O documento recebido está vazio.';

/** Mensagem da API quando o SIGAA recusa emitir um documento (ex.: perfil sem foto). */
export function documentRefusal(error: unknown): string | null {
    return error instanceof ApiError && error.status === 422 && typeof error.detail === 'string'
        ? error.detail
        : null;
}

/** Mensagem exibida quando a emissão ou o download de um documento falha. */
export function documentErrorMessage(error: unknown): string {
    const refusal = documentRefusal(error);
    if (refusal) return refusal;
    if (error instanceof ApiError) {
        if (error.status === 429) {
            return 'Muitas solicitações em sequência. Aguarde um instante e tente novamente.';
        }
        if (error.status === 503) {
            return typeof error.detail === 'string' && error.detail.trim()
                ? error.detail
                : 'Serviço de impressão indisponível no momento. Tente novamente em instantes.';
        }
    }
    return 'Não foi possível baixar o documento. Tente novamente.';
}
