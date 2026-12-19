// Rango de precio para regatear: piso, recomendado y precio para abrir.
import { validarEntero } from './calc.js';

export const MARGEN_REGATEO_DEFECTO = 15;

export type RangoInput = {
  /** C: gastos propios del lote (no incluye lo que aporta el cliente). */
  gastosCOP: number;
  minutos: number;
  tarifaHoraCOP: number;
  /** Recargo sobre el piso, en %. */
  recargoPct: number;
  /** Margen de regateo sobre el recomendado, en %. Supuesto ajustable, no dato de mercado. */
  margenRegateoPct?: number;
};

export type Rango = {
  /** Valores exactos (sin redondear). */
  pisoCOP: number;
  recomendadoCOP: number;
  abrirCOP: number;
  /** Valores para mostrar: redondeados hacia arriba a la siguiente mil. */
  mostrar: {
    pisoCOP: number;
    recomendadoCOP: number;
    abrirCOP: number;
    margenNegociacionCOP: number;
  };
};

export type Franja = 'buen_trato' | 'aceptable' | 'no_alcanza_meta' | 'no_cubre_gastos';

export type EvaluacionOferta = {
  franja: Franja;
  /** Remuneración por hora si acepta la oferta con las horas estimadas. */
  remuneracionHoraCOP: number;
  /** piso − oferta (0 si la oferta cubre el piso). */
  faltanteCOP: number;
  /** (oferta − C) / T. Horas que caben con esa oferta a su tarifa. 0 si no cubre gastos. */
  horasMaximas: number;
};

/** Redondea hacia arriba a la siguiente mil, tolerando errores de coma flotante. */
export function redondearPrecio(valorCOP: number): number {
  // Se limpia a centavos (no a pesos) para no bajar nunca del valor real.
  const centavos = Math.round(valorCOP * 100);
  return Math.ceil(centavos / 100_000) * 1000;
}

export function calcularRango(input: RangoInput): Rango {
  const margen = input.margenRegateoPct ?? MARGEN_REGATEO_DEFECTO;
  validarEntero('gastos', input.gastosCOP, { positivo: false });
  validarEntero('minutos', input.minutos, { positivo: true });
  validarEntero('tarifa', input.tarifaHoraCOP, { positivo: true });
  if (!Number.isFinite(input.recargoPct) || input.recargoPct < 0) throw new RangeError('recargo inválido');
  if (!Number.isFinite(margen) || margen < 0) throw new RangeError('margen inválido');

  const pisoCOP = input.gastosCOP + (input.minutos * input.tarifaHoraCOP) / 60;
  // Se suma el porcentaje (en vez de multiplicar por 1,x) para que nunca baje por coma flotante.
  const recomendadoCOP = pisoCOP + (pisoCOP * input.recargoPct) / 100;
  const abrirCOP = recomendadoCOP + (recomendadoCOP * margen) / 100;

  const piso = redondearPrecio(pisoCOP);
  const recomendado = redondearPrecio(recomendadoCOP);
  const abrir = redondearPrecio(abrirCOP);

  return {
    pisoCOP,
    recomendadoCOP,
    abrirCOP,
    mostrar: {
      pisoCOP: piso,
      recomendadoCOP: recomendado,
      abrirCOP: abrir,
      margenNegociacionCOP: abrir - piso,
    },
  };
}

/** Clasifica una contraoferta del cliente frente al rango. */
export function evaluarOferta(params: {
  ofertaCOP: number;
  gastosCOP: number;
  minutos: number;
  tarifaHoraCOP: number;
  rango: Rango;
}): EvaluacionOferta {
  const { ofertaCOP, gastosCOP, minutos, tarifaHoraCOP, rango } = params;
  validarEntero('oferta', ofertaCOP, { positivo: false });

  let franja: Franja;
  if (ofertaCOP < gastosCOP) franja = 'no_cubre_gastos';
  else if (ofertaCOP < rango.pisoCOP) franja = 'no_alcanza_meta';
  else if (ofertaCOP < rango.recomendadoCOP) franja = 'aceptable';
  else franja = 'buen_trato';

  return {
    franja,
    remuneracionHoraCOP: (ofertaCOP - gastosCOP) / (minutos / 60),
    faltanteCOP: Math.max(0, rango.pisoCOP - ofertaCOP),
    horasMaximas: Math.max(0, (ofertaCOP - gastosCOP) / tarifaHoraCOP),
  };
}
