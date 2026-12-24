-- AlterTable
ALTER TABLE "products" ADD COLUMN     "model_glb_url" TEXT,
ADD COLUMN     "model_3d_status" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "model_3d_error" TEXT;
