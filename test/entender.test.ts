import { describe, expect, it } from 'vitest';
import {
  esNada,
  esSi,
  montosCOP,
  palabrasANumeros,
  parseCOP,
  parseDuracion,
  parseEntero,
  parseGastosLista,
} from '../src/bot/entender.js';

describe('palabrasANumeros', () => {
  it.each([
    ['quince mil', '15000'],
    ['veinticinco mil', '25000'],
    ['cien mil', '100000'],
    ['ciento cincuenta mil', '150000'],
    ['treinta y cinco mil', '35000'],
    ['un millon', '1000000'],
    ['tres dias', '3 dias'],
  ])('%s → %s', (entrada, salida) => expect(palabrasANumeros(entrada)).toBe(salida));
});

describe('parseCOP', () => {
  it.each([
    ['15 lucas', 15_000],
    ['10 luca', 10_000],
    ['$15.000', 15_000],
    ['15000', 15_000],
    ['15 mil', 15_000],
    ['15mil', 15_000],
    ['quince mil', 15_000],
    ['cien mil', 100_000],
    ['me pagaron 1.500.000', 1_500_000],
    ['1,5 millones', 1_500_000],
    ['un palo', 1_000_000],
    ['20k', 20_000],
  ])('%s → %i', (entrada, valor) => expect(parseCOP(entrada)).toBe(valor));

  it('sin monto → null', () => expect(parseCOP('no sé')).toBeNull());
  it('varios montos', () => expect(montosCOP('15 mil en hilos y 25 mil en tela')).toEqual([15_000, 25_000]));
});

describe('parseDuracion', () => {
  it.each([
    ['Me demoré tres días, cuatro horas cada día', 720],
    ['3 dias de 4 horas', 720],
    ['12 horas', 720],
    ['11 h', 660],
    ['hora y media', 90],
    ['2 horas y media', 150],
    ['media hora', 30],
    ['90 minutos', 90],
    ['2 horas 30 minutos', 150],
    ['2h30', 150],
    ['cuatro horas', 240],
  ])('%s → %i min', (entrada, min) => expect(parseDuracion(entrada)).toBe(min));

  it('tres tardes sin duración → null (no inventa)', () => expect(parseDuracion('me demoré tres tardes')).toBeNull());
  it('sin duración → null', () => expect(parseDuracion('no me acuerdo')).toBeNull());
  it('cero horas → null', () => expect(parseDuracion('0 horas')).toBeNull());
});

describe('parseGastosLista', () => {
  it('caso A', () => {
    expect(parseGastosLista('Gasté quince mil en hilos, veinticinco mil en tela y cinco mil en transporte')).toEqual([
      { nombre: 'Hilos', categoria: 'material', importeCOP: 15_000 },
      { nombre: 'Tela', categoria: 'material', importeCOP: 25_000 },
      { nombre: 'Transporte', categoria: 'transporte', importeCOP: 5_000 },
    ]);
  });
  it('formato «nombre monto»', () => {
    expect(parseGastosLista('hilos 15000, tela 25.000')).toEqual([
      { nombre: 'Hilos', categoria: 'material', importeCOP: 15_000 },
      { nombre: 'Tela', categoria: 'material', importeCOP: 25_000 },
    ]);
  });
});

describe('respuestas cortas', () => {
  it('nada / sí / enteros', () => {
    expect(esNada('nada')).toBe(true);
    expect(esNada('No gasté nada')).toBe(true);
    expect(esNada('15 mil')).toBe(false);
    expect(esSi('Sí, listo')).toBe(true);
    expect(parseEntero('tres')).toBe(3);
    expect(parseEntero('3 blusas')).toBe(3);
    expect(parseEntero('cero')).toBeNull();
  });
});
