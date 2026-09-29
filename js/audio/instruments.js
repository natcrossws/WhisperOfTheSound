/**
 * Identificación de varios instrumentos a la vez
 * ------------------------------------------------
 * Heurísticas (voz/tonal/percusión) no dan nombres de instrumento.
 * Aquí usamos un modelo ML en el navegador:
 *
 *   Transformers.js + AST fine-tuned en AudioSet
 *   (Xenova/ast-finetuned-audioset-10-10-0.4593)
 *
 * Entrada: ~1 s de audio a 16 kHz.
 * Salida: varias etiquetas con puntuación (pueden coexistir:
 * piano + canto + batería, etc.).
 *
 * La primera vez descarga el modelo (necesita red; puede tardar).
 */

/** Etiquetas AudioSet (inglés) → español. Solo estas se muestran. */
export const LABEL_ES = {
  Speech: "Habla",
  Singing: "Canto",
  Choir: "Coro",
  "Child singing": "Canto infantil",
  Humming: "Tarareo",
  "Musical instrument": "Instrumento (genérico)",
  "Plucked string instrument": "Cuerda pulsada",
  Guitar: "Guitarra",
  "Electric guitar": "Guitarra eléctrica",
  "Bass guitar": "Bajo",
  "Acoustic guitar": "Guitarra acústica",
  Banjo: "Banjo",
  Ukulele: "Ukelele",
  "Keyboard (musical)": "Teclado",
  Piano: "Piano",
  "Electric piano": "Piano eléctrico",
  Organ: "Órgano",
  Synthesizer: "Sintetizador",
  Percussion: "Percusión",
  "Drum kit": "Batería",
  Drum: "Tambor",
  "Snare drum": "Caja / snare",
  "Bass drum": "Bombo",
  Tabla: "Tabla",
  Cymbal: "Platillo",
  "Hi-hat": "Hi-hat",
  Tambourine: "Pandereta",
  "Mallet percussion": "Percusión de baquetas",
  "Marimba, xylophone": "Marimba / xilófono",
  Orchestra: "Orquesta",
  "Brass instrument": "Metales",
  Trumpet: "Trompeta",
  Trombone: "Trombón",
  "Bowed string instrument": "Cuerda frotada",
  "Violin, fiddle": "Violín",
  Cello: "Violonchelo",
  "Double bass": "Contrabajo",
  "Wind instrument, woodwind instrument": "Viento / madera",
  Flute: "Flauta",
  Saxophone: "Saxofón",
  Clarinet: "Clarinete",
  Harp: "Arpa",
  Bell: "Campana",
  Harmonica: "Armónica",
  Accordion: "Acordeón",
};

/** Si el hijo está activo, ocultamos el padre. */
const PARENT_OF = {
  "Plucked string instrument": "Musical instrument",
  Guitar: "Plucked string instrument",
  "Electric guitar": "Guitar",
  "Bass guitar": "Guitar",
  "Acoustic guitar": "Guitar",
  Banjo: "Plucked string instrument",
  Ukulele: "Plucked string instrument",
  "Keyboard (musical)": "Musical instrument",
  Piano: "Keyboard (musical)",
  "Electric piano": "Keyboard (musical)",
  Organ: "Keyboard (musical)",
  Synthesizer: "Keyboard (musical)",
  Percussion: "Musical instrument",
  "Drum kit": "Percussion",
  Drum: "Percussion",
  "Snare drum": "Drum",
  "Bass drum": "Drum",
  Tabla: "Percussion",
  Cymbal: "Percussion",
  "Hi-hat": "Percussion",
  Tambourine: "Percussion",
  "Mallet percussion": "Percussion",
  "Marimba, xylophone": "Mallet percussion",
  "Brass instrument": "Musical instrument",
  Trumpet: "Brass instrument",
  Trombone: "Brass instrument",
  "Bowed string instrument": "Musical instrument",
  "Violin, fiddle": "Bowed string instrument",
  Cello: "Bowed string instrument",
  "Double bass": "Bowed string instrument",
  "Wind instrument, woodwind instrument": "Musical instrument",
  Flute: "Wind instrument, woodwind instrument",
  Saxophone: "Wind instrument, woodwind instrument",
  Clarinet: "Wind instrument, woodwind instrument",
  Harp: "Musical instrument",
  Harmonica: "Musical instrument",
  Accordion: "Musical instrument",
};

const TARGET_SR = 16000;
/** ~1 s de audio para el clasificador. */
const WINDOW_SAMPLES = 16000;

const MODEL_ID = "Xenova/ast-finetuned-audioset-10-10-0.4593";

/**
 * Remuestreo lineal hacia 16 kHz.
 * @param {Float32Array} input
 * @param {number} fromRate
 * @param {number} toRate
 */
export function resampleLinear(input, fromRate, toRate) {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const t = src - i0;
    out[i] = input[i0] * (1 - t) + input[i1] * t;
  }
  return out;
}

export class InstrumentDetector {
  constructor() {
    /** @type {((audio: Float32Array, opts?: object) => Promise<object[]>) | null} */
    this.classifier = null;
    this.ready = false;
    this.loading = false;

    this.ring = new Float32Array(WINDOW_SAMPLES);
    this.write = 0;
    this.filled = false;

    this.busy = false;
    this.lastClassifyAt = 0;
    this.intervalMs = 700;
    this.minScore = 0.08;
    this.maxLabels = 8;

    /** @type {Map<string, number>} */
    this.ema = new Map();
    /** @type {{ id: string, name: string, score: number }[]} */
    this.lastResults = [];
  }

  async load() {
    if (this.ready || this.loading) return;
    this.loading = true;
    try {
      const { pipeline, env } = await import(
        "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/+esm"
      );
      // Modelos desde Hugging Face, no desde disco local.
      env.allowLocalModels = false;
      // Un hilo WASM: más estable en páginas sencillas.
      if (env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }

      this.classifier = await pipeline("audio-classification", MODEL_ID, {
        quantized: true,
      });
      this.ready = true;
    } finally {
      this.loading = false;
    }
  }

  reset() {
    this.ring.fill(0);
    this.write = 0;
    this.filled = false;
    this.ema.clear();
    this.lastResults = [];
  }

  /**
   * @param {Float32Array} waveform
   * @param {number} sampleRate
   */
  pushWaveform(waveform, sampleRate) {
    const chunk = resampleLinear(waveform, sampleRate, TARGET_SR);
    for (let i = 0; i < chunk.length; i++) {
      this.ring[this.write] = chunk[i];
      this.write++;
      if (this.write >= WINDOW_SAMPLES) {
        this.write = 0;
        this.filled = true;
      }
    }
  }

  _window() {
    const out = new Float32Array(WINDOW_SAMPLES);
    const start = this.write;
    for (let i = 0; i < WINDOW_SAMPLES; i++) {
      out[i] = this.ring[(start + i) % WINDOW_SAMPLES];
    }
    return out;
  }

  /**
   * @returns {Promise<{ id: string, name: string, score: number }[]>}
   */
  async maybeClassify() {
    if (!this.ready || !this.classifier || !this.filled) return this.lastResults;
    const now = performance.now();
    if (this.busy || now - this.lastClassifyAt < this.intervalMs) {
      return this.lastResults;
    }

    this.busy = true;
    this.lastClassifyAt = now;
    try {
      const raw = await this.classifier(this._window(), {
        sampling_rate: TARGET_SR,
        top_k: 30,
      });

      // Decaer suavemente etiquetas que no aparecen en este frame.
      for (const [key, val] of this.ema) {
        this.ema.set(key, val * 0.85);
      }

      for (const item of raw) {
        const en = item.label;
        if (!(en in LABEL_ES)) continue;
        const score = Number(item.score) || 0;
        const prev = this.ema.get(en) ?? 0;
        this.ema.set(en, prev * 0.45 + score * 0.55);
      }

      // Limpiar EMA muy bajas.
      for (const [key, val] of [...this.ema.entries()]) {
        if (val < 0.02) this.ema.delete(key);
      }

      this.lastResults = this._pickActive();
      return this.lastResults;
    } catch (err) {
      console.error("Instrument classify:", err);
      return this.lastResults;
    } finally {
      this.busy = false;
    }
  }

  _pickActive() {
    /** @type {{ id: string, name: string, score: number }[]} */
    const candidates = [];
    for (const [id, score] of this.ema) {
      if (score >= this.minScore && LABEL_ES[id]) {
        candidates.push({ id, name: LABEL_ES[id], score });
      }
    }

    const active = new Set(candidates.map((c) => c.id));
    const filtered = candidates.filter((c) => {
      for (const [child, parent] of Object.entries(PARENT_OF)) {
        if (parent === c.id && active.has(child)) {
          const childScore = this.ema.get(child) ?? 0;
          if (childScore >= c.score * 0.65) return false;
        }
      }
      return true;
    });

    filtered.sort((a, b) => b.score - a.score);
    return filtered.slice(0, this.maxLabels);
  }
}
