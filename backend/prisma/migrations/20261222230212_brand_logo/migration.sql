-- CreateTable
CREATE TABLE "brand_config" (
    "id" TEXT NOT NULL,
    "logo_image_url" TEXT,
    "brand_name" TEXT NOT NULL DEFAULT 'UNDERGROUND 027',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brand_config_pkey" PRIMARY KEY ("id")
);
