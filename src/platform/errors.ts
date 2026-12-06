/** Errors a use case throws on purpose. Their message is safe to show to the person. */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT" | "UNAUTHENTICATED" = "INVALID",
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You don't have access to do this. Ask the CEO or HR to grant it.") {
    super(message, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(what = "Record") {
    super(`${what} not found. It may have been removed, or you may not have access.`, "NOT_FOUND");
  }
}

export function isImmutableViolation(e: unknown): boolean {
  return e instanceof Error && e.message.includes("BOS_IMMUTABLE");
}
