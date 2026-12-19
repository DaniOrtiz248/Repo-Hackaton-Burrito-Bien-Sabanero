// Contratos compartidos entre WhatsApp, bot, IA y motor.

/** Mensaje entrante normalizado desde el webhook de WhatsApp. */
export type InboundMessage = {
  /** wamid del mensaje, para deduplicar. */
  id: string;
  /** Número del remitente en formato E.164 sin '+'. */
  from: string;
  profileName?: string;
  timestamp?: number;
  kind: 'text' | 'audio' | 'image' | 'button' | 'list' | 'unsupported';
  /** Cuerpo del texto o caption de la imagen. */
  text?: string;
  /** id del botón o de la fila de lista que tocó la usuaria. */
  replyId?: string;
  /** Título del botón o fila tocada. */
  replyTitle?: string;
  media?: { id: string; mimeType: string };
};

/** Respuesta abstracta del bot. Se traduce a WhatsApp, consola o pruebas. */
export type BotReply =
  | { type: 'text'; body: string }
  /** Máximo 3 botones; título hasta 20 caracteres. */
  | { type: 'buttons'; body: string; buttons: { id: string; title: string }[] }
  /** Máximo 10 filas; título hasta 24 caracteres; descripción hasta 72. */
  | {
      type: 'list';
      body: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
    }
  /** Imagen generada en el servidor (se sube a WhatsApp y se envía por id). */
  | { type: 'image'; data: Buffer; mimeType: string; caption?: string };

/** Resultado de la extracción con IA. Todo dato ausente es null: ausente no es cero. */
export type Extraction = {
  modo: 'trabajo_terminado' | 'cotizacion';
  producto: string | null;
  cantidad: number | null;
  esLote: boolean | null;
  minutos: number | null;
  gastos: {
    nombre: string;
    categoria: 'material' | 'transporte' | 'otro';
    importeCOP: number | null;
    consumido: 'total' | 'parcial' | null;
    aportadoPorCliente: boolean;
  }[];
  pagos: { tipo: 'total' | 'anticipo' | 'saldo'; importeCOP: number | null }[];
  ofertaCOP: number | null;
  sugerenciasVisuales: {
    tecnica?: string;
    complejidad?: 'baja' | 'media' | 'alta';
    cobertura?: string;
    zona?: string;
    colores?: number;
  } | null;
  faltantes: { campo: string; pregunta: string }[];
  contradicciones: string[];
  porConfirmar: string[];
};
