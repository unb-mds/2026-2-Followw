import { useRouter } from 'expo-router';
import { ChevronRight, ClipboardList } from 'lucide-react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export function EvaluationLink() {
    const router = useRouter();
    return (
        <Button
            variant="outline"
            accessibilityRole="link"
            className="h-auto min-h-12 w-full justify-start gap-3 px-4 py-2"
            onPress={() => router.push('/avaliacao-institucional')}
        >
            <Icon as={ClipboardList} className="size-5 text-primary" />
            <Text className="flex-1 text-left">Avaliação institucional</Text>
            <Icon as={ChevronRight} className="size-4 text-muted-foreground" />
        </Button>
    );
}
