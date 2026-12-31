-- Partner account deletion (App Store guideline 5.1.1(v)). Additive only.

-- AlterTable
ALTER TABLE "partners" ADD COLUMN     "deleted_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "partner_deletion_feedback" (
    "id" TEXT NOT NULL,
    "partner_code" TEXT NOT NULL,
    "reasons" TEXT[],
    "comment" TEXT,
    "source" TEXT NOT NULL,
    "balance_points" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "joined_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_deletion_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partner_deletion_feedback_created_at_idx" ON "partner_deletion_feedback"("created_at");
