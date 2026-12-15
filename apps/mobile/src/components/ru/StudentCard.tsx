import type { RestaurantCredentials } from '@followw/core/queries/restaurant-account.ts';

import { cardIsExpired } from '@followw/core/lib/restaurant.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { formatCardValidity } from '@followw/core/queries/restaurant-account.ts';
import { useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Text } from '@/components/ui/text';

/** QR da carteirinha: fundo branco fixo para leitura em qualquer tema. */
export function StudentCard({ credentials }: { credentials: RestaurantCredentials }) {
    // mesma proporção da tela que o QR ocupa no web
    const { width } = useWindowDimensions();
    const qrSize = Math.min(200, Math.round(width * 0.52));
    const expired = cardIsExpired(credentials.valid_until, nowInBrasilia().date);
    return (
        <View className="my-4 items-center">
            {expired ? (
                <Text className="text-center text-sm font-semibold text-destructive">
                    Carteirinha vencida. Atualize para consultar uma nova carteirinha no SIGAA.
                </Text>
            ) : (
                <View
                    accessibilityLabel="QR code da carteirinha estudantil"
                    className="rounded-2xl bg-white p-5"
                >
                    <QRCode
                        value={credentials.token}
                        size={qrSize}
                        ecl="M"
                        color="#000000"
                        backgroundColor="#ffffff"
                    />
                </View>
            )}
            <Text className="mt-2 text-center text-xs font-bold text-muted-foreground tabular-nums">
                Validade: {formatCardValidity(credentials.valid_until)}
            </Text>
        </View>
    );
}
