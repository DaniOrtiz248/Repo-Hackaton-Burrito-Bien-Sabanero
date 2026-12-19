import type { Extraction } from '../types.js';
import type { PromptTurn } from './prompt.js';

export type ExtractInput = {
  modo: PromptTurn['modo'];
  /** captura (relato o respuesta a una pregunta), correccion o negociacion. */
  etapa: PromptTurn['etapa'];
  /** Campo que el bot estaba preguntando, si había uno. */
  campoPendiente?: string | null;
  preguntaAnterior?: string | null;
  /** Texto o caption de la artesana. */
  texto?: string;
  /** Audio o imagen en memoria. No se guarda. */
  media?: { data: Buffer; mimeType: string };
  /** Borrador actual en forma de Extraction (nunca la sesión completa). */
  borrador?: Extraction | null;
};

export interface Extractor {
  extract(input: ExtractInput): Promise<Extraction>;
}

export type MotivoFallo = 'cuota' | 'red' | 'formato' | 'config';

export class ExtractorError extends Error {
  constructor(public motivo: MotivoFallo, mensaje: string) {
    super(mensaje);
    this.name = 'ExtractorError';
  }
}
