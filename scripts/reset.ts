// Borra los datos de números de prueba desde el computador (también con el servidor corriendo).
//   npm run reset -- 9336        → números que terminan en 9336
//   npm run reset -- --todos     → todos los números
import { config as loadEnv } from 'dotenv';
import { openDb } from '../src/db/sqlite.js';
import { createRepo } from '../src/db/repo.js';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

const arg = process.argv[2];
if (!arg || (arg !== '--todos' && !/^\d{3,}$/.test(arg))) {
  console.log('Uso: npm run reset -- <últimos dígitos del número>   |   npm run reset -- --todos');
  process.exit(1);
}

const db = openDb(process.env.DB_PATH ?? './data/puntada.db');
const repo = createRepo(db);
const numeros = db
  .prepare<[], { phone: string }>('SELECT phone FROM users UNION SELECT phone FROM sessions')
  .all()
  .map((f) => f.phone)
  .filter((p) => arg === '--todos' || p.endsWith(arg));

for (const p of numeros) repo.deleteUserData(p);
console.log(numeros.length ? `Borrados: ${numeros.map((p) => '…' + p.slice(-4)).join(', ')}` : 'No encontré ese número.');
db.close();
