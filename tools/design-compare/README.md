# Comparación contra el diseño

Herramienta de la regla "Verificación contra el diseño" de `CLAUDE.md`. Usa el Playwright preinstalado.

```bash
# 1. Qué teléfonos (393 × 852) tiene una artboard, con su etiqueta
node tools/design-compare/compare.cjs list design/SS2-Entrenando.dc.html
# 2. Captura de uno de ellos
node tools/design-compare/compare.cjs board design/SS2-Entrenando.dc.html 6 /tmp/diseno.png
# 3. La app en la vista web (insets de iPhone ya simulados), al mismo tamaño
cd apps/mobile && npx expo export --platform web --output-dir ../../dist-web && cd ../..
node tools/web-preview/serve.js "$PWD/dist-web" 8199   # y un script de Playwright a 393 × 852 que lleve a la pantalla
# 4. Lado a lado, con la barra de estado, la Dynamic Island y el home indicator encima de la app
node tools/design-compare/compare.cjs side /tmp/diseno.png /tmp/app.png docs/verificacion/<pr>/<pantalla>.png "Título"
```

En la imagen, las guías rosas punteadas marcan la safe area (59 arriba, 34 abajo): nada importante tiene que quedar
fuera de ellas. Cada imagen va a `docs/verificacion/<pr>/` con un `README.md` que lista las diferencias (error o
justificada).
