/**
 * Cola serial por clave (número de teléfono): los mensajes de una misma persona
 * se procesan en orden, sin pisarse el estado de la conversación.
 */
export function createKeyedQueue() {
  const colas = new Map<string, Promise<void>>();

  return function enqueue(key: string, tarea: () => Promise<void>): Promise<void> {
    const anterior = colas.get(key) ?? Promise.resolve();
    const siguiente = anterior.then(tarea, tarea).finally(() => {
      if (colas.get(key) === siguiente) colas.delete(key);
    });
    colas.set(key, siguiente);
    return siguiente;
  };
}

/** Recuerda los últimos ids procesados para ignorar reintentos de Meta. */
export function createDedupe(max = 5_000) {
  const vistos = new Set<string>();
  return function esNuevo(id: string): boolean {
    if (vistos.has(id)) return false;
    vistos.add(id);
    if (vistos.size > max) vistos.delete(vistos.values().next().value as string);
    return true;
  };
}
