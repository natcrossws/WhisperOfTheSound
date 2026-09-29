/**
 * LECCIÓN 1 · Visualizar lo que capturamos
 * -----------------------------------------
 * Estos dibujos son instrumentos de MEDICIÓN, no arte todavía. Sirven para
 * comprobar con los ojos que el audio llega bien y entender qué significa
 * cada número antes de convertirlo en algo visual y orgánico.
 *
 * Usamos Canvas 2D a pelo (sin librerías) para que veas el mínimo necesario.
 */

/** Ajusta el tamaño interno del canvas a su tamaño en pantalla (nitidez en retina). */
export function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // dibujamos en px CSS, no en px físicos
  return { ctx, width: rect.width, height: rect.height };
}

/**
 * OSCILOSCOPIO: la forma de onda en el tiempo.
 * Eje X = tiempo (≈ 40 ms con fftSize 2048 a 48 kHz), eje Y = amplitud (-1..1).
 * Una nota sostenida se ve como un patrón que se repite; el ruido, como pelusa.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Float32Array | null} waveform
 */
export function drawWaveform(canvas, waveform) {
  const { ctx, width, height } = fitCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  // Línea central (amplitud 0).
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  if (!waveform) return;

  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < waveform.length; i++) {
    const x = (i / (waveform.length - 1)) * width;
    const y = (0.5 - waveform[i] * 0.5) * height; // -1..1 → alto..bajo
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/**
 * ESPECTRO: cuánta energía hay en cada frecuencia.
 * Eje X = frecuencia en escala LOGARÍTMICA (así una octava ocupa siempre el
 * mismo ancho, como en un piano), eje Y = nivel en dB.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Float32Array | null} spectrum   Valores en dB (negativos).
 * @param {(i: number) => number} binToHz  Convierte índice de bin a Hz.
 * @param {number} [minDb=-100]
 * @param {number} [maxDb=-10]
 */
export function drawSpectrum(canvas, spectrum, binToHz, minDb = -100, maxDb = -10) {
  const { ctx, width, height } = fitCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  const fMin = 30;
  const fMax = 16000;
  const xForHz = (hz) => (Math.log(hz / fMin) / Math.log(fMax / fMin)) * width;

  // Rejilla: una línea por octava a partir de 55 Hz (A1), con etiqueta.
  ctx.font = "10px ui-monospace, monospace";
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  for (let hz = 55; hz < fMax; hz *= 2) {
    const x = xForHz(hz);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
    ctx.fillText(hz >= 1000 ? `${hz / 1000}k` : `${hz}`, x + 3, height - 4);
  }

  if (!spectrum) return;

  ctx.fillStyle = "rgba(167, 139, 250, 0.55)";
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let i = 1; i < spectrum.length; i++) {
    const hz = binToHz(i);
    if (hz < fMin || hz > fMax) continue;
    const x = xForHz(hz);
    const norm = (spectrum[i] - minDb) / (maxDb - minDb); // 0..1
    const y = height - Math.max(0, Math.min(1, norm)) * height;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
}

/**
 * MEDIDOR de nivel vertical, en dB.
 * @param {HTMLCanvasElement} canvas
 * @param {number} db          Nivel actual (dBFS, negativo).
 * @param {number} peakDb      Pico reciente (para la "aguja" que cae despacio).
 */
export function drawMeter(canvas, db, peakDb, minDb = -60, maxDb = 0) {
  const { ctx, width, height } = fitCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  const norm = (v) => Math.max(0, Math.min(1, (v - minDb) / (maxDb - minDb)));

  // Fondo.
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 0, width, height);

  // Barra: verde → amarillo → rojo según el nivel.
  const h = norm(db) * height;
  const grad = ctx.createLinearGradient(0, height, 0, 0);
  grad.addColorStop(0, "#22c55e");
  grad.addColorStop(0.75, "#eab308");
  grad.addColorStop(1, "#ef4444");
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - h, width, h);

  // Marca del pico.
  const py = height - norm(peakDb) * height;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, py - 1, width, 2);
}
