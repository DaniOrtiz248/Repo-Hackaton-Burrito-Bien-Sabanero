// Tarjeta para el estado de WhatsApp, renderizada en el servidor (sin IA generativa):
// plantilla fija en SVG + la foto real de la pieza + argumentos de valor + precio.
// La foto y la tarjeta se procesan solo en memoria; no se guardan.
import sharp from 'sharp';
import { cop } from '../engine/format.js';

export const ANCHO = 1080;
export const ALTO = 1920; // 9:16, formato de estado

const C = {
  fondo: '#F7F0E6',
  tinta: '#3B2A22',
  suave: '#7A6455',
  acento: '#B5523B', // terracota
  hilo: '#C98B5A',
  blanco: '#FFFFFF',
};
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";

export type DatosTarjeta = {
  /** Foto real de la pieza (jpeg, png, webp…). */
  foto: Buffer;
  titulo: string;
  /** Frases cortas de valor. Se usan las 3 primeras. */
  notas: string[];
  precioCOP: number;
  artesana: string;
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Parte un texto en líneas de hasta `max` caracteres; corta con «…» si pasa de `lineas`. */
export function partir(texto: string, max: number, lineas: number): string[] {
  const out: string[] = [];
  let actual = '';
  for (const palabra of texto.trim().split(/\s+/)) {
    if (!actual) actual = palabra;
    else if ((actual + ' ' + palabra).length <= max) actual += ' ' + palabra;
    else {
      out.push(actual);
      actual = palabra;
    }
  }
  if (actual) out.push(actual);
  if (out.length > lineas) {
    const recorte = out.slice(0, lineas);
    recorte[lineas - 1] = recorte[lineas - 1]!.replace(/[\s,.;:]*$/, '').slice(0, max - 1) + '…';
    return recorte;
  }
  return out;
}

/** Puntada: pequeña «x» bordada usada como viñeta. */
const puntada = (x: number, y: number) =>
  `<g stroke="${C.acento}" stroke-width="5" stroke-linecap="round"><line x1="${x - 9}" y1="${y - 9}" x2="${x + 9}" y2="${y + 9}"/><line x1="${x - 9}" y1="${y + 9}" x2="${x + 9}" y2="${y - 9}"/></g>`;

const FOTO = { x: 70, y: 190, w: 940, h: 940, r: 36 };

function plantilla(d: Omit<DatosTarjeta, 'foto'>): string {
  const partes: string[] = [];
  // Fondo y costura alrededor de todo el borde.
  partes.push(`<rect width="${ANCHO}" height="${ALTO}" fill="${C.fondo}"/>`);
  partes.push(
    `<rect x="28" y="28" width="${ANCHO - 56}" height="${ALTO - 56}" rx="40" fill="none" stroke="${C.hilo}" stroke-width="4" stroke-dasharray="22 14"/>`,
  );
  // Encabezado.
  partes.push(
    `<text x="${ANCHO / 2}" y="130" text-anchor="middle" font-family="${SANS}" font-size="34" font-weight="700" letter-spacing="8" fill="${C.acento}">BORDADO A MANO</text>`,
  );
  // Marco cosido alrededor de la foto.
  partes.push(
    `<rect x="${FOTO.x - 16}" y="${FOTO.y - 16}" width="${FOTO.w + 32}" height="${FOTO.h + 32}" rx="${FOTO.r + 14}" fill="none" stroke="${C.acento}" stroke-width="4" stroke-dasharray="18 12"/>`,
  );

  // Título.
  let y = FOTO.y + FOTO.h + 110;
  for (const linea of partir(d.titulo, 22, 2)) {
    partes.push(
      `<text x="${ANCHO / 2}" y="${y}" text-anchor="middle" font-family="${SERIF}" font-size="72" font-weight="700" fill="${C.tinta}">${esc(linea)}</text>`,
    );
    y += 82;
  }

  // Notas de valor (hasta 3, máximo 2 líneas cada una).
  y += 20;
  for (const nota of d.notas.slice(0, 3)) {
    const lineas = partir(nota, 42, 2);
    partes.push(puntada(110, y - 12));
    for (const linea of lineas) {
      partes.push(`<text x="145" y="${y}" font-family="${SANS}" font-size="38" fill="${C.tinta}">${esc(linea)}</text>`);
      y += 50;
    }
    y += 18;
  }

  // Precio.
  const precio = cop(d.precioCOP);
  const anchoPrecio = 120 + precio.length * 46;
  const yPrecio = Math.max(y + 10, 1640);
  partes.push(
    `<rect x="${(ANCHO - anchoPrecio) / 2}" y="${yPrecio}" width="${anchoPrecio}" height="120" rx="60" fill="${C.acento}"/>`,
    `<text x="${ANCHO / 2}" y="${yPrecio + 84}" text-anchor="middle" font-family="${SANS}" font-size="76" font-weight="700" fill="${C.blanco}">${esc(precio)}</text>`,
  );

  // Pie.
  partes.push(
    `<text x="${ANCHO / 2}" y="${ALTO - 70}" text-anchor="middle" font-family="${SANS}" font-size="34" fill="${C.suave}">Hecho por <tspan font-weight="700" fill="${C.tinta}">${esc(d.artesana)}</tspan> · Escríbeme para tu pedido</text>`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}">${partes.join('')}</svg>`;
}

/** Devuelve la tarjeta en JPEG 1080×1920. */
export async function renderTarjeta(d: DatosTarjeta): Promise<Buffer> {
  const mascara = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FOTO.w}" height="${FOTO.h}"><rect width="${FOTO.w}" height="${FOTO.h}" rx="${FOTO.r}" fill="#fff"/></svg>`,
  );
  const foto = await sharp(d.foto)
    .rotate() // respeta la orientación EXIF del celular
    .resize(FOTO.w, FOTO.h, { fit: 'cover', position: sharp.strategy.attention })
    .composite([{ input: mascara, blend: 'dest-in' }])
    .png()
    .toBuffer();

  return sharp(Buffer.from(plantilla(d)))
    .composite([{ input: foto, left: FOTO.x, top: FOTO.y }])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
