import { EMPTY_DOCUMENT_MESSAGE } from '@followw/core/lib/documents.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { useMutation } from '@tanstack/react-query';

import { saveFile } from '#/lib/download';

export function useDownloadEnrollmentReceipt() {
    return useMutation({
        mutationKey: ['download-enrollment-receipt'],
        gcTime: 0,
        retry: false,
        mutationFn: async () => {
            const { data } = await apiClient.POST('/me/enrollments/receipt', { parseAs: 'blob' });
            if (!data || data.size === 0) throw new Error(EMPTY_DOCUMENT_MESSAGE);
            saveFile(data, 'comprovante-matricula.pdf');
        }
    });
}
