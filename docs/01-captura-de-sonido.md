# Lección 1 · Captar el sonido de instrumentos y voz

Objetivo: que el navegador escuche el micrófono (o una interfaz de audio) y
podamos **ver** con precisión qué está llegando: cuánto suena, qué forma tiene
la onda, qué frecuencias contiene y qué nota se está tocando.

Todo lo que construyamos después (texturas, partículas, memoria visual) se
alimenta de los números que aprendemos a extraer aquí.

## Cómo fluye el sonido dentro del navegador

```
 micrófono ──► getUserMedia ──► MediaStream ──► AudioContext
                                                    │
                                     MediaStreamSourceNode
                                                    │
                                              AnalyserNode ──► readWaveform()  (tiempo)
                                                           ──► readSpectrum()  (frecuencia)
```

- `getUserMedia` pide permiso y devuelve un `MediaStream`: el cable.
- `AudioContext` es el estudio. Todo nodo de audio vive dentro de uno.
- Los **nodos** se conectan como pedales: `source.connect(analyser)`.
- `AnalyserNode` no altera el sonido, solo lo observa. Como no lo conectamos a
  `context.destination` (altavoces), no oímos nada y no hay feedback.

Archivo: `js/audio/capture.js`.

### Tres decisiones importantes

1. **Desactivar `echoCancellation`, `noiseSuppression`, `autoGainControl`.**
   Están pensados para videollamadas. Para música son destructivos: recortan
   armónicos y aplastan la dinámica.
2. **Arrancar desde un click.** Los navegadores bloquean el audio que arranca
   sin gesto del usuario. Por eso hay un botón.
3. **`fftSize = 2048`.** Es el tamaño de la "ventana" que analizamos cada vez.
   Más grande = mejor resolución en frecuencia pero más latencia. Más pequeño =
   más rápido pero más borroso. 2048 muestras a 48 kHz ≈ 43 ms de sonido.

## Dos maneras de mirar el mismo sonido

### Dominio del tiempo: la forma de onda

`readWaveform()` devuelve 2048 números entre −1 y 1: la posición de la
membrana del micrófono en cada instante. Es la representación más "física".

- Silencio → todo cerca de 0.
- Nota sostenida → un patrón que se repite (periódico).
- Percusión o ruido → irregular, sin repetición.

### Dominio de la frecuencia: el espectro

`readSpectrum()` devuelve 1024 valores en decibelios. El navegador aplicó una
**FFT** (transformada rápida de Fourier): descompone la onda en las
frecuencias puras que la forman. El valor `i` corresponde a la frecuencia
`i × sampleRate / fftSize`. Con 48 kHz y 2048: ≈ 23,4 Hz por bin.

Ese "23 Hz por bin" es la resolución. Dos notas graves separadas por menos de
eso se confunden. Por eso los graves son difíciles y por eso el espectro lo
dibujamos en **escala logarítmica**: cada octava ocupa el mismo ancho, como en
un piano.

Archivo: `js/ui/scopes.js`.

## Extraer información musical

Archivo: `js/audio/features.js`. Son funciones puras: entran números, salen
números. No dependen del navegador.

### Nivel: RMS y decibelios

`rms()` = raíz de la media de los cuadrados. Promediar las muestras
directamente daría ~0 (la onda oscila entre + y −); al elevar al cuadrado todo
es positivo. El resultado va de 0 a ~1.

`toDb()` lo pasa a decibelios: `20 · log10(rms)`. Nuestro oído es logarítmico,
y en dB un cambio de 6 dB "suena igual de grande" sea en pianissimo o en forte.
0 dBFS es el máximo digital; −60 dBFS es prácticamente silencio.

### Tono: autocorrelación

`detectPitch()` responde "¿qué nota es?" comparando la onda consigo misma
desplazada. Si el sonido se repite cada `T` muestras, al desplazarla `T`
encaja casi perfecto. Probamos todos los desplazamientos entre el tono más
agudo y el más grave que nos interesan, y elegimos el **primer** pico claro.

Por qué el primero y no el más alto: una nota de 220 Hz también encaja al
desplazarla el doble (110 Hz). Tomar el máximo global nos tiraría una octava
abajo.

Al final, una interpolación parabólica afina el resultado a fracciones de
muestra: pasamos de precisión de "unos Hz" a décimas de Hz.

Limitaciones honestas: funciona con una voz o un instrumento monofónico.
Con acordes o percusión devuelve `null`. Ese `null` también es información:
"esto no tiene tono definido", y más adelante lo usaremos.

### De Hz a nota

`hzToNote()` usa la referencia A4 = 440 Hz. Cada semitono multiplica la
frecuencia por 2^(1/12), así que `12 · log2(hz / 440)` da los semitonos de
distancia. Los **cents** (centésimas de semitono) dicen si estás afinado:
±10 cents es prácticamente perfecto, ±50 estás justo entre dos notas.

## El bucle

Archivo: `js/main.js`. `requestAnimationFrame` nos llama ~60 veces por
segundo. En cada llamada: leer → calcular → dibujar. Ese ritmo será el latido
de toda la obra.

Dos detalles de "usabilidad" que ya son ideas visuales:

- La marca de **pico** sube al instante y cae ~1 dB por frame. Sin eso, un
  golpe de 16 ms sería invisible.
- La **nota** se mantiene ~200 ms tras perder el tono, para que la lectura no
  parpadee entre `null` y valor.

Fíjate que ambas son formas de **memoria**. La propuesta artística habla de
acumular memoria visual: ya está empezando aquí, a pequeña escala.

## Ejercicios para afianzar

1. Canta una nota sostenida y mira la forma de onda: ¿ves la repetición?
   Ahora sopla o haz "shhh": ¿qué cambia?
2. Toca la misma nota en dos octavas. En el espectro, ¿a qué distancia están
   los picos? ¿Y los armónicos por encima de cada una?
3. Cambia `fftSize` a 512 y luego a 8192 en `capture.js`. ¿Qué pasa con la
   resolución del espectro y con la respuesta del medidor?
4. Baja `minClarity` a 0.6 en `detectPitch`. ¿Detecta más notas o más
   falsos positivos?

## Lo que viene

- **Lección 2:** energía por bandas (graves / medios / agudos) y detección de
  ataques (onsets). Es el vocabulario que el visual va a "escuchar".
- **Lección 3:** clasificar comportamiento: pico, sostenido, suave, silencio.
  Aquí entra separar **ruido** y **musical** en variables distintas
  (ver [diseño-ruido-vs-musica.md](diseno-ruido-vs-musica.md)).
  Las barras "Tipos de fuente" de la UI son un adelanto heurístico de eso.
- **Lección 4:** primer lienzo generativo que responde a ese vocabulario.

## Nota: instrumentos concretos

La sección **Instrumentos** usa un modelo ML en el navegador
(**AST** afinado en AudioSet, vía Transformers.js). Puede marcar varias
etiquetas a la vez (p. ej. piano + canto). No es perfecto: depende del
micrófono, la sala y ~1 s de audio reconocible. La primera carga necesita red.

Las barras **Tipos de fuente** siguen siendo heurística rápida (sin ML), útiles
como señales de bajo nivel para el visual futuro.
