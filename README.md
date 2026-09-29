# WhisperOfTheSound

Whisper of the Sound explora la relación entre sonido y materia visual. Cada interpretación genera un paisaje único en tiempo real: texturas que emergen, se deforman y desaparecen, guiadas por la energía, el ritmo y la memoria del sonido. La obra propone una experiencia donde el sonido no solo se escucha, sino que se vuelve visible.

El proyecto se construye por lecciones, cada una con su código comentado y su explicación en `docs/`.

## Cómo ejecutar

El código usa módulos ES (`import`/`export`) y el micrófono, así que hay que servirlo desde `localhost` (abrir el HTML con doble click no funciona).

```bash
# opción 1 (macOS ya trae Python)
python3 -m http.server 8080

# opción 2 (si tienes Node)
npx serve .
```

Luego abre <http://localhost:8080> en Chrome, Edge o Firefox.

## Estructura

```
index.html            página de la lección actual
css/style.css
js/
  main.js             orquesta todo: bucle de animación, UI
  audio/
    capture.js        abre el micrófono, expone forma de onda y espectro
    features.js       RMS, dB, tono, tipos de fuente (heurística)
    instruments.js    varios instrumentos a la vez (Transformers.js + AST/AudioSet)
  ui/
    scopes.js         osciloscopio, espectro y medidor (Canvas 2D)
docs/
  propuestaInicial.md concepto artístico
  01-captura-de-sonido.md  lección 1
  diseno-ruido-vs-musica.md  previsto: ruido ≠ musical (sin implementar aún)
```

La detección de instrumentos descarga un modelo desde Hugging Face la primera vez (hace falta red).

## Lecciones

1. [Captar el sonido de instrumentos y voz](docs/01-captura-de-sonido.md) ← actual
2. Energía por bandas y detección de ataques
3. Clasificar el comportamiento del sonido ([ruido vs musical](docs/diseno-ruido-vs-musica.md))
4. Primer lienzo generativo
