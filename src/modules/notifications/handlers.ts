import "server-only";
// Outbox event handlers (registered on import by platform/events/outbox.ts). Each handler is idempotent.
import "./handlers-impl";
