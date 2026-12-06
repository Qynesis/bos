import { z } from "zod";
import { optStr, reqStr } from "@/platform/lib/zod";

export const channelInput = z.object({
  name: reqStr("Channel name", 80),
  description: optStr(500),
  formal: z.coerce.boolean().default(false),
  postPolicy: z.enum(["EVERYONE", "ADMINS"]).default("EVERYONE"),
});

export const messageInput = z.object({
  body: z.string().trim().min(1, "Write a message.").max(8000, "Keep messages under 8,000 characters."),
  replyToId: z
    .string()
    .optional()
    .transform((v) => v || undefined),
});

export const channelKindLabel = { GENERAL: "Company", PROJECT: "Project", GROUP: "Group" } as const;
