-- CreateTable
CREATE TABLE "site_sections" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "section_key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "background_image_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_sections_site_id_section_key_key" ON "site_sections"("site_id", "section_key");

-- AddForeignKey
ALTER TABLE "site_sections" ADD CONSTRAINT "site_sections_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
