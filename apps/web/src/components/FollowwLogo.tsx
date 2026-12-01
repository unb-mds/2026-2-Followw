import logo from '#/assets/followw.svg?raw';
import { SantaHat } from '#/components/christmas/SantaHat';
import { cn } from '#/lib/shadcn';

const src = `data:image/svg+xml,${encodeURIComponent(logo)}`;

interface FollowwLogoProps {
    className?: string;
}

export const FollowwLogo: React.FC<FollowwLogoProps> = ({ className = 'size-16' }) => (
    <span className={cn('relative inline-block shrink-0', className)}>
        <img src={src} alt="Logo Followw" className="size-full object-contain" />
        <SantaHat className="absolute -top-1 -right-2 w-1/2 rotate-12" />
    </span>
);
