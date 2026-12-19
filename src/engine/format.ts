// Formato colombiano para mostrar. Solo aquí se redondea.

function miles(n: number): string {
  return Math.abs(Math.round(n))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 165000 → "$165.000"; -65000 → "-$65.000". */
export function cop(n: number): string {
  const signo = Math.round(n) < 0 ? '-' : '';
  return `${signo}$${miles(n)}`;
}

/** 45.833 → "45,8 %". */
export function pct(n: number): string {
  return `${n.toFixed(1).replace('.', ',')} %`;
}

/** 720 → "12 h"; 690 → "11 h 30 min"; 45 → "45 min". */
export function duracion(minutos: number): string {
  const m = Math.round(minutos);
  const h = Math.floor(m / 60);
  const resto = m % 60;
  if (h === 0) return `${resto} min`;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

/** Horas con una cifra decimal si hace falta: 8 → "8", 7.5 → "7,5". */
export function horas(n: number): string {
  const r = Math.floor(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}
