import logo from '#/assets/followw.svg?raw';
import { cn } from '#/lib/shadcn';
import { ThemeSlot } from '#/themes/ThemeSlot';

const src = `data:image/svg+xml,${encodeURIComponent(logo)}`;

interface FollowwLogoProps {
    className?: string;
}

export const FollowwLogo: React.FC<FollowwLogoProps> = ({ className = 'size-16' }) => (
    <span className={cn('relative inline-block shrink-0', className)}>
        <img src={src} alt="Logo Followw" className="size-full object-contain" />
        <ThemeSlot name="logo-accessory" />
    </span>
);
