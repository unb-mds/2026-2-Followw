import { useRouter } from 'expo-router';
import { ChevronRight, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export function DeleteAccountLink() {
    const router = useRouter();
    return (
        <View className="gap-3">
            <Text role="heading" aria-level={2} className="text-lg font-semibold">
                Seus dados
            </Text>
            <View className="overflow-hidden rounded-2xl border border-border bg-card">
                <Button
                    variant="ghost"
                    accessibilityRole="link"
                    className="h-auto min-h-14 w-full justify-start gap-3 rounded-none p-4 active:bg-destructive/10"
                    onPress={() => router.push('/excluir-conta')}
                >
                    <Icon as={Trash2} className="size-5 shrink-0 text-destructive" />
                    <Text className="flex-1 text-left font-normal text-destructive">
                        Excluir meus dados
                    </Text>
                    <Icon as={ChevronRight} className="size-4 text-destructive" />
                </Button>
            </View>
        </View>
    );
}
