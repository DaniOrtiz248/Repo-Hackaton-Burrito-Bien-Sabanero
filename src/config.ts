import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  WHATSAPP_TOKEN: z.string().min(1, 'Falta WHATSAPP_TOKEN'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1, 'Falta WHATSAPP_PHONE_NUMBER_ID (corre npm run meta:check para verlo)'),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(8, 'WHATSAPP_VERIFY_TOKEN debe tener al menos 8 caracteres'),
  WHATSAPP_APP_SECRET: z.string().min(1, 'Falta WHATSAPP_APP_SECRET'),
  GRAPH_API_VERSION: z.string().regex(/^v\d+\.\d+$/, 'GRAPH_API_VERSION debe verse como v23.0').default('v23.0'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.1-flash-lite'),
  DB_PATH: z.string().default('./data/puntada.db'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problemas = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración incompleta en .env.local:\n${problemas}\nRevisa .env.example.`);
  }
  return parsed.data;
}
