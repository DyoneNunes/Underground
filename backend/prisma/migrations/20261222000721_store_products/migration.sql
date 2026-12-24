-- AlterTable
ALTER TABLE "sites" ADD COLUMN     "is_fixed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "category" TEXT NOT NULL DEFAULT 'camiseta',
    "sizes" TEXT NOT NULL DEFAULT 'P, M, G, GG',
    "badge" TEXT,
    "model_3d_type" TEXT NOT NULL DEFAULT 'tshirt',
    "primary_color" TEXT NOT NULL DEFAULT '#141312',
    "secondary_color" TEXT NOT NULL DEFAULT '#FF2E4C',
    "image_url" TEXT NOT NULL DEFAULT '',
    "back_image_url" TEXT,
    "in_stock" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "site_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
