import { meQueryOptions } from '@followw/core/queries/me.ts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BackHeader } from '@/components/HeaderBar';
import { CardSkeleton, LoadingSkeleton } from '@/components/LoadingSkeleton';
import { Screen } from '@/components/Screen';
import { DeleteAccountForm } from '@/components/settings/DeleteAccountForm';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

const BODY = 'text-sm leading-6 text-muted-foreground';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <View className="gap-3">
            <Text role="heading" aria-level={2} className="text-lg font-semibold">
                {title}
            </Text>
            {children}
        </View>
    );
}

function Item({ children }: { children: string }) {
    return (
        <View className="flex-row gap-2 pl-2">
            <Text className={BODY}>•</Text>
            <Text className={cn(BODY, 'flex-1')}>{children}</Text>
        </View>
    );
}

export default function DeleteAccountScreen() {
    const router = useRouter();
    const [deleted, setDeleted] = useState(false);

    if (deleted)
        return (
            <Screen fullscreen header={<BackHeader to="/" title="Exclusão concluída" />}>
                <View className="gap-4 rounded-2xl border border-border bg-card p-5">
                    <Text className={BODY}>
                        Seus dados acadêmicos e preferências foram apagados do Followw e você foi
                        desconectado.
                    </Text>
                    <Button
                        variant="outline"
                        className="self-start"
                        onPress={() => router.replace('/')}
                    >
                        <Text>Voltar ao início</Text>
                    </Button>
                </View>
            </Screen>
        );

    return (
        <Screen fullscreen header={<BackHeader to="/configuracoes" title="Excluir meus dados" />}>
            <View className="gap-8">
                <Text className="text-muted-foreground">
                    Apague seus dados acadêmicos e preferências do Followw. Isso não afeta sua conta
                    do SIGAA.
                </Text>
                <Section title="O que será apagado">
                    <View className="gap-2">
                        <Item>
                            IRA, MP, progresso, vínculo com a matriz e histórico de disciplinas.
                        </Item>
                        <Item>
                            Menções, frequência, marcações de presença, biografia e preferências.
                        </Item>
                        <Item>Grade planejada, simulações e dados offline deste aparelho.</Item>
                    </View>
                </Section>
                <Section title="O que será mantido">
                    <Text className={BODY}>
                        Nome, matrícula, foto, e-mail, curso e participação nas turmas, mesmo que
                        tenham sido obtidos pelo seu login ou por colegas. Aulas, postagens,
                        materiais e estatísticas coletivas também permanecem.
                    </Text>
                </Section>
                <Section title="O que acontece depois">
                    <Text className={BODY}>
                        Você será desconectado deste aparelho. Se entrar no Followw novamente, seus
                        dados acadêmicos voltarão a ser salvos.
                    </Text>
                    <Text className={BODY}>
                        Cópias em outros dispositivos, arquivos baixados, registros técnicos,
                        métricas e backups não são removidos.
                    </Text>
                </Section>
                <DeletionPanel onDeleted={() => setDeleted(true)} />
            </View>
        </Screen>
    );
}

function DeletionPanel({ onDeleted }: { onDeleted: () => void }) {
    const router = useRouter();
    const { data: user, isPending } = useQuery(meQueryOptions);

    if (isPending)
        return (
            <LoadingSkeleton label="Verificando sua sessão">
                <CardSkeleton />
            </LoadingSkeleton>
        );
    if (user) return <DeleteAccountForm user={user} onDeleted={onDeleted} />;

    return (
        <View className="gap-4 rounded-2xl border border-border bg-card p-5">
            <Text role="heading" aria-level={2} className="font-semibold">
                Você não está conectado
            </Text>
            <Text className={BODY}>
                Entre com o SIGAA para continuar. Se você nunca entrou no Followw, não há dados
                obtidos pelo seu login para apagar.
            </Text>
            <Button
                className="self-start"
                onPress={() =>
                    router.push({ pathname: '/login', params: { returnTo: '/excluir-conta' } })
                }
            >
                <Text>Entrar para excluir meus dados</Text>
            </Button>
        </View>
    );
}
