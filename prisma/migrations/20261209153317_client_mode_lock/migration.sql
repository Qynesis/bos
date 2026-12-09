-- CreateTable
CREATE TABLE "client_mode_locks" (
    "session_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_mode_locks_pkey" PRIMARY KEY ("session_id")
);

-- AddForeignKey
ALTER TABLE "client_mode_locks" ADD CONSTRAINT "client_mode_locks_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
