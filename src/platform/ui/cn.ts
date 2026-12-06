import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge must know our custom type scale (globals.css → --text-*), otherwise it treats `text-subhead`
 * as a colour and drops colour classes such as `text-on-accent` that come before it.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: ["large-title", "title", "headline", "body", "subhead", "footnote"] },
    classGroups: { "font-size": [{ text: ["large-title", "title", "headline", "body", "subhead", "footnote"] }] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
