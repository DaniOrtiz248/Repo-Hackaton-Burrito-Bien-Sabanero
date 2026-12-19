// Tarjeta para el estado de WhatsApp, renderizada en el servidor (sin IA generativa):
// plantilla fija en SVG + la foto real de la pieza + notas de valor + precio.
// La foto y la tarjeta se procesan solo en memoria; no se guardan.
import sharp from 'sharp';
import { cop } from '../engine/format.js';

export const ANCHO = 1080;
export const ALTO = 1920; // 9:16, formato de estado

export type Estilo = 'galeria' | 'noche';
export const ESTILO_DEFECTO: Estilo = 'galeria';

export type DatosTarjeta = {
  /** Foto real de la pieza (jpeg, png, webp…). */
  foto: Buffer;
  titulo: string;
  /** Frases cortas de valor. Se usan las 3 primeras. */
  notas: string[];
  precioCOP: number;
  artesana: string;
  estilo?: Estilo;
};

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Avenir Next', 'Helvetica Neue', Helvetica, Arial, sans-serif";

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
  // Dos líneas: equilibrarlas para no dejar una palabra sola abajo.
  if (out.length === 2 && lineas >= 2) {
    const palabras = texto.trim().split(/\s+/);
    let mejor = out;
    for (let i = 1; i < palabras.length; i++) {
      const a = palabras.slice(0, i).join(' ');
      const b = palabras.slice(i).join(' ');
      if (a.length <= max && b.length <= max && Math.max(a.length, b.length) < Math.max(mejor[0]!.length, mejor[1]!.length))
        mejor = [a, b];
    }
    return mejor;
  }
  if (out.length > lineas) {
    const recorte = out.slice(0, lineas);
    recorte[lineas - 1] = recorte[lineas - 1]!.replace(/[\s,.;:]*$/, '').slice(0, max - 1) + '…';
    return recorte;
  }
  return out;
}

const svg = (w: number, h: number, cuerpo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${cuerpo}</svg>`;

type Diseño = {
  foto: { x: number; y: number; w: number; h: number; r: number };
  fondo: (d: DatosTarjeta) => string;
  frente: (d: DatosTarjeta) => string;
};

// ───────────── Galería: foto a sangre arriba, panel claro con tipografía editorial ─────────────
const galeria: Diseño = {
  foto: { x: 0, y: 0, w: ANCHO, h: 1180, r: 0 },
  fondo: () => `<rect width="${ANCHO}" height="${ALTO}" fill="#FBF7F1"/>`,
  frente: (d) => {
    const p: string[] = [];
    // Degradado suave sobre el borde inferior de la foto.
    p.push(
      `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBF7F1" stop-opacity="0"/><stop offset="1" stop-color="#FBF7F1"/></linearGradient></defs>`,
      `<rect x="0" y="1040" width="${ANCHO}" height="142" fill="url(#g)"/>`,
    );
    // Sello «Hecho a mano» sobre la foto.
    p.push(
      `<rect x="60" y="64" width="300" height="64" rx="32" fill="#1F1A17" fill-opacity="0.72"/>`,
      `<text x="210" y="106" text-anchor="middle" font-family="${SANS}" font-size="27" font-weight="600" letter-spacing="5" fill="#FFFFFF">HECHO A MANO</text>`,
    );
    let y = 1290;
    for (const l of partir(d.titulo, 20, 2)) {
      p.push(`<text x="80" y="${y}" font-family="${SERIF}" font-size="84" fill="#1F1A17">${esc(l)}</text>`);
      y += 92;
    }
    // Costura bajo el título.
    p.push(`<line x1="80" y1="${y - 40}" x2="420" y2="${y - 40}" stroke="#B5523B" stroke-width="4" stroke-dasharray="16 10" stroke-linecap="round"/>`);
    y += 30;
    for (const nota of d.notas.slice(0, 3)) {
      const ls = partir(nota, 44, 2);
      p.push(`<circle cx="92" cy="${y - 12}" r="7" fill="#B5523B"/>`);
      for (const l of ls) {
        p.push(`<text x="120" y="${y}" font-family="${SANS}" font-size="36" fill="#4A3F38">${esc(l)}</text>`);
        y += 48;
      }
      y += 16;
    }
    // Precio y firma, anclados abajo.
    p.push(
      `<line x1="80" y1="1720" x2="${ANCHO - 80}" y2="1720" stroke="#E3D8CB" stroke-width="2"/>`,
      `<text x="80" y="1812" font-family="${SERIF}" font-size="76" fill="#B5523B">${esc(cop(d.precioCOP))}</text>`,
      `<text x="${ANCHO - 80}" y="1784" text-anchor="end" font-family="${SANS}" font-size="30" fill="#8A7B70">Hecho por</text>`,
      `<text x="${ANCHO - 80}" y="1828" text-anchor="end" font-family="${SANS}" font-size="38" font-weight="700" fill="#1F1A17">${esc(d.artesana)}</text>`,
    );
    return p.join('');
  },
};

// ───────────── Noche: fondo oscuro, foto tipo polaroid, acentos dorados ─────────────
const noche: Diseño = {
  foto: { x: 110, y: 230, w: 860, h: 860, r: 6 },
  fondo: () =>
    [
      `<rect width="${ANCHO}" height="${ALTO}" fill="#1E2A26"/>`,
      // Marco claro tipo polaroid.
      `<rect x="80" y="200" width="920" height="990" rx="10" fill="#F4EFE6"/>`,
    ].join(''),
  frente: (d) => {
    const p: string[] = [];
    p.push(
      `<text x="${ANCHO / 2}" y="140" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="600" letter-spacing="9" fill="#D9B26F">BORDADO A MANO</text>`,
    );
    let y = 1310;
    for (const l of partir(d.titulo, 22, 2)) {
      p.push(`<text x="${ANCHO / 2}" y="${y}" text-anchor="middle" font-family="${SERIF}" font-size="76" fill="#F4EFE6">${esc(l)}</text>`);
      y += 84;
    }
    y += 6;
    for (const nota of d.notas.slice(0, 3)) {
      for (const l of partir(nota, 48, 2)) {
        p.push(`<text x="${ANCHO / 2}" y="${y}" text-anchor="middle" font-family="${SANS}" font-size="33" fill="#C9D3CE">${esc(l)}</text>`);
        y += 44;
      }
      y += 12;
    }
    const precio = cop(d.precioCOP);
    const ancho = 110 + precio.length * 40;
    p.push(
      `<rect x="${(ANCHO - ancho) / 2}" y="1708" width="${ancho}" height="104" rx="52" fill="none" stroke="#D9B26F" stroke-width="3"/>`,
      `<text x="${ANCHO / 2}" y="1780" text-anchor="middle" font-family="${SERIF}" font-size="62" fill="#D9B26F">${esc(precio)}</text>`,
      `<text x="${ANCHO / 2}" y="1870" text-anchor="middle" font-family="${SANS}" font-size="30" fill="#C9D3CE">Hecho por <tspan font-weight="700" fill="#F4EFE6">${esc(d.artesana)}</tspan></text>`,
    );
    return p.join('');
  },
};

const DISEÑOS: Record<Estilo, Diseño> = { galeria, noche };

/** Devuelve la tarjeta en JPEG 1080×1920. */
export async function renderTarjeta(d: DatosTarjeta): Promise<Buffer> {
  const dis = DISEÑOS[d.estilo ?? ESTILO_DEFECTO];
  const f = dis.foto;
  let foto = sharp(d.foto)
    .rotate() // respeta la orientación EXIF del celular
    .resize(f.w, f.h, { fit: 'cover', position: sharp.strategy.attention });
  if (f.r > 0)
    foto = foto.composite([{ input: Buffer.from(svg(f.w, f.h, `<rect width="${f.w}" height="${f.h}" rx="${f.r}" fill="#fff"/>`)), blend: 'dest-in' }]);
  const fotoPng = await foto.png().toBuffer();

  return sharp(Buffer.from(svg(ANCHO, ALTO, dis.fondo(d))))
    .composite([
      { input: fotoPng, left: f.x, top: f.y },
      { input: Buffer.from(svg(ANCHO, ALTO, dis.frente(d))), left: 0, top: 0 },
    ])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
