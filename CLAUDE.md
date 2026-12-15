# Gym App — reglas para agentes

App Expo (React Native + TS) para registrar entrenamientos de gimnasio. V1: un usuario, sin login,
sin red, todo en SQLite local. Sin RPE, porcentajes ni periodización.

## Estructura (npm workspaces)

- `apps/mobile/` — FRONT: Expo + expo-router (`src/app/`), pantallas, componentes, tema.
- `packages/core/` — BACK: contratos, repos (memoria, SQLite), servicios de dominio, seed, export/import.
- `docs/` — `SCREENS.md` (spec de UI), `CONTRACTS.md`, `DECISIONS.md`, `PROGRESS.md`.

## Propiedad de carpetas

- Agente de front: solo `apps/mobile/`. Agente de back: solo `packages/core/` (salvo `src/contracts/`).
- `packages/core/src/contracts/` lo modifica SOLO el orquestador. Pedí cambios, no los hagas.
- El front importa solo desde `@gym/core` (nunca rutas internas).

## Restricciones duras

- Todo debe correr en **Expo Go**: solo módulos `expo-*` o libs JS puras / incluidas en Expo Go
  (ej. `react-native-svg`). Instalá con `npx expo install <pkg>` desde `apps/mobile`.
- Nunca `eas build` / `eas submit`. Nunca push a `main`, nunca `--force` sobre `main`.
- No desactivar CI ni tests.
- UI en español rioplatense (voseo). Código, nombres y commits en inglés.
- Datos: pesos en kg, fechas ISO, `ownerId`/`createdBy` = `"local-user"`.
- Cada mutación se persiste al instante (un entrenamiento se retoma si la app se cierra).

## Flujo

- Una rama por milestone: `back/<milestone>` o `front/<milestone>`. PRs chicos contra `main`.
- Antes de pushear: `npm run typecheck && npm run lint && npm run format:check && npm test`.
  Front además: `cd apps/mobile && npx expo export --platform ios`.
- Ambigüedad → decisión razonable + una línea en `docs/DECISIONS.md`.

## Requisitos permanentes

Valen para todas las tareas, incluidos los prompts que se les pasan a los subagentes.

- **Última tecnología:** siempre que sea posible, la última versión estable de Expo SDK, React Native,
  TypeScript, Node LTS y todas las dependencias. Expo Go de la App Store solo abre proyectos de la última
  SDK: quedarse atrás rompe la app en el iPhone.
- **Dependencias al día:** al empezar cualquier tarea grande, revisar `npm outdated` y actualizar lo que se
  pueda (con `npx expo install` para lo que gestiona Expo).
- **Cero warnings**, en la medida de lo posible, en todo: `npm install`, `tsc`, ESLint, tests, `expo-doctor`,
  `expo export`, los workflows de GitHub Actions y `eas update`. Se corrigen, no se silencian con flags
  (`--no-warnings`, `--loglevel=error`, `eslint-disable` en masa). Si uno no se puede eliminar (por ejemplo,
  viene de una dependencia de terceros sin arreglo), se documenta en `docs/DECISIONS.md`: cuál es, por qué no
  se puede eliminar y qué haría falta para sacarlo.
- **Nunca bajar de versión** para esquivar un problema sin anotarlo en `docs/DECISIONS.md`.

### Verificación contra el diseño

Vale para toda tarea que cree o cambie UI.

1. **Toda pantalla o componente creado o cambiado se compara contra su artboard** (`design/`, o el canvas si no
   está copiada) **antes de mergear.** Un PR de UI sin esa comparación no se mergea.
2. **Comparación visual lado a lado**, no solo leer código, con `tools/design-compare/` (ver su README):
   la artboard renderizada a 393 × 852 y la misma pantalla de la app en la vista web, al mismo tamaño y con datos
   parecidos. La imagen va a `docs/verificacion/<pr>/` y se linkea en el PR, con la lista de diferencias (ancho,
   padding, letra, colores, alineación, textos cortados): cada una es un **error** (se arregla) o una **diferencia
   justificada** (se anota en `docs/DECISIONS.md`).
3. **La vista web simula el iPhone:** insets de un iPhone actual (arriba 59, abajo 34) en
   `components/PreviewInsets.web.tsx`. Lo que no se puede simular (hojas nativas, vidrio de iOS 26) va a la lista de
   "mirar en el iPhone" de `docs/PROGRESS.md`.
4. **Contenido real y extremo:** nombres largos, 1 y 6 elementos, 1 y 6 vueltas, el máximo de series, estado vacío.
5. **El revisor pide los cambios antes de mergear** cuando detecta una diferencia: nada queda "para después".

### Consumo

El dueño tiene el plan Pro: el costo es un requisito más, como los tests o los warnings.

1. **Subagentes con modelo barato, siempre explícito** (`model` en cada llamada a Agent):
   `"sonnet"` por defecto (código de front y back); `"haiku"` para lo mecánico (renombres, seed, textos,
   mover archivos, docs, correr chequeos). Nunca `opus` ni `fable` en un subagente: sin `model` hereda el
   modelo caro del orquestador.
2. **Máximo 2 subagentes a la vez.** Si entra en un PR chico, un solo subagente, o el orquestador si son
   pocas líneas.
3. **Reusar antes que lanzar:** las correcciones van al mismo subagente con `SendMessage`.
4. **Prompts cortos y precisos:** archivos a tocar, artboard o sección de `S*` a seguir y definición de
   terminado. Nada de "leé todo el repo".
5. **El orquestador no reimplementa:** revisa el diff y corre los chequeos; solo hace arreglos chicos.
6. **Leer lo justo:** `grep` y solo las partes necesarias; no releer archivos grandes ni el diseño entero.
   Del canvas, solo las artboards de la tarea.
7. **Máximo 2 rondas de feedback por PR.** Si no converge, partirlo o arreglarlo el orquestador.
8. **Reportes breves:** en `PROGRESS.md`, lo necesario para retomar, no un relato.
9. **Al final de cada tarea**, una línea en `PROGRESS.md` con cuántos subagentes se lanzaron y con qué modelo.

### Lista de tareas en vivo

El dueño sigue el avance desde la lista de tareas al lado del chat: va siempre.

1. **Primero la lista:** al empezar cualquier pedido de más de un paso (prompt, arreglo o pregunta), lo primero es armar
   la lista con la herramienta de tareas, antes de leer código o lanzar subagentes.
2. **Una tarea por PR o por paso que el dueño entienda**, en castellano simple: «Arreglar superseries que se desarman»,
   no `fix/superseries-agrupado`.
3. **Siempre al final:** «Verificar contra el diseño» (si hay UI), «Mergear y desplegar» y «Actualizar PROGRESS.md con
   los pasos para el dueño».
4. **En vivo:** `in_progress` al empezar cada tarea, de a una por vez; `completed` apenas termina, no todas juntas al
   final.
5. **Si el plan cambia** (aparece un bug, algo se traba, el dueño pide otra cosa), se agregan o ajustan tareas en el
   momento.
6. **Trabado esperando al dueño** (una cuenta, un paso en Cloudflare): tarea «Esperando al dueño: …», abierta.
7. **Nunca hecha con tests fallando o a medias.**
8. **Varios prompts juntos:** una sola lista con todo, en el orden en que se van a hacer.
