import { describe, expect, it } from 'vitest';
import { calcularTrabajo, EntradaInvalida } from '../src/engine/calc.js';
import { calcularRango, evaluarOferta, redondearPrecio } from '../src/engine/range.js';
import { cop, duracion, horas, pct } from '../src/engine/format.js';

describe('Caso A: blusa, 3 días × 4 h, gastos 15+25+5 mil, pago 100 mil', () => {
  const r = calcularTrabajo({
    pagoCOP: 100_000,
    gastosCOP: 15_000 + 25_000 + 5_000,
    minutos: 3 * 4 * 60,
    tarifaHoraCOP: 10_000,
  });

  it('da 720 minutos y $55.000 disponibles', () => {
    expect(r.horas).toBe(12);
    expect(r.disponibleCOP).toBe(55_000);
  });
  it('da $4.583 por hora', () => {
    expect(cop(r.remuneracionHoraCOP)).toBe('$4.583');
  });
  it('cumple 45,8 % de la meta y queda por debajo', () => {
    expect(pct(r.cumplimientoPct)).toBe('45,8 %');
    expect(r.estado).toBe('debajo');
  });
  it('base $165.000 y faltan $65.000', () => {
    expect(r.baseCOP).toBe(165_000);
    expect(r.brechaCOP).toBe(-65_000);
  });
});

describe('Caso B: tela del cliente, $20.000 propios, 11 h, $10.000/h', () => {
  const base = { gastosCOP: 20_000, minutos: 11 * 60, tarifaHoraCOP: 10_000 };

  it('piso $130.000; recargos 10 % y 20 % dan $143.000 y $156.000', () => {
    expect(calcularRango({ ...base, recargoPct: 0 }).pisoCOP).toBe(130_000);
    expect(calcularRango({ ...base, recargoPct: 10 }).mostrar.recomendadoCOP).toBe(143_000);
    expect(calcularRango({ ...base, recargoPct: 20 }).mostrar.recomendadoCOP).toBe(156_000);
  });

  it('con recargo 10 % y margen 15 %: abrir $164.450 → muestra $165.000 y margen $35.000', () => {
    const rango = calcularRango({ ...base, recargoPct: 10, margenRegateoPct: 15 });
    expect(rango.abrirCOP).toBeCloseTo(164_450, 6);
    expect(rango.mostrar).toEqual({
      pisoCOP: 130_000,
      recomendadoCOP: 143_000,
      abrirCOP: 165_000,
      margenNegociacionCOP: 35_000,
    });
  });

  it("caso B': oferta $100.000 da $7.273/h, faltan $30.000, caben 8 h", () => {
    const rango = calcularRango({ ...base, recargoPct: 10 });
    const ev = evaluarOferta({ ofertaCOP: 100_000, ...base, rango });
    expect(cop(ev.remuneracionHoraCOP)).toBe('$7.273');
    expect(ev.faltanteCOP).toBe(30_000);
    expect(ev.horasMaximas).toBe(8);
    expect(ev.franja).toBe('no_alcanza_meta');
  });
});

describe('Rango: invariantes', () => {
  it('margen 0 % ⇒ abrir = recomendado', () => {
    const r = calcularRango({ gastosCOP: 20_000, minutos: 660, tarifaHoraCOP: 10_000, recargoPct: 10, margenRegateoPct: 0 });
    expect(r.abrirCOP).toBe(r.recomendadoCOP);
    expect(r.mostrar.abrirCOP).toBe(r.mostrar.recomendadoCOP);
  });

  it('margen por defecto es 15 %', () => {
    const r = calcularRango({ gastosCOP: 20_000, minutos: 660, tarifaHoraCOP: 10_000, recargoPct: 10 });
    expect(r.abrirCOP).toBeCloseTo(164_450, 6);
  });

  it('piso ≤ recomendado ≤ abrir para muchas combinaciones', () => {
    for (const gastos of [0, 7_500, 45_000])
      for (const minutos of [1, 45, 720, 1_000])
        for (const tarifa of [1, 8_333, 10_000])
          for (const recargo of [0, 10, 20])
            for (const margen of [0, 15, 20]) {
              const r = calcularRango({ gastosCOP: gastos, minutos, tarifaHoraCOP: tarifa, recargoPct: recargo, margenRegateoPct: margen });
              expect(r.pisoCOP).toBeLessThanOrEqual(r.recomendadoCOP);
              expect(r.recomendadoCOP).toBeLessThanOrEqual(r.abrirCOP);
              expect(r.mostrar.pisoCOP).toBeLessThanOrEqual(r.mostrar.recomendadoCOP);
              expect(r.mostrar.recomendadoCOP).toBeLessThanOrEqual(r.mostrar.abrirCOP);
              expect(r.mostrar.pisoCOP).toBeGreaterThanOrEqual(r.pisoCOP);
            }
  });

  it('redondeo tolera coma flotante (130000 × 1.1)', () => {
    expect(redondearPrecio(130_000 * 1.1)).toBe(143_000);
    expect(redondearPrecio(164_450)).toBe(165_000);
    expect(redondearPrecio(165_000)).toBe(165_000);
  });
});

describe('Franjas de contraoferta en los límites', () => {
  const base = { gastosCOP: 20_000, minutos: 660, tarifaHoraCOP: 10_000 };
  const rango = calcularRango({ ...base, recargoPct: 10 });
  const franja = (o: number) => evaluarOferta({ ofertaCOP: o, ...base, rango }).franja;

  it('oferta < C no cubre gastos', () => expect(franja(19_999)).toBe('no_cubre_gastos'));
  it('oferta = C no alcanza la meta', () => expect(franja(20_000)).toBe('no_alcanza_meta'));
  it('oferta = piso es aceptable', () => expect(franja(130_000)).toBe('aceptable'));
  it('oferta = recomendado es buen trato', () => expect(franja(143_000)).toBe('buen_trato'));
  it('oferta < C da 0 horas máximas', () => {
    expect(evaluarOferta({ ofertaCOP: 10_000, ...base, rango }).horasMaximas).toBe(0);
  });
});

describe('Casos borde del trabajo terminado', () => {
  it('lote de 3 prendas en 12 h: 4 h por unidad, cálculo por lote', () => {
    const r = calcularTrabajo({ pagoCOP: 150_000, gastosCOP: 30_000, minutos: 720, tarifaHoraCOP: 10_000, cantidad: 3 });
    expect(r.minutosPorUnidad).toBe(240);
    expect(r.pagoPorUnidadCOP).toBe(50_000);
    expect(r.baseCOP).toBe(150_000);
    expect(r.estado).toBe('alcanza');
  });

  it('pérdida: pago menor que gastos ⇒ no cubre gastos', () => {
    const r = calcularTrabajo({ pagoCOP: 30_000, gastosCOP: 45_000, minutos: 600, tarifaHoraCOP: 10_000 });
    expect(r.disponibleCOP).toBe(-15_000);
    expect(r.estado).toBe('no_cubre_gastos');
  });

  it('cumplimiento ≥ 80 % es "cerca"', () => {
    const r = calcularTrabajo({ pagoCOP: 85_000, gastosCOP: 5_000, minutos: 600, tarifaHoraCOP: 10_000 });
    expect(r.cumplimientoPct).toBe(80);
    expect(r.estado).toBe('cerca');
  });

  it('rechaza horas en cero', () => {
    expect(() => calcularTrabajo({ pagoCOP: 100_000, gastosCOP: 0, minutos: 0, tarifaHoraCOP: 10_000 })).toThrow(EntradaInvalida);
  });

  it('rechaza tarifa en cero, cantidad en cero, importes negativos y decimales', () => {
    const ok = { pagoCOP: 100_000, gastosCOP: 0, minutos: 60, tarifaHoraCOP: 10_000 };
    expect(() => calcularTrabajo({ ...ok, tarifaHoraCOP: 0 })).toThrow(EntradaInvalida);
    expect(() => calcularTrabajo({ ...ok, cantidad: 0 })).toThrow(EntradaInvalida);
    expect(() => calcularTrabajo({ ...ok, gastosCOP: -1 })).toThrow(EntradaInvalida);
    expect(() => calcularTrabajo({ ...ok, pagoCOP: 1.5 })).toThrow(EntradaInvalida);
  });
});

describe('Formato', () => {
  it('pesos, porcentajes, duraciones y horas', () => {
    expect(cop(165_000)).toBe('$165.000');
    expect(cop(-65_000)).toBe('-$65.000');
    expect(cop(0)).toBe('$0');
    expect(pct(45.8333)).toBe('45,8 %');
    expect(duracion(720)).toBe('12 h');
    expect(duracion(690)).toBe('11 h 30 min');
    expect(duracion(45)).toBe('45 min');
    expect(horas(8)).toBe('8');
    expect(horas(7.56)).toBe('7,5');
  });
});
