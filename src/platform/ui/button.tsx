import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

const button = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none select-none [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent hover:bg-accent-hover rounded-full",
        /** High-contrast pill (X "Post" style inverted): black on light, white on dark */
        strong: "bg-fg text-bg hover:opacity-90 rounded-full",
        secondary: "border border-line text-fg hover:bg-hover rounded-full bg-transparent",
        tinted: "bg-accent-soft text-accent hover:bg-accent/20 rounded-full",
        plain: "text-accent hover:underline underline-offset-4 rounded-md px-0!",
        ghost: "text-fg hover:bg-press rounded-full",
        danger: "bg-danger text-white hover:opacity-90 rounded-full",
        "danger-plain": "text-danger hover:bg-danger-soft rounded-full",
      },
      size: {
        sm: "h-8 px-3.5 text-subhead",
        md: "h-9 px-4 text-body",
        lg: "h-11 px-6 text-headline",
        icon: "size-9 rounded-full",
        "icon-sm": "size-8 rounded-full [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof button> & { asChild?: boolean; pending?: boolean };

export function Button({ className, variant, size, asChild, pending, children, disabled, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp className={cn(button({ variant, size }), className)} disabled={disabled || pending} {...props}>
      {asChild ? (
        children
      ) : (
        <>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { button as buttonVariants };
