import type { CatalogSubject } from '@followw/core/queries/subjects.ts';

import { reasonLabel } from '@followw/core/queries/recommendations.ts';
import { Check, CircleHelp } from 'lucide-react-native';
import { View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export function RecommendationReasons({ subject }: { subject: CatalogSubject }) {
    const reasons = subject.recommendation?.reasons ?? [];
    return (
        <View accessibilityLabel="Critérios atendidos" className="gap-2">
            {reasons.map((reason) => (
                <View key={reason.code} className="flex-row items-center gap-2">
                    <Badge className="size-5 rounded-full bg-primary/10 p-0">
                        <Icon as={Check} className="size-3 text-primary" />
                    </Badge>
                    <Text className="flex-1 text-sm">{reasonLabel(reason)}</Text>
                </View>
            ))}
            {reasons.length === 0 && (
                <Text className="text-sm">
                    Atende aos critérios para cursar, sem bônus de prioridade.
                </Text>
            )}
        </View>
    );
}

function WhyDialog({ subject }: { subject: CatalogSubject }) {
    return (
        <View className="gap-3 border-t border-border p-3">
            <Dialog>
                <DialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="self-start">
                        <Icon as={CircleHelp} className="size-4" />
                        <Text>Por que esta matéria?</Text>
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-left">Por que esta matéria?</DialogTitle>
                        <DialogDescription className="text-left">{subject.name}</DialogDescription>
                    </DialogHeader>
                    <RecommendationReasons subject={subject} />
                </DialogContent>
            </Dialog>
        </View>
    );
}

export const recommendationWhy = (subject: CatalogSubject) => <WhyDialog subject={subject} />;
