import { apiClient } from '@followw/core/queries/client.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import {
    statementQueryOptions,
    type RestaurantStatement
} from '@followw/core/queries/restaurant-account.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { saveFile } from '#/lib/download';
import { buildExportFilename, readDeviceExportData } from '#/lib/export-data';
import { meQueryOptions } from '#/queries/me';

export function useExportAccountData() {
    const client = useQueryClient();
    return useMutation({
        mutationKey: ['export-account-data'],
        gcTime: 0,
        retry: false,
        mutationFn: async () => {
            const { data } = await apiClient.GET('/me/data');
            if (!data) throw new Error('Resposta vazia ao exportar os dados.');
            const { registration } = data.profile;
            const statement = registration
                ? client.getQueryData<RestaurantStatement>(
                      statementQueryOptions(registration).queryKey
                  )
                : null;
            const evaluations =
                registration &&
                client.getQueryData(meQueryOptions.queryKey)?.registration === registration
                    ? client.getQueryData(evaluationsQueryOptions.queryKey)
                    : null;
            const device = {
                ...readDeviceExportData(),
                ru_statement: statement ?? null,
                institutional_evaluations: evaluations ?? null
            };
            const blob = new Blob([JSON.stringify({ ...data, device }, null, 2)], {
                type: 'application/json;charset=utf-8'
            });
            saveFile(blob, buildExportFilename(registration, data.exported_at));
        }
    });
}
