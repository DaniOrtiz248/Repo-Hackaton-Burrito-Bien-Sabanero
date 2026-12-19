// Sugerencia de horas a partir de trabajos propios terminados.
// Versión simplificada: compara por palabras del producto (los pesos por técnica,
// complejidad, cobertura y colores del plan quedan como mejora futura).
import { normalizar } from '../bot/entender.js';

export type TrabajoRef = {
  producto: string;
  fecha: string;
  cantidad: number;
  minutos: number;
  ilustrativo?: boolean;
};

export type Sugerencia = {
  /** Minutos sugeridos para todo el encargo, redondeados a media hora. */
  minutos: number;
  minPorUnidad: number;
  maxPorUnidad: number;
  referencias: (TrabajoRef & { minutosPorUnidad: number })[];
};

const VACIAS = new Set(['bordado', 'bordada', 'bordados', 'bordadas', 'para', 'con', 'grande', 'pequeno', 'pequena']);

function palabras(producto: string): Set<string> {
  return new Set(
    normalizar(producto)
      .replace(/[^a-zñ ]/g, ' ')
      .split(' ')
      .filter((w) => w.length >= 4 && !VACIAS.has(w))
      .map((w) => w.replace(/(es|s)$/, '')),
  );
}

/** Hasta 3 trabajos parecidos (los más recientes). null si no hay evidencia suficiente. */
export function sugerirMinutos(trabajos: TrabajoRef[], producto: string, cantidad: number): Sugerencia | null {
  const clave = palabras(producto);
  if (clave.size === 0 || cantidad <= 0) return null;

  const refs = trabajos
    .filter((t) => t.cantidad > 0 && t.minutos > 0 && [...palabras(t.producto)].some((w) => clave.has(w)))
    .slice(0, 3)
    .map((t) => ({ ...t, minutosPorUnidad: t.minutos / t.cantidad }));
  if (refs.length === 0) return null;

  const porUnidad = refs.map((r) => r.minutosPorUnidad);
  const promedio = porUnidad.reduce((a, b) => a + b, 0) / porUnidad.length;
  return {
    minutos: Math.max(30, Math.round((promedio * cantidad) / 30) * 30),
    minPorUnidad: Math.min(...porUnidad),
    maxPorUnidad: Math.max(...porUnidad),
    referencias: refs,
  };
}
