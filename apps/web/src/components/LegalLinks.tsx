import { Link } from '@tanstack/react-router';

export function LegalLinks() {
    return (
        <nav
            aria-label="Privacidade e termos"
            className="flex justify-center gap-6 text-center text-sm text-muted-foreground"
        >
            <Link
                to="/privacidade"
                hash="politica-de-privacidade"
                className="block underline underline-offset-4 hover:text-foreground"
            >
                Política de privacidade
            </Link>
            <Link
                to="/privacidade"
                hash="termos-de-uso"
                className="block underline underline-offset-4 hover:text-foreground"
            >
                Termos de uso
            </Link>
        </nav>
    );
}
