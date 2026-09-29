# Diseño previsto · Ruido vs sonido musical

**Estado:** contemplado, aún no implementado.
No cambia la captura: el micrófono sigue oyendo todo. La separación ocurre
al **interpretar** el mismo stream en dos señales distintas.

## Idea

Una sola entrada → dos variables (o dos ramas del análisis):

| Variable | Qué representa | Uso visual (futuro) |
|----------|----------------|---------------------|
| `musical` | Señal con carácter tonal / ataque / cuerpo por bandas (voz, instrumento) | Materia principal: texturas, memoria, pintura |
| `noise` | Fondo o banda ancha (ventilación, calle, “shh”, ambiente) | Atmósfera, grano, disolución, contraste — no se ignora, se trata aparte |

Así el ruido no se “borra”: se **clasifica** y puede alimentar otro gesto visual.

## Cómo se distinguirían (heurísticas)

Sin ML, con lo que ya vamos a calcular:

1. **Piso ambiente** — nivel típico cuando no hay interpretación.
2. **Exceso (`rmsExcess`)** — cuánto está por encima del piso → candidato a `musical`.
3. **Planitud espectral** — alto ≈ ruido de banda ancha; bajo ≈ picos / tono.
4. **Claridad de tono / onsets** — refuerzan la rama `musical`.

Esquema conceptual (aún no existe en código):

```
features = {
  raw: { rms, spectrum, ... },      // siempre, diagnóstico
  musical: { rms, bands, pitch, onset, ... },
  noise:   { rms, flatness, ambient, ... },
}
```

## Qué no haremos

- No activar `noiseSuppression` del navegador (daña la música).
- No asumir que “ruido = basura”: en la obra puede ser textura.

## Cuándo implementarlo

Encaja en la **Lección 3** (clasificar comportamiento), cuando existan bandas
y ataques. Hasta entonces la Lección 1 sigue mostrando el audio crudo.
