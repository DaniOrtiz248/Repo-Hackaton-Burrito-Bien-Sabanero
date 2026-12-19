// Verifica la configuración de Meta sin imprimir secretos:
//   npm run meta:check
// - Confirma que WHATSAPP_TOKEN funciona.
// - Lista los números de la cuenta de WhatsApp Business y su Phone number ID.
// - Avisa si WHATSAPP_PHONE_NUMBER_ID no coincide.
import { config as loadEnv } from 'dotenv';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

const token = process.env.WHATSAPP_TOKEN;
const version = process.env.GRAPH_API_VERSION || 'v23.0';
const waba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const graph = `https://graph.facebook.com/${version}`;

function fallar(msg: string): never {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

async function get(path: string): Promise<{ ok: boolean; status: number; json: any }> {
  const res = await fetch(`${graph}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
}

if (!token) fallar('Falta WHATSAPP_TOKEN en .env.local');
if (!waba && !phoneId) fallar('Pon WHATSAPP_BUSINESS_ACCOUNT_ID o WHATSAPP_PHONE_NUMBER_ID en .env.local');

console.log(`Graph API ${version}`);

// Vencimiento del token (los de «API Setup» duran pocas horas; los de usuario del sistema pueden no vencer).
{
  const d = (await get(`debug_token?input_token=${encodeURIComponent(token!)}`)).json?.data;
  if (d?.expires_at === 0) console.log('🔑 Token sin vencimiento');
  else if (d?.expires_at) {
    const vence = new Date(d.expires_at * 1000);
    const min = Math.round((vence.getTime() - Date.now()) / 60_000);
    const hora = vence.toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' });
    console.log(`${min < 60 ? '⚠️' : '🔑'} Token vence a las ${hora} (hora Colombia), en ${min} min`);
  }
}

if (waba) {
  const r = await get(`${waba}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating`);
  if (r.ok) {
    console.log(`✅ Token válido. Cuenta de WhatsApp Business ${waba}. Números:`);
    for (const n of r.json.data ?? []) {
      const marca = n.id === phoneId ? '  ← WHATSAPP_PHONE_NUMBER_ID' : '';
      console.log(`   • ${n.display_phone_number} (${n.verified_name ?? 'sin nombre'}) → Phone number ID: ${n.id}${marca}`);
    }
    const ids = (r.json.data ?? []).map((n: { id: string }) => n.id);
    if (!phoneId) console.log('\n👉 Copia el Phone number ID de arriba en WHATSAPP_PHONE_NUMBER_ID.');
    else if (!ids.includes(phoneId)) console.log('\n⚠️  WHATSAPP_PHONE_NUMBER_ID no es ninguno de estos números.');
  } else {
    // Quizás el id dado es el de un número y no el de la cuenta.
    const n = await get(`${waba}?fields=id,display_phone_number,verified_name`);
    if (n.ok && n.json.display_phone_number) {
      console.log(`ℹ️  ${waba} es un Phone number ID (${n.json.display_phone_number}), no el de la cuenta.`);
      console.log('👉 Ponlo en WHATSAPP_PHONE_NUMBER_ID.');
    } else {
      fallar(`Graph respondió ${r.status}: ${r.json?.error?.message ?? 'error desconocido'}`);
    }
  }
}

if (phoneId) {
  const r = await get(`${phoneId}?fields=id,display_phone_number,verified_name`);
  if (r.ok) console.log(`✅ WHATSAPP_PHONE_NUMBER_ID corresponde a ${r.json.display_phone_number}`);
  else fallar(`WHATSAPP_PHONE_NUMBER_ID no funciona (${r.status}): ${r.json?.error?.message ?? ''}`);
}
