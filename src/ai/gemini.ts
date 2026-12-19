import { GoogleGenAI } from '@google/genai';
import type { Extraction } from '../types.js';
import { ExtractorError, type ExtractInput, type Extractor } from './extractor.js';
import { SYSTEM_PROMPT, buildTurn } from './prompt.js';
import { extractionJsonSchema, extractionSchema } from './schema.js';

const TIMEOUT_MS = 30_000;
/** Límite de datos en línea por solicitud a Gemini. */
const MAX_INLINE_BYTES = 18 * 1024 * 1024;
const MIMES = /^(audio\/(ogg|mpeg|mp4|aac|wav|webm|amr)|image\/(jpeg|png|webp))$/;

export function createGeminiExtractor(opts: { apiKey: string; model: string }): Extractor {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey });

  return {
    async extract(input: ExtractInput): Promise<Extraction> {
      const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [
        {
          // Todo lo que viene de la usuaria va como contenido (JSON), nunca dentro de la instrucción del sistema.
          text: buildTurn({
            modo: input.modo,
            etapa: input.etapa,
            campoPendiente: input.campoPendiente ?? null,
            preguntaAnterior: input.preguntaAnterior ?? null,
            borrador: input.borrador ?? null,
            mensaje: input.texto ?? null,
          }),
        },
      ];

      if (input.media) {
        // WhatsApp manda «audio/ogg; codecs=opus»: Gemini quiere el tipo sin parámetros.
        const mimeType = input.media.mimeType.split(';')[0]!.trim().toLowerCase();
        if (!MIMES.test(mimeType)) throw new ExtractorError('formato', `Formato no admitido: ${mimeType}`);
        if (input.media.data.byteLength > MAX_INLINE_BYTES) throw new ExtractorError('formato', 'Archivo demasiado grande');
        parts.push({ inlineData: { mimeType, data: input.media.data.toString('base64') } });
      }

      let ultimoError = 'sin respuesta';
      for (let intento = 0; intento < 2; intento++) {
        let texto: string | undefined;
        try {
          const res = await ai.models.generateContent({
            model: opts.model,
            contents: [{ role: 'user', parts }],
            config: {
              systemInstruction: SYSTEM_PROMPT,
              responseMimeType: 'application/json',
              responseJsonSchema: extractionJsonSchema,
              temperature: 0,
              abortSignal: AbortSignal.timeout(TIMEOUT_MS),
            },
          });
          texto = res.text;
        } catch (e) {
          const status = (e as { status?: number }).status;
          if (status === 429) throw new ExtractorError('cuota', 'Cuota de Gemini agotada');
          if (status === 400 || status === 401 || status === 403 || status === 404)
            throw new ExtractorError('config', `Gemini rechazó la solicitud (${status}). Revisa GEMINI_API_KEY y GEMINI_MODEL.`);
          throw new ExtractorError('red', e instanceof Error ? e.message : String(e));
        }

        try {
          const parsed = extractionSchema.safeParse(JSON.parse(texto ?? ''));
          if (parsed.success) return { ...parsed.data, modo: input.modo };
          ultimoError = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
        } catch {
          ultimoError = 'JSON inválido';
        }
      }
      throw new ExtractorError('formato', `Respuesta de Gemini no válida: ${ultimoError}`);
    },
  };
}
