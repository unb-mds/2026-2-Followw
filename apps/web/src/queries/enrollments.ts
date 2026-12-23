import { apiClient } from '@followw/core/queries/client.ts';
import { useMutation } from '@tanstack/react-query';

import { requireDocument } from '#/queries/documents';

/** O comprovante em HTML, para o `PrintPreview`. */
export function useEnrollmentReceipt() {
    return useMutation({
        mutationKey: ['enrollment-receipt'],
        gcTime: 0,
        retry: false,
        mutationFn: async () => {
            const { data } = await apiClient.POST('/me/enrollments/receipt', { parseAs: 'blob' });
            return requireDocument(data);
        }
    });
}
