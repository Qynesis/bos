-- CreateEnum
CREATE TYPE "channel_post_policy" AS ENUM ('EVERYONE', 'ADMINS');

-- CreateEnum
CREATE TYPE "channel_member_role" AS ENUM ('MEMBER', 'ADMIN');

-- AlterEnum
ALTER TYPE "channel_kind" ADD VALUE 'GROUP';

-- AlterTable
ALTER TABLE "channels" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "created_by_id" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "formal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "post_policy" "channel_post_policy" NOT NULL DEFAULT 'EVERYONE',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "reply_to_id" UUID;

-- CreateTable
CREATE TABLE "channel_members" (
    "channel_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "channel_member_role" NOT NULL DEFAULT 'MEMBER',
    "added_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_members_pkey" PRIMARY KEY ("channel_id","user_id")
);

-- CreateIndex
CREATE INDEX "channel_members_user_id_idx" ON "channel_members"("user_id");

-- AddForeignKey
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Formal channels are the official record: their messages can't be edited, soft-deleted or deleted.
CREATE OR REPLACE FUNCTION bos_formal_message_guard() RETURNS trigger AS $$
DECLARE is_formal boolean;
BEGIN
  SELECT formal INTO is_formal FROM channels WHERE id = OLD.channel_id;
  IF is_formal THEN
    IF TG_OP = 'DELETE' THEN
      -- Deleting the whole channel (cascade) is not possible either: formal channels are archived, not deleted.
      RAISE EXCEPTION 'BOS_IMMUTABLE: messages in formal channels cannot be deleted';
    END IF;
    IF NEW.body IS DISTINCT FROM OLD.body OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.author_id IS DISTINCT FROM OLD.author_id OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.channel_id IS DISTINCT FROM OLD.channel_id THEN
      RAISE EXCEPTION 'BOS_IMMUTABLE: messages in formal channels cannot be changed';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER messages_formal_guard BEFORE UPDATE OR DELETE ON messages
  FOR EACH ROW EXECUTE FUNCTION bos_formal_message_guard();

-- A channel can be made formal, but never turned back to informal (that would reopen edits to the record).
CREATE OR REPLACE FUNCTION bos_channel_formal_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.formal AND NOT NEW.formal THEN
    RAISE EXCEPTION 'BOS_IMMUTABLE: a formal channel cannot be made informal';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER channels_formal_guard BEFORE UPDATE ON channels
  FOR EACH ROW EXECUTE FUNCTION bos_channel_formal_guard();

-- Existing project channels become formal (official project communication).
UPDATE channels SET formal = true WHERE kind = 'PROJECT';
