/**
 * LECCIÓN 1 · Extraer información musical de las muestras
 * ---------------------------------------------------------
 * Aquí no hay nada del navegador: son funciones matemáticas puras que
 * reciben números y devuelven números. Eso las hace fáciles de probar y
 * de reutilizar (podrían correr igual en Node, en un Worker, etc.).
 *
 * De la forma de onda vamos a sacar tres cosas:
 *   - RMS       → "cuánto suena" (volumen percibido)
 *   - Decibelios→ el RMS en una escala que se parece a cómo oímos
 *   - Tono      → qué nota se está tocando/cantando (si hay una)
 */

/**
 * RMS = Root Mean Square (raíz de la media de los cuadrados).
 *
 * ¿Por qué no simplemente promediar las muestras? Porque la onda oscila
 * entre positivo y negativo y el promedio sería ~0 aunque suene fuerte.
 * Al elevar al cuadrado todo se vuelve positivo, promediamos, y la raíz
 * nos devuelve a la escala original. Resultado: 0 (silencio) a ~1 (saturado).
 *
 * @param {Float32Array} samples
 */
export function rms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/**
 * Convierte una amplitud lineal (0–1) a decibelios (dBFS).
 *
 * Nuestro oído es logarítmico: pasar de 0.01 a 0.02 se percibe como el
 * mismo "salto" que pasar de 0.1 a 0.2. Los decibelios capturan eso.
 * 0 dBFS = máximo posible; -60 dBFS ≈ silencio de sala.
 *
 * @param {number} amplitude
 */
export function toDb(amplitude) {
  // El 1e-8 evita log10(0) = -Infinity.
  return 20 * Math.log10(amplitude + 1e-8);
}

/**
 * Detección de tono por AUTOCORRELACIÓN.
 *
 * Idea: un sonido con tono se repite. Si la onda se repite cada T muestras,
 * al compararla consigo misma desplazada T muestras encajará casi perfecto.
 * Probamos muchos desplazamientos ("lags"), buscamos el que mejor encaja, y
 * la frecuencia es sampleRate / T.
 *
 * Funciona bien para voz, cuerdas, viento, piano (una nota a la vez).
 * Falla con acordes, percusión y ruido: ahí devolvemos null, que es
 * información útil también ("esto no tiene tono").
 *
 * @param {Float32Array} samples  Forma de onda.
 * @param {number} sampleRate     Muestras por segundo del AudioContext.
 * @param {object} [opts]
 * @param {number} [opts.minHz=30]     ≈ C1 (~33 Hz); requiere fftSize ≥ 4096.
 * @param {number} [opts.maxHz=2500]   ≈ por encima de C7 (~2093 Hz).
 * @param {number} [opts.minRms=0.01]  Por debajo de esto consideramos silencio.
 * @param {number} [opts.minClarity=0.8] Qué tan "convencidos" debemos estar (0–1).
 * @returns {{ hz: number, clarity: number } | null}
 */
export function detectPitch(samples, sampleRate, opts = {}) {
  const { minHz = 30, maxHz = 2500, minRms = 0.01, minClarity = 0.8 } = opts;

  // 1. Si casi no hay señal, no hay nada que detectar.
  if (rms(samples) < minRms) return null;

  const n = samples.length;
  // El lag más pequeño posible corresponde al tono más agudo, y viceversa.
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.floor(sampleRate / minHz), n - 1);

  // 2. Autocorrelación normalizada para cada lag en el rango.
  //    corr[lag] ∈ [-1, 1]: 1 significa "idéntica al desplazarse lag muestras".
  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < n - lag; i++) {
      const a = samples[i];
      const b = samples[i + lag];
      dot += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    corr[lag] = dot / (Math.sqrt(energyA * energyB) + 1e-12);
  }

  // 3. Buscar el PRIMER pico claro, no el más alto.
  //    Un tono de 220 Hz también correlaciona bien en 110 Hz (el doble de lag),
  //    así que si tomáramos el máximo global caeríamos una octava abajo.
  //    Recorremos de lag pequeño a grande y nos quedamos con el primer pico
  //    que supere el umbral.
  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const c = corr[lag];
    const isPeak = c > corr[lag - 1] && c >= corr[lag + 1];
    if (isPeak && c > minClarity) {
      bestLag = lag;
      bestCorr = c;
      break;
    }
  }
  if (bestLag === -1) return null;

  // 4. Interpolación parabólica: el pico real suele estar ENTRE dos lags
  //    enteros. Ajustamos una parábola a los tres puntos alrededor del pico
  //    y usamos su vértice. Esto afina mucho la precisión (fracciones de Hz).
  const y1 = corr[bestLag - 1];
  const y2 = corr[bestLag];
  const y3 = corr[bestLag + 1];
  const denom = y1 - 2 * y2 + y3;
  const offset = denom !== 0 ? (0.5 * (y1 - y3)) / denom : 0;
  const refinedLag = bestLag + offset;

  return { hz: sampleRate / refinedLag, clarity: bestCorr };
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * Convierte una frecuencia en Hz a nota musical.
 *
 * Referencia: A4 = 440 Hz = nota MIDI 69. Cada semitono multiplica la
 * frecuencia por 2^(1/12), así que el número de semitonos desde A4 es
 * 12 * log2(hz / 440). Los "cents" (centésimas de semitono) nos dicen si
 * estamos afinados: 0 = perfecto, ±50 = a medio camino de la nota vecina.
 *
 * @param {number} hz
 * @returns {{ name: string, octave: number, midi: number, cents: number, label: string }}
 */
export function hzToNote(hz) {
  const midiFloat = 69 + 12 * Math.log2(hz / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { name, octave, midi, cents, label: `${name}${octave}` };
}

/**
 * Planitud espectral a partir de un espectro en dB (getFloatFrequencyData).
 * ~0 = muy tonal (picos); ~1 = ruido plano (energía repartida).
 *
 * @param {Float32Array} spectrumDb
 */
export function spectralFlatness(spectrumDb) {
  let sum = 0;
  let logSum = 0;
  let n = 0;
  // Saltamos bins muy bajos (hum DC) y muestreamos para ir rápido.
  const step = Math.max(1, Math.floor(spectrumDb.length / 96));
  for (let i = 2; i < spectrumDb.length; i += step) {
    // dB → magnitud lineal aproximada
    const p = Math.pow(10, spectrumDb[i] / 20) + 1e-8;
    sum += p;
    logSum += Math.log(p);
    n++;
  }
  if (n < 2) return 0.5;
  const am = sum / n;
  const gm = Math.exp(logSum / n);
  return Math.max(0, Math.min(1, gm / (am + 1e-12)));
}

/**
 * Centroide espectral en Hz: "dónde está el centro de gravedad" del espectro.
 * Voz y piano suelen ser más bajos; platillos / sibilantes, más altos.
 *
 * @param {Float32Array} spectrumDb
 * @param {(i: number) => number} binToHz
 */
export function spectralCentroid(spectrumDb, binToHz) {
  let num = 0;
  let den = 0;
  for (let i = 1; i < spectrumDb.length; i++) {
    const mag = Math.pow(10, spectrumDb[i] / 20);
    num += binToHz(i) * mag;
    den += mag;
  }
  return den > 1e-12 ? num / den : 0;
}

/**
 * Flujo espectral: cuánto cambió la forma del espectro respecto al frame anterior.
 * Valores altos → ataques, percusión, gestos bruscos.
 *
 * @param {Float32Array} spectrumDb
 * @param {Float32Array | null} prevSpectrumDb
 */
export function spectralFlux(spectrumDb, prevSpectrumDb) {
  if (!prevSpectrumDb || prevSpectrumDb.length !== spectrumDb.length) return 0;
  let flux = 0;
  for (let i = 0; i < spectrumDb.length; i++) {
    // Trabajamos en magnitud lineal; solo sumamos subidas (ataques).
    const a = Math.pow(10, spectrumDb[i] / 20);
    const b = Math.pow(10, prevSpectrumDb[i] / 20);
    const diff = a - b;
    if (diff > 0) flux += diff * diff;
  }
  return Math.sqrt(flux / spectrumDb.length);
}

/**
 * Presencia de TIPOS de fuente (no nombres de instrumentos concretos).
 *
 * IMPORTANTE: esto NO dice "piano" ni "guitarra". Distinguir marcas de
 * instrumento con fiabilidad requiere un modelo entrenado (ML). Aquí
 * clasificamos COMPORTAMIENTO acústico, y las puntuaciones pueden ser
 * altas a la vez (voz + percusión, tonal + ruido, etc.).
 *
 * @param {object} args
 * @param {Float32Array} args.spectrum
 * @param {(i: number) => number} args.binToHz
 * @param {{ hz: number, clarity: number } | null} args.pitch
 * @param {number} args.rms
 * @param {Float32Array | null} args.prevSpectrum
 * @returns {{ voice: number, tonal: number, percussive: number, noise: number }}
 */
export function estimateSourcePresence({ spectrum, binToHz, pitch, rms: level, prevSpectrum }) {
  const silent = level < 0.008;
  if (silent) return { voice: 0, tonal: 0, percussive: 0, noise: 0 };

  const flat = spectralFlatness(spectrum);
  const centroid = spectralCentroid(spectrum, binToHz);
  const flux = spectralFlux(spectrum, prevSpectrum);
  // Normalizamos flujo de forma tosca: con dB float suele ser pequeño.
  const fluxN = Math.max(0, Math.min(1, flux * 8));
  const clarity = pitch?.clarity ?? 0;
  const hz = pitch?.hz ?? 0;

  // Ruido: espectro plano y poca claridad de tono.
  const noise = Math.max(0, Math.min(1, flat * 1.2 - clarity * 0.5));

  // Percusión: cambio brusco + poco tono sostenido + centroide a menudo alto.
  const percussive = Math.max(
    0,
    Math.min(1, fluxN * 1.4 * (1 - clarity * 0.6) + (centroid > 2500 ? 0.15 : 0))
  );

  // Tonal (instrumento / nota sostenida): tono claro, espectro no plano.
  const tonal = Math.max(0, Math.min(1, clarity * (1 - flat) * 1.15));

  // Voz: tono en rango típico de F0 hablado/cantado + algo de energía media.
  // (No prueba identidad; solo "parece voz".)
  let voice = 0;
  if (pitch && hz >= 80 && hz <= 450) {
    voice = Math.max(0, Math.min(1, clarity * 0.85 * (1 - flat * 0.5)));
  }

  return { voice, tonal, percussive, noise };
}
