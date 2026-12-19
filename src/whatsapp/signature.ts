import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verifica la cabecera X-Hub-Signature-256 que Meta envía en cada webhook:
 * "sha256=" + HMAC-SHA256(app secret, cuerpo crudo).
 */
export function firmaValida(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header || !header.startsWith('sha256=')) return false;
  const esperada = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const recibida = header.slice('sha256='.length);
  if (recibida.length !== esperada.length) return false;
  return timingSafeEqual(Buffer.from(recibida, 'hex'), Buffer.from(esperada, 'hex'));
}

export function firmar(rawBody: Buffer | string, appSecret: string): string {
  return 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');
}
