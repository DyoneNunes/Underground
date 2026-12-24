-- AlterTable: existing products keep the sentence the store always showed; empty hides it
ALTER TABLE "products" ADD COLUMN     "payment_note" TEXT NOT NULL DEFAULT 'ou até 3x sem juros no PIX / WhatsApp';
