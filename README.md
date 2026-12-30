# WeirdDream

Versión web jugable de WeirdDream, un juego de terror dreamcore en primera persona.

## Qué incluye

- 1000 niveles completos en `levels.json`, con su rejilla, pasillos, inicio, salida, categoría y ambiente.
- Vista en primera persona con controles táctiles grandes, pensada primero para el teléfono.
- Una criatura alta de ojos ámbar que persigue al jugador por los pasillos.
- Botón de disparo, modo correr, linterna, minimapa y mapa completo.
- Progreso guardado en el navegador (`localStorage`).
- Sonidos sintetizados con Web Audio: ambiente, pasos, disparo y avisos. Se pueden silenciar.

## Cómo jugar

1. Pulsa **Jugar** (o elige cualquier nivel del 1 al 1000).
2. Gira con los botones ‹ ›, desliza en la pantalla, o usa WASD / flechas.
3. Avanza hasta encontrar la puerta ámbar.
4. Si la criatura está cerca y frente a ti, usa **Disparar** o Espacio. Tiene 3 de vida y luego reaparece lejos.
5. Si te alcanza, el nivel empieza otra vez.

En el selector de la pantalla inicial puedes saltar a cualquier nivel, avanzar de 10 en 10 o ir al primer nivel de cada tipo de lugar: Hotel, Escuela, Apartamentos, Casas, Centro comercial, Hospital, Oficinas, Recreo, Transporte y Otros lugares.

## Publicación

Esta carpeta es un sitio estático pensado para GitHub Pages: no necesita servidor ni compilación.

```bash
npx serve .
# o publica la carpeta en GitHub Pages
```

## Nota sobre el origen

Los 1000 niveles vienen de los planos preparados para el proyecto original de WeirdDream. Esta es una adaptación web jugable y autónoma, sin Unreal Engine, para poder jugarla desde el navegador del teléfono. Los niveles conservan nombre, categoría, tamaño, inicio, salida y pasillos de los datos originales.
