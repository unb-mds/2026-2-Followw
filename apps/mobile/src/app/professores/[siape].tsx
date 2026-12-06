import { titleCase } from '@followw/core/lib/profile.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { professorQueryOptions } from '@followw/core/queries/professors.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { View } from 'react-native';

import { BackHeader } from '@/components/HeaderBar';
import { PageState } from '@/components/PageState';
import { ProfessorDetailsSection } from '@/components/professor/ProfessorDetailsSection';
import { ProfessorHeader } from '@/components/professor/ProfessorHeader';
import { QueryState } from '@/components/QueryState';
import { Screen } from '@/components/Screen';
import { ShareButton } from '@/components/ShareButton';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

// mesmo padrão do `Path` da API; fora dele o docente não existe
function parseSiape(value: string | undefined): string | null {
    return value && /^[0-9]{1,8}$/.test(value) ? value : null;
}

export default function ProfessorScreen() {
    const { siape: param } = useLocalSearchParams<{ siape: string }>();
    const siape = parseSiape(param);
    const query = useQuery({ ...professorQueryOptions(siape ?? ''), enabled: siape !== null });
    const notFound = siape === null || (query.error instanceof ApiError && query.error.isNotFound);
    const professor = query.data;

    return (
        <Screen
            fullscreen
            header={
                <BackHeader
                    to="/buscar"
                    title="Docente"
                    ariaLabel="Voltar para busca"
                    actions={
                        professor && (
                            <ShareButton
                                title={titleCase(professor.name)}
                                path={`/professores/${professor.siape}`}
                            />
                        )
                    }
                />
            }
            onRefreshData={(queryClient) =>
                siape === null
                    ? Promise.resolve()
                    : refreshQuery(queryClient, professorQueryOptions(siape))
            }
        >
            {notFound ? (
                <PageState
                    icon={SearchX}
                    title="Docente não encontrado"
                    message="Não existe um docente com esse SIAPE."
                />
            ) : (
                <QueryState
                    query={query}
                    loading="Carregando docente..."
                    error="Não foi possível carregar o docente."
                    stale="Não foi possível atualizar o docente."
                >
                    {(data) => (
                        <View className="gap-5 pb-8">
                            <ProfessorHeader professor={data} />
                            <ProfessorDetailsSection professor={data} />
                        </View>
                    )}
                </QueryState>
            )}
        </Screen>
    );
}
