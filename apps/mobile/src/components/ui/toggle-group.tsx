import { Icon } from '@/components/ui/icon';
import { TextClassContext } from '@/components/ui/text';
import { toggleTextVariants, toggleVariants } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import * as ToggleGroupPrimitive from '@rn-primitives/toggle-group';
import type { VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { Platform } from 'react-native';

type ToggleGroupContextValue = VariantProps<typeof toggleVariants> & { spacing: number };

const ToggleGroupContext = React.createContext<ToggleGroupContextValue | null>(null);

function ToggleGroup({
  className,
  variant,
  size,
  spacing = 2,
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & { spacing?: number }) {
  return (
    <ToggleGroupPrimitive.Root
      style={spacing > 0 ? { gap: spacing * 4 } : undefined}
      className={cn(
        'flex flex-row items-center rounded-lg shadow-none',
        Platform.select({ web: 'w-fit' }),
        className
      )}
      {...props}>
      <ToggleGroupContext.Provider value={{ variant, size, spacing }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

function useToggleGroupContext() {
  const context = React.useContext(ToggleGroupContext);
  if (context === null) {
    throw new Error(
      'ToggleGroup compound components cannot be rendered outside the ToggleGroup component'
    );
  }
  return context;
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  isFirst,
  isLast,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants> & {
    isFirst?: boolean;
    isLast?: boolean;
  }) {
  const context = useToggleGroupContext();
  const { value } = ToggleGroupPrimitive.useRootContext();
  const resolvedVariant = context.variant || variant;
  const resolvedSize = context.size || size;
  const joined = context.spacing === 0;
  const selected = ToggleGroupPrimitive.utils.getIsSelected(value, props.value);

  return (
    <TextClassContext.Provider
      value={cn(
        toggleTextVariants({ size: resolvedSize }),
        !selected && Platform.select({ web: 'group-hover:text-muted-foreground' })
      )}>
      <ToggleGroupPrimitive.Item
        className={cn(
          toggleVariants({ variant: resolvedVariant, size: resolvedSize }),
          props.disabled && 'opacity-50',
          selected && 'bg-muted',
          'min-w-0 shrink-0 shadow-none',
          joined && 'rounded-none',
          joined && isFirst && (resolvedSize === 'sm' ? 'rounded-l-md' : 'rounded-l-lg'),
          joined && isLast && (resolvedSize === 'sm' ? 'rounded-r-md' : 'rounded-r-lg'),
          joined && resolvedVariant === 'outline' && !isFirst && 'border-l-0',
          Platform.select({
            web: 'flex-1 focus:z-10 focus-visible:z-10',
          }),
          className
        )}
        {...props}>
        {children}
      </ToggleGroupPrimitive.Item>
    </TextClassContext.Provider>
  );
}

function ToggleGroupIcon({ className, ...props }: React.ComponentProps<typeof Icon>) {
  const context = React.useContext(ToggleGroupContext);
  const textClass = React.useContext(TextClassContext);
  return (
    <Icon
      className={cn(context?.size === 'sm' ? 'size-3.5' : 'size-4', 'shrink-0', textClass, className)}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupIcon, ToggleGroupItem };
