import type { Config } from 'drizzle-kit';

// Migration üretimi: npx drizzle-kit generate (README §6.2, Faz 3.11).
export default {
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  driver: 'expo',
} satisfies Config;
