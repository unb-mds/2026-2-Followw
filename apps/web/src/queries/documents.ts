import {
    EMPTY_DOCUMENT_MESSAGE,
    studentDocuments,
    type StudentDocument
} from '@followw/core/lib/documents.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { useMutation } from '@tanstack/react-query';

import { saveFile } from '#/lib/download';

/** O corpo de um documento, que o SIGAA às vezes devolve vazio. */
export function requireDocument(data: Blob | undefined): Blob {
    if (!data?.size) throw new Error(EMPTY_DOCUMENT_MESSAGE);
    return data;
}

export async function getDocumentDownload(document: StudentDocument) {
    const { data } = await apiClient.POST(`/me/${document}`, { parseAs: 'blob' });
    return { blob: requireDocument(data), filename: studentDocuments[document].filename };
}

export function useDownloadDocument() {
    return useMutation({
        mutationKey: ['download-document'],
        gcTime: 0,
        retry: false,
        mutationFn: async (document: StudentDocument) => {
            const file = await getDocumentDownload(document);
            const item = studentDocuments[document];
            if ('preview' in item) return { ...file, label: item.label };
            saveFile(file.blob, file.filename);
            return null;
        }
    });
}
