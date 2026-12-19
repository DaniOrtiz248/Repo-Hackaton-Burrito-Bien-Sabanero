// Genera una tarjeta de ejemplo con una foto ficticia para revisar el diseño.
//   npm run tarjeta:demo -- salida.jpg [foto.jpg] [galeria|noche]
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { renderTarjeta, type Estilo } from '../src/imagen/tarjeta.js';

const [salida = 'tarjeta-demo.jpg', rutaFoto, estilo] = process.argv.slice(2);

// Sin foto: una «tela» sintética con flores bordadas (punteadas) para ver el diseño.
const flor = (x: number, y: number, c: string) =>
  [0, 60, 120, 180, 240, 300]
    .map((a) => `<ellipse cx="${x}" cy="${y - 55}" rx="26" ry="55" fill="none" stroke="${c}" stroke-width="7" stroke-dasharray="9 6" transform="rotate(${a} ${x} ${y})"/>`)
    .join('') + `<circle cx="${x}" cy="${y}" r="18" fill="#e8b23a"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="1200" height="1500" fill="#efe9df"/>
${[[300, 400, '#b5523b'], [800, 330, '#3d6e8f'], [560, 760, '#b5523b'], [260, 1100, '#4f7a4a'], [900, 1050, '#3d6e8f']].map(([x, y, c]) => flor(x as number, y as number, c as string)).join('')}
<path d="M300 460 C 420 600 470 650 560 700 M 800 390 C 720 560 640 650 560 700 M 560 820 C 480 950 360 1000 260 1040 M 560 820 C 700 930 820 990 900 990" fill="none" stroke="#4f7a4a" stroke-width="6" stroke-dasharray="10 7"/></svg>`;
const foto = rutaFoto ? readFileSync(rutaFoto) : await sharp(Buffer.from(svg)).jpeg().toBuffer();

const out = await renderTarjeta({
  foto,
  titulo: 'Blusa calada',
  notas: ['El cuello lleva calado hecho a mano, hilo por hilo', 'Más de 11 horas de trabajo, puntada por puntada', 'Colores y diseño a tu gusto'],
  precioCOP: 165_000,
  artesana: 'Ligia',
  estilo: (estilo as Estilo) || undefined,
});
await sharp(out).toFile(salida);
console.log(`Tarjeta: ${salida} (${Math.round(out.byteLength / 1024)} KB)`);
