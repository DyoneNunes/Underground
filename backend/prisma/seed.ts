import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ensureFixedStoreSite } from '../src/lib/storeBootstrap';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@udgink.com').trim().toLowerCase();
  const adminName = (process.env.SEED_ADMIN_NAME || 'Super Admin').trim() || 'Super Admin';
  const rawPassword = process.env.SEED_ADMIN_PASSWORD || '';

  if (!rawPassword) {
    console.warn('⚠️ SEED_ADMIN_PASSWORD não definido; usando senha padrão temporária. Defina SEED_ADMIN_PASSWORD no .env.');
  }

  const adminPassword = rawPassword || 'admin123';
  const hashedPassword = await bcrypt.hash(adminPassword, 10);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      password: hashedPassword,
      name: adminName,
      role: 'SUPER_ADMIN',
    },
  });

  const existingRadio = await prisma.radioConfig.findFirst();
  if (!existingRadio) {
    await prisma.radioConfig.create({
      data: { isOnAir: false },
    });
  }

  await ensureFixedStoreSite();

  console.log(`✅ Bootstrap inicial concluído: Super Admin (${adminEmail}), loja fixa e configuração da rádio.`);
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
