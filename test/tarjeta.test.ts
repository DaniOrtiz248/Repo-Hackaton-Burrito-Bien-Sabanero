import { describe, expect, it } from 'vitest';
import { partir } from '../src/imagen/tarjeta.js';
import { notasTarjeta } from '../src/engine/valor.js';
import { toGraphPayload } from '../src/whatsapp/render.js';

describe('tarjeta', () => {
  it('parte el texto en líneas y recorta con «…»', () => {
    expect(partir('Unas 11 h de trabajo, puntada por puntada', 22, 2)).toEqual(['Unas 11 h de trabajo,', 'puntada por puntada']);
    const r = partir('uno dos tres cuatro cinco seis siete ocho nueve diez', 10, 2);
    expect(r).toHaveLength(2);
    expect(r[1]!.endsWith('…')).toBe(true);
  });

  it('notas: primero lo que dijo la artesana, luego técnica y horas; máximo 3', () => {
    const n = notasTarjeta({ producto: 'Blusa', cantidad: 1, minutos: 660, materiales: [], tecnicas: ['calado'] }, 'el cuello lo calé a mano');
    expect(n).toEqual(['El cuello lo calé a mano', 'El calado se hace a mano, sacando y rematando hilos de la tela', 'Unas 11 h de trabajo, puntada por puntada']);
  });

  it('payload de imagen por id con caption', () => {
    const p = toGraphPayload('570000000001', { type: 'image', data: Buffer.from(''), mimeType: 'image/jpeg', caption: 'hola' }, 'MID');
    expect(p).toMatchObject({ type: 'image', image: { id: 'MID', caption: 'hola' } });
    expect(() => toGraphPayload('570000000001', { type: 'image', data: Buffer.from(''), mimeType: 'image/jpeg' })).toThrow();
  });
});
