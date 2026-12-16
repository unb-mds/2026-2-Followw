import { ApiError } from '../queries/errors.ts';

export const studentDocuments = {
    'student-card': { label: 'Carteirinha estudantil', filename: 'carteirinha.pdf' },
    transcript: { label: 'Histórico acadêmico', filename: 'historico.pdf' }
} as const;

export type StudentDocument = keyof typeof studentDocuments;

export const printableReports = {
    'enrollment-certificate': { label: 'Atestado de matrícula' },
    grades: { label: 'Minhas notas' }
} as const;

export type PrintableReport = keyof typeof printableReports;

export const EMPTY_DOCUMENT_MESSAGE = 'O documento recebido está vazio.';

/** Mensagem da API quando o SIGAA recusa emitir um documento (ex.: perfil sem foto). */
export function documentRefusal(error: unknown): string | null {
    return error instanceof ApiError && error.status === 422 && typeof error.detail === 'string'
        ? error.detail
        : null;
}

export function documentErrorMessage(error: unknown): string {
    if (error instanceof ApiError && error.status === 429) {
        return 'Muitas solicitações em sequência. Aguarde um instante e tente novamente.';
    }
    return documentRefusal(error) ?? 'Não foi possível obter o documento. Tente novamente.';
}
