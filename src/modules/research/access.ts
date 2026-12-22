import "server-only";
import type { Actor } from "@/platform/auth/actor";

/**
 * Who sees what. The directory shows that a research project exists; what was found is for its members and for the
 * people who can open every project (the CEO).
 */
export const canSeeResearch = (actor: Actor, projectId: string) => actor.can("projects.view_all") || actor.access.memberProjectIds.has(projectId);

/** Leads can size and remove posts, and finish the research: only on research they can see. */
export const canLeadResearch = (actor: Actor, projectId: string) => canSeeResearch(actor, projectId) && actor.can("projects.update", projectId);

/** Adding and discussing is for members and leads. */
export const canContribute = (actor: Actor, projectId: string) => actor.access.memberProjectIds.has(projectId) || canLeadResearch(actor, projectId);

/** Findings can change while the research is running; once it is finished (or became a product) they are a record. */
export const isOpenResearch = (p: { kind: string; status: string }) => p.kind === "RESEARCH" && (p.status === "ACTIVE" || p.status === "ON_HOLD");
