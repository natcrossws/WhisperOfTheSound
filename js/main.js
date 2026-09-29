/**
 * LECCIÓN 1 · Punto de entrada
 * -----------------------------
 * Aquí conectamos las piezas:
 *   capture.js      → muestras crudas
 *   features.js     → RMS, tono, tipos de fuente (heurística)
 *   instruments.js  → varios instrumentos a la vez (YAMNet / ML)
 *   scopes.js       → dibujo
 */

import { AudioCapture } from "./audio/capture.js";
import {
  rms,
  toDb,
  detectPitch,
  hzToNote,
  estimateSourcePresence,
} from "./audio/features.js";
import { InstrumentDetector } from "./audio/instruments.js";
import { drawWaveform, drawSpectrum, drawMeter } from "./ui/scopes.js";

// ---------- Referencias al DOM ----------
const $ = (id) => document.getElementById(id);
const btnStart = $("btn-start");
const selDevice = $("sel-device");
const status = $("status");
const cvWave = $("cv-wave");
const cvSpec = $("cv-spectrum");
const cvMeter = $("cv-meter");
const outDb = $("out-db");
const outNote = $("out-note");
const outHz = $("out-hz");
const outCents = $("out-cents");
const barVoice = $("bar-voice");
const barTonal = $("bar-tonal");
const barPerc = $("bar-perc");
const barNoise = $("bar-noise");
const valVoice = $("val-voice");
const valTonal = $("val-tonal");
const valPerc = $("val-perc");
const valNoise = $("val-noise");
const instrumentsStatus = $("instruments-status");
const instrumentsList = $("instruments-list");

const capture = new AudioCapture();
const instruments = new InstrumentDetector();

// ---------- Estado que persiste entre frames ----------
let peakDb = -60;
let noteHold = null;
let noteHoldFrames = 0;
/** @type {Float32Array | null} */
let prevSpectrum = null;
const presenceSmooth = { voice: 0, tonal: 0, percussive: 0, noise: 0 };

function setPresenceBar(fillEl, valEl, key, raw) {
  presenceSmooth[key] = presenceSmooth[key] * 0.7 + raw * 0.3;
  const v = presenceSmooth[key];
  fillEl.style.width = `${Math.round(v * 100)}%`;
  valEl.textContent = v.toFixed(2);
}

function clearPresenceBars() {
  for (const k of Object.keys(presenceSmooth)) presenceSmooth[k] = 0;
  setPresenceBar(barVoice, valVoice, "voice", 0);
  setPresenceBar(barTonal, valTonal, "tonal", 0);
  setPresenceBar(barPerc, valPerc, "percussive", 0);
  setPresenceBar(barNoise, valNoise, "noise", 0);
}

function renderInstruments(results) {
  instrumentsList.innerHTML = "";
  if (!results.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = instruments.ready
      ? "Ninguno por encima del umbral… toca o canta."
      : "Modelo no cargado.";
    instrumentsList.appendChild(li);
    return;
  }
  for (const r of results) {
    const li = document.createElement("li");
    li.innerHTML = `<span>${r.name}</span><span class="score">${(r.score * 100).toFixed(0)}%</span>`;
    instrumentsList.appendChild(li);
  }
}

// ---------- Bucle principal ----------
function frame() {
  const waveform = capture.readWaveform();
  const spectrum = capture.readSpectrum();

  if (waveform && spectrum && capture.context) {
    const level = rms(waveform);
    const db = toDb(level);
    peakDb = db > peakDb ? db : Math.max(-60, peakDb - 1);
    outDb.textContent = db <= -60 ? "−∞" : db.toFixed(1);

    const pitch = detectPitch(waveform, capture.context.sampleRate);
    if (pitch) {
      noteHold = pitch;
      noteHoldFrames = 12;
    } else if (noteHoldFrames > 0) {
      noteHoldFrames--;
    } else {
      noteHold = null;
    }

    if (noteHold) {
      const note = hzToNote(noteHold.hz);
      outNote.textContent = note.label;
      outHz.textContent = `${noteHold.hz.toFixed(1)} Hz`;
      const sign = note.cents > 0 ? "+" : "";
      outCents.textContent = `${sign}${note.cents} cents`;
      outCents.style.color = Math.abs(note.cents) <= 10 ? "#22c55e" : "#eab308";
    } else {
      outNote.textContent = "—";
      outHz.textContent = "";
      outCents.textContent = "";
    }

    const presence = estimateSourcePresence({
      spectrum,
      binToHz: (i) => capture.binToHz(i),
      pitch,
      rms: level,
      prevSpectrum,
    });
    setPresenceBar(barVoice, valVoice, "voice", presence.voice);
    setPresenceBar(barTonal, valTonal, "tonal", presence.tonal);
    setPresenceBar(barPerc, valPerc, "percussive", presence.percussive);
    setPresenceBar(barNoise, valNoise, "noise", presence.noise);

    // Instrumentos (ML): acumular audio y clasificar sin bloquear el frame.
    if (instruments.ready) {
      instruments.pushWaveform(waveform, capture.context.sampleRate);
      instruments.maybeClassify().then((results) => {
        renderInstruments(results);
        if (instruments.filled) {
          instrumentsStatus.textContent = results.length
            ? `${results.length} instrumento(s) · AST/AudioSet`
            : "Escuchando… (necesita ~1 s de audio)";
        } else {
          instrumentsStatus.textContent = "Llenando buffer (~1 s)…";
        }
      });
    }

    prevSpectrum = Float32Array.from(spectrum);

    drawMeter(cvMeter, db, peakDb);
    drawWaveform(cvWave, waveform);
    drawSpectrum(cvSpec, spectrum, (i) => capture.binToHz(i));
  } else {
    drawMeter(cvMeter, -60, -60);
    drawWaveform(cvWave, null);
    drawSpectrum(cvSpec, null, () => 0);
    clearPresenceBars();
    prevSpectrum = null;
  }

  requestAnimationFrame(frame);
}

// ---------- Dispositivos ----------
async function refreshDeviceList() {
  const devices = await AudioCapture.listInputDevices();
  const current = selDevice.value;
  selDevice.innerHTML = "";
  const optDefault = document.createElement("option");
  optDefault.value = "";
  optDefault.textContent = "Predeterminado del sistema";
  selDevice.appendChild(optDefault);
  for (const d of devices) {
    const opt = document.createElement("option");
    opt.value = d.deviceId;
    opt.textContent = d.label || `Entrada ${selDevice.options.length}`;
    selDevice.appendChild(opt);
  }
  if ([...selDevice.options].some((o) => o.value === current)) selDevice.value = current;
}

// ---------- Botón iniciar / detener ----------
async function toggleCapture() {
  btnStart.disabled = true;
  try {
    if (capture.running) {
      await capture.stop();
      instruments.reset();
      renderInstruments([]);
      instrumentsStatus.textContent = "Inactivo.";
      btnStart.textContent = "Activar entrada de audio";
      status.textContent = "Detenido.";
      selDevice.disabled = false;
      prevSpectrum = null;
    } else {
      status.textContent = "Pidiendo permiso al navegador…";
      await capture.start(selDevice.value || undefined);
      await refreshDeviceList();

      // Cargar clasificador de instrumentos (ML; necesita red).
      instrumentsStatus.textContent =
        "Descargando modelo de instrumentos (primera vez puede tardar)…";
      try {
        await instruments.load();
        instrumentsStatus.textContent = "Modelo listo · llenando buffer (~1 s)…";
      } catch (modelErr) {
        console.error(modelErr);
        instrumentsStatus.textContent =
          "No se pudo cargar el modelo (¿sin red?). El resto del análisis sigue.";
      }

      btnStart.textContent = "Detener";
      status.textContent = `Capturando a ${capture.context.sampleRate} Hz · FFT ${capture.fftSize} · tono ~C1–C7`;
      selDevice.disabled = true;
    }
  } catch (err) {
    console.error(err);
    status.textContent =
      err.name === "NotAllowedError"
        ? "Permiso denegado. Revisa el icono del micrófono en la barra del navegador."
        : `Error: ${err.message}`;
  } finally {
    btnStart.disabled = false;
  }
}

btnStart.addEventListener("click", toggleCapture);
navigator.mediaDevices.addEventListener("devicechange", refreshDeviceList);

refreshDeviceList();
renderInstruments([]);
requestAnimationFrame(frame);
