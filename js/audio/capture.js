/**
 * LECCIÓN 1 · Captura de audio con la Web Audio API
 * ---------------------------------------------------
 * Este módulo tiene UNA sola responsabilidad: abrir el micrófono (o una
 * interfaz de audio) y darnos acceso a las muestras crudas de sonido.
 * No analiza nada, no dibuja nada. Eso lo hacen otros módulos.
 *
 * Conceptos clave que aparecen aquí:
 *
 *  1. getUserMedia  → pide permiso al usuario y devuelve un MediaStream
 *                     (el "cable" que trae el sonido del micrófono).
 *
 *  2. AudioContext  → el "estudio" donde se procesa el audio. Todo en la
 *                     Web Audio API vive dentro de un contexto.
 *
 *  3. Nodos         → el audio fluye por un grafo de nodos conectados,
 *                     como pedales de guitarra encadenados:
 *
 *                     [micrófono] → [AnalyserNode]
 *
 *                     El AnalyserNode no modifica el sonido; solo lo "mira"
 *                     y nos deja leer la forma de onda y el espectro.
 *
 *  4. sampleRate    → cuántas muestras por segundo (44100 o 48000 Hz).
 *                     Lo necesitaremos para convertir "muestras" en "Hz".
 */

export class AudioCapture {
  constructor() {
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {AnalyserNode | null} */
    this.analyser = null;
    /** @type {MediaStream | null} */
    this.stream = null;
    /** @type {MediaStreamAudioSourceNode | null} */
    this.source = null;

    /**
     * Tamaño de la ventana FFT. Debe ser potencia de 2.
     * - Más grande  → mejor resolución en frecuencia (distingue notas cercanas)
     *                 pero más latencia (tarda más en "ver" un cambio).
     * - Más pequeño → responde más rápido pero es más "borroso" en frecuencia.
     * 4096 (~85 ms a 48 kHz) permite detectar graves cerca de C1 (~33 Hz):
     * hace falta ver al menos ~2 ciclos de la onda dentro de la ventana.
     */
    this.fftSize = 4096;

    // Buffers reutilizables: los creamos una vez para no generar basura en cada frame.
    /** @type {Float32Array | null} Muestras de la forma de onda, valores entre -1 y 1. */
    this.waveform = null;
    /** @type {Float32Array | null} Espectro en decibelios (valores negativos, 0 dB = máximo). */
    this.spectrum = null;
  }

  get running() {
    return this.context !== null && this.context.state === "running";
  }

  /**
   * Lista los dispositivos de entrada de audio disponibles
   * (micrófono integrado, interfaz USB, etc.).
   *
   * Nota: el navegador oculta los nombres hasta que el usuario haya dado
   * permiso al menos una vez. Por eso primero pedimos acceso y luego listamos.
   */
  static async listInputDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === "audioinput");
  }

  /**
   * Arranca la captura. DEBE llamarse desde un gesto del usuario (un click):
   * los navegadores bloquean el audio que arranca solo, sin interacción.
   *
   * @param {string} [deviceId] Id del dispositivo elegido; si se omite, el navegador usa el predeterminado.
   */
  async start(deviceId) {
    if (this.running) return;

    // --- 1. Pedir el micrófono -------------------------------------------
    // Desactivamos los "arreglos" pensados para videollamadas. Para música
    // son perjudiciales: la cancelación de eco y la supresión de ruido
    // recortan armónicos, y el control automático de ganancia aplasta la
    // dinámica (el contraste entre pianissimo y forte).
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });

    // --- 2. Crear el contexto de audio -------------------------------------
    this.context = new AudioContext();

    // --- 3. Construir el grafo: micrófono → analizador ----------------------
    this.source = this.context.createMediaStreamSource(this.stream);

    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    // Suavizado entre frames del espectro (0 = crudo, 1 = congelado).
    // Un valor bajo nos deja ver los ataques; luego suavizaremos nosotros
    // cuando lo necesitemos, con más control.
    this.analyser.smoothingTimeConstant = 0.3;

    this.source.connect(this.analyser);
    // Fíjate: NO conectamos el analizador a `context.destination` (altavoces).
    // Solo queremos escuchar, no reproducir; si lo hiciéramos habría feedback.

    // --- 4. Reservar buffers -----------------------------------------------
    this.waveform = new Float32Array(this.analyser.fftSize);
    this.spectrum = new Float32Array(this.analyser.frequencyBinCount); // = fftSize / 2

    // Algunos navegadores crean el contexto en pausa; lo reanudamos.
    if (this.context.state === "suspended") await this.context.resume();
  }

  /** Detiene todo y libera el micrófono (la luz del mic se apaga). */
  async stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.context?.close();
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.context = null;
  }

  /**
   * Lee la forma de onda actual (dominio del TIEMPO).
   * Cada valor es la posición de la membrana del micrófono en un instante,
   * normalizada entre -1 y 1. Silencio = todos cerca de 0.
   */
  readWaveform() {
    if (!this.analyser || !this.waveform) return null;
    this.analyser.getFloatTimeDomainData(this.waveform);
    return this.waveform;
  }

  /**
   * Lee el espectro actual (dominio de la FRECUENCIA).
   * El AnalyserNode aplica una FFT internamente y nos devuelve, para cada
   * "bin" (franja de frecuencia), cuánta energía hay, en decibelios.
   * El bin i corresponde a la frecuencia: i * sampleRate / fftSize.
   */
  readSpectrum() {
    if (!this.analyser || !this.spectrum) return null;
    this.analyser.getFloatFrequencyData(this.spectrum);
    return this.spectrum;
  }

  /** Frecuencia (Hz) que representa el bin `i` del espectro. */
  binToHz(i) {
    if (!this.context) return 0;
    return (i * this.context.sampleRate) / this.fftSize;
  }
}
