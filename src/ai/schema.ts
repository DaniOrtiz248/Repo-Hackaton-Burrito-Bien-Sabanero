import { z } from 'zod';
import type { Extraction } from '../types.js';

const entero = z.number().int().nonnegative();

export const extractionSchema = z.object({
  modo: z.enum(['trabajo_terminado', 'cotizacion']),
  producto: z.string().nullable().describe('Prenda u objeto bordado, en pocas palabras. null si no se dice.'),
  cantidad: z.number().int().positive().nullable().describe('Unidades del lote. null si no se dice.'),
  esLote: z.boolean().nullable().describe('true si el trabajo/pago es por varias unidades juntas.'),
  minutos: entero
    .nullable()
    .describe('Duración TOTAL en minutos. null si no se puede saber sin suponer (p. ej. «tres tardes» sin horas).'),
  gastos: z
    .array(
      z.object({
        nombre: z.string().describe('Qué se compró o pagó: hilos, tela, transporte…'),
        categoria: z.enum(['material', 'transporte', 'otro']),
        importeCOP: entero.nullable().describe('Importe CONSUMIDO en pesos. null si no se sabe cuánto se consumió.'),
        consumido: z.enum(['total', 'parcial']).nullable(),
        aportadoPorCliente: z.boolean().describe('true si el material lo puso el cliente.'),
      }),
    )
    .describe('Cada gasto por separado. Vacío si no se mencionan gastos.'),
  pagos: z
    .array(
      z.object({
        tipo: z.enum(['total', 'anticipo', 'saldo']),
        importeCOP: entero.nullable(),
      }),
    )
    .describe('Pagos recibidos. Si hay un total que ya incluye el anticipo, poner solo el total.'),
  ofertaCOP: entero.nullable().describe('Precio que ofrece el cliente en una negociación. null si no hay.'),
  sugerenciasVisuales: z
    .object({
      tecnica: z.string().optional(),
      complejidad: z.enum(['baja', 'media', 'alta']).optional(),
      cobertura: z.string().optional(),
      zona: z.string().optional(),
      colores: z.number().int().nonnegative().optional(),
    })
    .nullable()
    .describe('Solo si hay foto: lo que se ve, para que la artesana lo confirme.'),
  faltantes: z
    .array(z.object({ campo: z.string(), pregunta: z.string().describe('Pregunta corta y amable en español colombiano.') }))
    .describe('Datos necesarios que faltan, con una pregunta corta para cada uno.'),
  contradicciones: z.array(z.string()),
  porConfirmar: z.array(z.string()),
}) satisfies z.ZodType<Extraction>;

/** Quita palabras clave que la salida estructurada de Gemini no necesita o podría rechazar. Zod valida igual después. */
function limpiar(nodo: unknown): unknown {
  if (Array.isArray(nodo)) return nodo.map(limpiar);
  if (!nodo || typeof nodo !== 'object') return nodo;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(nodo)) {
    if (['$schema', 'exclusiveMinimum', 'exclusiveMaximum', 'maximum', 'minimum'].includes(k)) continue;
    out[k] = limpiar(v);
  }
  return out;
}

/** JSON Schema para la salida estructurada de Gemini. */
export const extractionJsonSchema = limpiar(z.toJSONSchema(extractionSchema)) as Record<string, unknown>;
