// Motor determinista. Sin IA. COP y minutos enteros; no se redondea hasta mostrar.

export class EntradaInvalida extends Error {
  constructor(public campo: string, mensaje: string) {
    super(mensaje);
    this.name = 'EntradaInvalida';
  }
}

export type Estado = 'alcanza' | 'cerca' | 'debajo' | 'no_cubre_gastos';

export type CalcInput = {
  /** Pago total recibido por el lote, en COP. */
  pagoCOP: number;
  /** C: materiales consumidos propios + gastos adicionales, en COP. */
  gastosCOP: number;
  /** Duración total del lote, en minutos. */
  minutos: number;
  /** T: tarifa objetivo personal por hora, en COP. */
  tarifaHoraCOP: number;
  /** Unidades del lote. Por defecto 1. */
  cantidad?: number;
};

export type CalcResult = {
  /** pago − C. Lo que queda para pagar el trabajo. */
  disponibleCOP: number;
  horas: number;
  /** R = (pago − C) / H. Remuneración efectiva por hora (no es utilidad neta). */
  remuneracionHoraCOP: number;
  /** Base = C + H × T. Lo que debió cobrar para cumplir la meta. */
  baseCOP: number;
  /** pago − base. Negativo = faltante. */
  brechaCOP: number;
  /** R / T × 100. */
  cumplimientoPct: number;
  estado: Estado;
  cantidad: number;
  minutosPorUnidad: number;
  pagoPorUnidadCOP: number;
};

export function validarEntero(campo: string, valor: number, { positivo }: { positivo: boolean }) {
  if (!Number.isFinite(valor) || !Number.isInteger(valor)) {
    throw new EntradaInvalida(campo, `${campo} debe ser un número entero`);
  }
  if (positivo ? valor <= 0 : valor < 0) {
    throw new EntradaInvalida(campo, `${campo} debe ser ${positivo ? 'mayor que cero' : 'cero o más'}`);
  }
}

export function estadoPorCumplimiento(pct: number): Estado {
  if (pct >= 100) return 'alcanza';
  if (pct >= 80) return 'cerca';
  if (pct >= 0) return 'debajo';
  return 'no_cubre_gastos';
}

/** Calcula cuánto quedó por hora en un trabajo terminado (por lote). */
export function calcularTrabajo(input: CalcInput): CalcResult {
  const cantidad = input.cantidad ?? 1;
  validarEntero('pago', input.pagoCOP, { positivo: false });
  validarEntero('gastos', input.gastosCOP, { positivo: false });
  validarEntero('minutos', input.minutos, { positivo: true });
  validarEntero('tarifa', input.tarifaHoraCOP, { positivo: true });
  validarEntero('cantidad', cantidad, { positivo: true });

  const horas = input.minutos / 60;
  const disponibleCOP = input.pagoCOP - input.gastosCOP;
  const remuneracionHoraCOP = disponibleCOP / horas;
  const baseCOP = input.gastosCOP + (input.minutos * input.tarifaHoraCOP) / 60;
  const brechaCOP = input.pagoCOP - baseCOP;
  const cumplimientoPct = (remuneracionHoraCOP / input.tarifaHoraCOP) * 100;

  return {
    disponibleCOP,
    horas,
    remuneracionHoraCOP,
    baseCOP,
    brechaCOP,
    cumplimientoPct,
    estado: estadoPorCumplimiento(cumplimientoPct),
    cantidad,
    minutosPorUnidad: input.minutos / cantidad,
    pagoPorUnidadCOP: input.pagoCOP / cantidad,
  };
}
