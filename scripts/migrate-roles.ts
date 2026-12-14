/**
 * F1-03 — Migração de papéis (User.role no Postgres).
 *
 * - O e-mail administrador (BOOTSTRAP_ADMIN_EMAIL ou o padrão do projeto) recebe ADMIN.
 * - Os demais mantêm o papel atual (a coluna já tem padrão USER).
 * - Lista todas as contas ADMIN para revisão humana (F0-06).
 *
 * Uso:
 *   npx tsx scripts/migrate-roles.ts --dry-run   # só mostra o que faria
 *   npx tsx scripts/migrate-roles.ts             # aplica
 */
import 'dotenv/config';
import { prisma } from '../src/infra/prisma/client';

const DRY_RUN = process.argv.includes('--dry-run');
const ADMIN_EMAIL = (process.env.BOOTSTRAP_ADMIN_EMAIL || 'sagacitas.sistemas@gmail.com').toLowerCase();

const maskEmail = (email: string) => email.replace(/^(.{2}).*(@.*)$/, '$1***$2');

async function main() {
  console.log(`[migrate-roles] Modo: ${DRY_RUN ? 'DRY-RUN (nada será gravado)' : 'APLICAR'}`);

  const counts = await prisma.user.groupBy({ by: ['role'], _count: { _all: true } });
  console.log('[migrate-roles] Contagem atual por papel:',
    Object.fromEntries(counts.map(c => [c.role, c._count._all])));

  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN' },
    select: { uid: true, email: true, displayName: true },
  });
  console.log(`[migrate-roles] Contas ADMIN atuais (${admins.length}) — revisar no F0-06:`);
  for (const a of admins) console.log(`  - uid=${a.uid} email=${maskEmail(a.email)} nome=${a.displayName}`);

  const target = await prisma.user.findFirst({
    where: { email: { equals: ADMIN_EMAIL, mode: 'insensitive' } },
    select: { uid: true, role: true },
  });

  if (!target) {
    console.warn(`[migrate-roles] Administrador ${maskEmail(ADMIN_EMAIL)} não encontrado no Postgres. Nada a fazer.`);
    return;
  }
  if (target.role === 'ADMIN') {
    console.log(`[migrate-roles] ${maskEmail(ADMIN_EMAIL)} já é ADMIN. Nada a fazer.`);
    return;
  }

  console.log(`[migrate-roles] ${maskEmail(ADMIN_EMAIL)} (uid=${target.uid}): ${target.role} -> ADMIN`);
  if (!DRY_RUN) {
    await prisma.user.update({ where: { uid: target.uid }, data: { role: 'ADMIN' } });
    console.log('[migrate-roles] Gravado.');
  }
}

main()
  .catch(err => {
    console.error('[migrate-roles] Falhou:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
