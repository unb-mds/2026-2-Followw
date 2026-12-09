export const EMAILS = {
    contact: 'contato@followw.app',
    developers: 'developers@followw.app'
} as const;

export const mailto = (email: string) => `mailto:${email}`;
