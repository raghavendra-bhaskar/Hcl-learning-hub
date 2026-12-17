import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const password = process.env.LOCAL_ADMIN_PASSWORD || 'Admin@HCL2026!';

try {
  const existing = await prisma.user.findUnique({ where: { email: 'admin@local' }, select: { email: true } });
  if (existing) {
    console.log('Admin already exists; leaving the account unchanged:', existing.email);
  } else {
    const hash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { email: 'admin@local', name: 'Administrator', role: 'ADMIN', isLocalUser: true, passwordHash: hash },
    });
    console.log('Admin created:', user.email, user.role);
  }
} finally {
  await prisma.$disconnect();
}
