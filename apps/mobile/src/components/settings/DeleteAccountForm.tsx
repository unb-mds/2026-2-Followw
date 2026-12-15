import type { UserProfile } from '@followw/core/queries/me.ts';

import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { useState } from 'react';
import { View } from 'react-native';

import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { useDeleteAccountData } from '@/queries/auth';

export function DeleteAccountForm({
    user,
    onDeleted
}: {
    user: Pick<UserProfile, 'name' | 'registration'>;
    onDeleted: () => void;
}) {
    const online = useOnline();
    const [acknowledged, setAcknowledged] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const deletion = useDeleteAccountData(onDeleted);

    return (
        <View className="gap-3">
            <Text role="heading" aria-level={2} className="text-lg font-semibold">
                Confirmar exclusão
            </Text>
            <View className="gap-3 overflow-hidden rounded-2xl border border-foreground/8 bg-card p-4 shadow-card">
                <Text className="text-sm text-muted-foreground">
                    {user.name ? `${user.name} · ` : ''}Matrícula {user.registration}
                </Text>
                <View className="gap-2 rounded-xl bg-destructive/10 p-4">
                    <Text className="text-sm font-semibold">Aplicativos</Text>
                    <Text className="text-sm">
                        Se você tiver aplicativos conectados ao Followw, pode perder o acesso a
                        eles. Os aplicativos criados por você serão removidos e deixarão de
                        funcionar para todos os usuários.
                    </Text>
                </View>
                <View className="min-h-10 flex-row items-center gap-3">
                    <Checkbox
                        id="acknowledge-deletion"
                        checked={acknowledged}
                        onCheckedChange={setAcknowledged}
                        disabled={deletion.isPending}
                    />
                    <Label
                        nativeID="acknowledge-deletion"
                        className="min-h-10 flex-1 text-sm leading-6"
                        onPress={() => !deletion.isPending && setAcknowledged(!acknowledged)}
                    >
                        Entendi o que será apagado e o que será mantido.
                    </Label>
                </View>
                {!online && (
                    <Text role="status" className="text-sm text-muted-foreground">
                        {OFFLINE_MESSAGE}
                    </Text>
                )}
                <Button
                    variant="destructive"
                    disabled={!online || !acknowledged || deletion.isPending}
                    onPress={() => {
                        deletion.reset();
                        setConfirming(true);
                    }}
                >
                    <Text>Excluir meus dados</Text>
                </Button>
            </View>
            <AlertDialog
                open={confirming}
                onOpenChange={(open) => {
                    if (!deletion.isPending) setConfirming(open);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir seus dados do Followw?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Suas marcações e preferências serão perdidas e você será desconectado.
                            Seus dados no SIGAA continuarão intactos.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {deletion.isError && (
                        <Text role="alert" className="text-sm text-destructive">
                            Não foi possível concluir a exclusão. Tente novamente.
                        </Text>
                    )}
                    {!online && (
                        <Text role="status" className="text-sm text-muted-foreground">
                            {OFFLINE_MESSAGE}
                        </Text>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deletion.isPending}>
                            <Text>Cancelar</Text>
                        </AlertDialogCancel>
                        <Button
                            variant="destructive"
                            disabled={!online || deletion.isPending}
                            onPress={() => {
                                if (!deletion.isPending && online && acknowledged)
                                    deletion.mutate({});
                            }}
                        >
                            <Text>{deletion.isPending ? 'Excluindo…' : 'Confirmar exclusão'}</Text>
                        </Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </View>
    );
}
