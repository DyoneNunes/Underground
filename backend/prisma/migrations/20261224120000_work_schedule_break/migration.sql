-- AlterTable: optional daily break, no appointments are offered inside it
ALTER TABLE "work_schedules" ADD COLUMN     "break_end" TEXT,
ADD COLUMN     "break_start" TEXT;
