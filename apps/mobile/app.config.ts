import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
    name: 'Followw',
    slug: 'followw',
    owner: 'eliabexp',
    scheme: 'followw',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    userInterfaceStyle: 'automatic',
    ios: {
        bundleIdentifier: 'com.followw.app',
        supportsTablet: true
    },
    android: {
        package: 'com.followw.app',
        adaptiveIcon: {
            backgroundColor: '#171717',
            foregroundImage: './assets/images/adaptive-icon.png'
        },
        predictiveBackGestureEnabled: true
    },
    web: {
        output: 'single',
        favicon: './assets/images/favicon.png'
    },
    plugins: [
        'expo-router',
        'expo-secure-store',
        'expo-localization',
        'expo-sharing',
        [
            'expo-image-picker',
            {
                photosPermission:
                    'O Followw acessa suas fotos para trocar a foto de perfil no SIGAA.',
                cameraPermission: false,
                microphonePermission: false
            }
        ],
        [
            'expo-splash-screen',
            {
                backgroundColor: '#ffffff',
                image: './assets/images/splash-icon.png',
                imageWidth: 120,
                dark: { backgroundColor: '#0a0a0a' }
            }
        ]
    ],
    extra: {
        eas: { projectId: '2e221aa9-bdf9-41c7-af32-73938c3555d9' }
    },
    experiments: {
        typedRoutes: true,
        reactCompiler: true
    }
};

export default config;
