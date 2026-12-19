// Genera una tarjeta de ejemplo con una foto ficticia para revisar el diseño.
//   npm run tarjeta:demo -- salida.jpg [foto.jpg]
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { renderTarjeta } from '../src/imagen/tarjeta.js';

const [salida = 'tarjeta-demo.jpg', rutaFoto] = process.argv.slice(2);

// Sin foto: una «tela» sintética con círculos punteados.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="1200" height="1600" fill="#eee6da"/>${Array.from(
  { length: 40 },
  (_, i) =>
    `<circle cx="${150 + (i % 8) * 130}" cy="${300 + Math.floor(i / 8) * 220}" r="45" fill="none" stroke="${['#c0392b', '#2e86c1', '#27ae60', '#f1c40f'][i % 4]}" stroke-width="10" stroke-dasharray="8 6"/>`,
).join('')}</svg>`;
const foto = rutaFoto ? readFileSync(rutaFoto) : await sharp(Buffer.from(svg)).jpeg().toBuffer();

const out = await renderTarjeta({
  foto,
  titulo: 'Blusa calada',
  notas: ['El calado se hace a mano, sacando y rematando hilos de la tela', 'Unas 11 h de trabajo, puntada por puntada', 'Diseño y colores a tu gusto'],
  precioCOP: 165_000,
  artesana: 'Ligia',
});
await sharp(out).toFile(salida);
console.log(`Tarjeta: ${salida} (${Math.round(out.byteLength / 1024)} KB)`);
