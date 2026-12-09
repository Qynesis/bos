import { cn } from "./cn";

/**
 * The QYNESIS wordmark, drawn in the current text colour: black on Twitter white, white on Lights out.
 * `public/brand/qynesis-wordmark.png` is a transparent alpha mask (made from the black-background JPEG),
 * so the glyphs take whatever `bg-*` colour the element has and follow the theme with no image swap.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Qynesis"
      className={cn("inline-block aspect-[977/124] h-5 shrink-0 bg-fg", className)}
      style={{
        maskImage: "url(/brand/qynesis-wordmark.png)",
        WebkitMaskImage: "url(/brand/qynesis-wordmark.png)",
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "left center",
        WebkitMaskPosition: "left center",
      }}
    />
  );
}
