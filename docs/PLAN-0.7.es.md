# baton 0.6.1 y 0.7: las reglas delante del coordinador, y lo que dejaron abierto r0 y r1

Cerrar los puntos de `docs/analysis/backlog-0.7.es.md` en dos entregas: primero **0.6.1**, con lo que hace cumplir lo que 0.6.0 ya manda, y después **0.7.0**, con las conductas nuevas. Salen de los runs `r0-kit-ia` y `r1-kit-ia` de MSG, del run que construyó 0.6 y de la salida de Opus 5.6 y Sonnet 5.6 el 2026-12-21.

baton: mode=normal delivery=pr base=main

## Ya decidido

- **La fuente es `docs/analysis/backlog-0.7.es.md`.** «Punto `n` (x)» es el punto `n` de su §5, sub-letra x. Cada parte lee enteros los puntos que le tocan: el detalle, las líneas y la prueba están ahí, y este plan solo reparte, ordena y fija lo que el backlog deja al plan. Si el plan y el backlog dicen cosas distintas, manda el plan.
- **Las referencias `archivo:línea` son de 0.6.0** (`5d749f1`). Una parte que llega después de otra busca la sección por su texto, no por el número.
- **Cómo se ejecuta.** Lo coordina el chat de planificación, y cada parte la implementa un subagente suyo, no una sesión de baton. La persona lo dejó a mi elección el 2026-12-21 («lanzalo con el modelo y effort el cual consideras mejor para cada parte», «sub chat tuyo o subagente como quieras»). La razón: está durmiendo, y con sesiones la app pararía el run en cada arranque desde un turno automático y en cada subida de esfuerzo (puntos 1 y 2).
  - Cada parte pasa una review de un subagente fresco, de solo lectura, que lee el diff entero, el backlog y las reglas, y corre los gates. Un NO vuelve al implementador, y la siguiente ronda la hace otro reviewer fresco. Ninguna parte se da por hecha sin un `Verdict: OK`.
  - Tras cuatro rondas sin OK, el coordinador decide y lo escribe: sube la fila, parte la parte en dos, o saca el sub-punto que no sale y lo pasa a 0.8 con su motivo.
  - Las partes 1, 5 y 7 llevan además un Critic en otro modelo, Fable 5.2. Antes de cada PR hay una review final del diff entero, también con su Critic. El Critic corre después del OK de la review; su FAIL vuelve al implementador, y lo corregido pasa otra review y otro Critic. Los tres encargos están en `.baton/runs/plan-0-7-es/`: `implementer.md`, `reviewer.md` y `critic.md`.
- **Entrega:**
  - El backlog y este plan van antes a `main`, para que toda rama y todo worktree los tengan.
  - Una rama por versión, `feat/0-6-1` y `feat/0-7-0`; la segunda sale de `main` con 0.6.1 ya fusionada.
  - **La versión sube en el primer commit de cada entrega** (partes 1 y 5), en `plugin.json` y `marketplace.json`. `propose` escribe en el estado la versión que corre (`state.mjs:1247`), así que una exigencia de 0.6.1 no salta en ninguna prueba mientras `plugin.json` diga 0.6.0.
  - Una PR por versión, que fusiono yo con un commit de merge, un tag `v0.6.1` / `v0.7.0` y una release de GitHub con sus notas. La persona lo autorizó («la PR te autorizo arprobarla y fusionarla tu, yo no la voy a revisar»).
  - Sin `--force`, sin borrar ramas, sin líneas de atribución.
- **Sin preguntas ni pausas.** Lo que una parte no pueda medir queda como `no medida`, con el motivo.
- **`C:\MSG` es de solo lectura**, y el run `correctivo-gen` sigue allí con baton 0.6.0: ninguna parte toca el plugin instalado (`~/.claude/plugins`).
- **D-11 revisado sigue en pie** (D-73): scripts pequeños de Node ≥ 18, sin dependencias, solo para estado, registros y aritmética, con sus pruebas en `scripts/test/`. Nada en segundo plano.
- **Compatibilidad del estado:**
  - Una exigencia nueva de `state.mjs` (2 c, 11) vale solo en un estado cuya versión de plugin es 0.6.1 o posterior: el script compara su `pluginVersion` número a número, sigue a un `upgrade`, y no pide nada a una versión nula o ausente.
  - El rechazo de 1 (b) vale en todo estado: 0.6.0 ya manda escribir ese `status: waiting`. El de 1 (e) es una regla nueva, y vale desde 0.7.0.
  - Un aviso nuevo (`eventSkill`, `startChain`, `startBelow`, `archiveDue`, `pushDue`) sale en cualquier estado, porque no rechaza nada.
  - Un campo nuevo de 0.7 es siempre opcional.
- **Gates**, en todas las partes: `claude plugin validate . --strict` y `node scripts/run-tests.mjs`, los dos con exit 0.
- **Cada parte cumple además el «Verificar» de sus sub-puntos** en el backlog, aunque su «Aceptación» no lo repita, salvo lo que dice «en el próximo run». Cada parte corre en el laboratorio lo que pide su «Aceptación»; lo demás que el backlog pide al laboratorio lo prueban la parte 4 (0.6.1) y la 10 (0.7).
- **Idiomas:** los archivos de baton (skills, prompts, agentes, plantillas, scripts, README, `docs/DECISIONS.md`, `docs/probes/`), en inglés. `docs/DESIGN.es.md`, `docs/analysis/` y este plan, en español.
- **Cada parte añade su entrada a `docs/DECISIONS.md`**, con el número reservado: la parte `n` escribe D-(102 + `n`), de D-103 a D-112. Una entrada que cambia otra anterior lo dice, y la anterior remite a ella.
- **La carpeta del run** es `.baton/runs/plan-0-7-es/` del checkout principal, fuera de git, también para una parte que trabaja en un worktree.
- **El laboratorio** es una copia del de 0.6, ya hecha, en `lab/` de esa carpeta: `make_lab.mjs`, `stub_app6.py`, `drive.mjs`, `ronda.md`, `stub_cron.py` y la semilla de los dos repos, `seed/`. El original, en `.baton/runs/plan-0-6-es/probes/`, se queda como está; `probes-6.md` cuenta cómo se usó. La parte 4 amplía la copia. Cada ronda lo monta en una carpeta temporal nueva, con el plugin exportado de la rama, y guarda su registro en `.baton/runs/plan-0-7-es/`.

### Lo que el plan fija donde el backlog lo dejaba abierto

- **Punto 0 (a), el recordatorio.** El campo de la salida es `eventSkill`, una frase. Lo escribe la parte 1, que es la que toca `state.mjs`; las seis líneas de las skills son de la parte 2.
- **Punto 0 (a), los avisos.** Todo aviso y rechazo nuevo de `state.mjs` nombra el campo, su forma y el título de la sección que lo manda, en una frase que se entiende sin tener la skill delante.
- **Punto 0 (b), el corte de `event/SKILL.md`.** Salen a archivos propios, junto a `deliver.md` y `close.md`:

  | Archivo | Lo que lleva |
  |---|---|
  | `done.md` | las comprobaciones de un `done` y lo que decide la parte siguiente |
  | `start.md` | «The next part's session» entera, con la cadena de un arranque rechazado, la tarjeta, el `cwd`, las sesiones abiertas por adelantado, el check de máquina, las pausas `prep` y el límite de uso |
  | `stops.md` | `question`, `blocked` y `failed`, con el worker de pausas y `needs: coordinator`; lo que hace el vigilante con una parte parada; y «A file missing from workerRunDir» |
  | `archive.md` | «Archiving sessions» y «Terminal tabs» |
  | `answer.md` | «The person's answer» |
  | `reopen.md` | «Reopening a delivered run» |
  | `resume.md` | «Resuming» y «Resuming a paused run» |
  | `resources.md` | «Resources», que un run sin recursos no necesita |

  - `SKILL.md` se queda con lo que usa todo evento, también «State versions» y «Logging findings», y con una tabla que dice qué archivo pide cada caso. Del vigilante se queda cuándo mira y qué es estar parada. Medido sobre 0.6.0, se quedan unos 48 000 caracteres; con lo que añaden las partes 1 a 3 y la tabla, sale de la parte 5 con 54 000 como mucho, y nunca pasa de 60 000. Los caracteres se cuentan con `String.length` de JavaScript: el `wc -m` de Git Bash cuenta bytes.
  - Cada archivo se lee en el mensaje de lecturas del evento que lo pide, si no está ya entero en la conversación, como hoy `deliver.md`. A veces solo se sabe después de leer, y cuesta un mensaje de lecturas más: el vigilante que encuentra una parte parada o el límite de uso, una respuesta cuyo `waiting.kind` está solo en el estado, un `done` seguido de una pausa delegada con trabajo o que el script rechaza por rondas agotadas, o un STATE que imprime `upgrade`. La parte 5 completa la lista desde el texto, la tabla los marca, y el recuento de `event/SKILL.md:11` los cuenta.
  - **Dos pruebas nuevas de la suite**, `scripts/test/skills.test.mjs`, lo vigilan desde entonces: ningún archivo de `skills/event/` pasa de 60 000 caracteres, y toda mención entre comillas del título de una sección de esa skill, en `skills/`, `prompts/`, `agents/`, `templates/`, `scripts/` y el README, nombra el archivo donde está hoy. Para un título que se queda en `SKILL.md`, vale como nombre `/baton:event`.
    - La prueba lleva un mapa explícito título → archivo, con todos los encabezados `##` y con los títulos en negrita que abren un párrafo («When the app will not start it», «Archiving sessions», «The account's usage limit»…): hoy hay 92 menciones de estos y más de 100 de los otros.
    - El mapa se comprueba contra los archivos: cada título abre un encabezado o un párrafo en el suyo, una sola vez, y en ningún otro de `skills/event/`; y ningún `##` falta en él. Un encabezado se compara solo con encabezados, y un título en negrita solo con párrafos que abren en negrita, sin su puntuación final. Los pasos numerados de «Reopening a delivered run» («1. Read, in one message», «2. Decide»), que se llaman como dos encabezados, quedan fuera del mapa.
    - Los títulos de un punto de una lista que otro sitio cita («a card still waiting», «Started») entran también en el mapa cuando la mención cambia de archivo.
    - Una mención dentro del propio archivo del título no necesita nombrarlo. Una que nombra otra skill u otro prompt con un título igual queda fuera, en una lista corta y explícita.
- **Punto 1 (a):** el campo de la salida es `startChain`, con `steps` (los pasos que quedan, en una frase cada uno) y `sessions` (`part`, `id`, `name`). No sale cuando la misma lista deja un `waiting` de otro `kind`: ahí la skill ya ha mandado escalar (`event/SKILL.md:331`). El rechazo de 1 (b) lleva el mismo texto.
- **Punto 2 (c):** el aviso es `startBelow`, con el esfuerzo pedido, el de la fila y el del coordinador.
- **Punto 5:** la lista es `archiveDue`, con `part`, `id` y `name`.
- **Punto 8 (b):** el límite es de 3 fines de turno seguidos o 30 minutos desde el primero, lo que llegue antes. El tercero ya no es silencioso: manda el mensaje. Los 30 minutos solo se miran cuando llega un fin de turno, porque nada los despierta (D-75). En r0 P2 fueron 27 en 78 minutos.
- **Punto 11, un caso más que el backlog.** Con `exit: 1`, el `done` pasa solo si el campo lleva las palabras de la persona (`"accepted": "<sus palabras>"`), con su fila en `decisions.md`. `event/SKILL.md:140` escala el segundo inventario fallido de una misma ronda, y la persona puede darlo por bueno (`supervisor.md:86`): sin este caso, el coordinador tendría que mentir en el campo o pedir una ronda que nadie quiere. Lo enseñan `event/SKILL.md:140` y `:151`.
- **Punto 11:** se exige `inventory`; lo mismo para `batches.mjs check` (3c) entra como campo opcional `batches`, sin exigirse, porque un exit 2 suyo no tiene hoy una salida escrita. Si viene, un `exit: 1` se trata como el del inventario, y un `exit: 2` pasa.
- **Punto 15 (a):** el aviso es `pushDue`. Un `waiting` cuyo `step` cambia pierde el `push` heredado del paso anterior: lo compara el script. Un `push` escrito en el mismo evento que cambia el `step` es del paso nuevo, y se queda.
- **Punto 4 (c)**, en dos. Entran en 0.7 `prompts/model-data.md`, con su prueba de precios, y el modelo y el esfuerzo en `findings.mjs log`. Quedan para 0.8:
  - la calibración, que no se puede medir antes del 2027-01-03;
  - la prueba de reviews pareadas, que cuesta unos 220 USD de cuota;
  - la métrica de escapes, que se calcula sobre hallazgos con modelo y esfuerzo, y no hay ninguno antes de 0.7.

### Lo que no entra

- **1 (c)**, la clase de worktree: espera a la prueba S2 en la app real, con la persona delante. Va al kit de la parte 10.
- **16 (b)** y las pruebas previas de 2 (b) y 2 (d): también al kit.
- **La calibración, la prueba pareada y la métrica de escapes de 4 (c):** 0.8.
- Lo que el backlog deja fuera o da a MSG.

## Entrega 1 — baton 0.6.1

## Parte 1 — El script recuerda y comprueba lo que las skills ya mandan

**Puntos:** 0 (a), el recordatorio `eventSkill`; 1 (a, b); 2 (c); 5; 11; 14 (b) y 15 (a).

Lo que tiene que hacer:
- **La versión `0.6.1`** en `plugin.json` y `marketplace.json`, en su primer commit, y los eventos `done` y `session` de las pruebas de hoy con los campos que la versión nueva exige. `templates/state.json` sube `pluginVersion` y su último `upgrade` a la vez, como pide el validador.
- **`scripts/state.mjs`**, con una prueba por comportamiento en `scripts/test/state.test.mjs`:
  - `eventSkill`, en la salida de `launch`, `next`, `reopen` y de un `session` que arranca una parte;
  - `startChain`, el aviso de 1 (a), y el rechazo de 1 (b), los dos en `applyFile`, sobre la lista entera de eventos;
  - `coordinator` exigido en un `session` con `start` `start_session` o `create_session`, y `startBelow` con `startEffort`;
  - `archiveDue`, con todas las exclusiones del punto 5;
  - `inventory` exigido en el `done`, con los cuatro casos del backlog y el de `accepted`, y `batches` opcional;
  - `pushDue`;
  - `logged` deja de escribirse.
- **Las líneas que enseñan cada campo**, las que nombra cada punto: en `skills/run/SKILL.md`, «Writing the state» (lo que imprime, el ejemplo, la tabla de campos) y los lotes del lanzamiento; en `skills/event/SKILL.md`, los eventos que los escriben; `skills/status/SKILL.md`, el cierre; y `templates/state.json` con `state-reopened.example.json`, salvo sus ids de modelo, que son de la parte 3.
- **La entrada de decisión**, con lo que cada comprobación ve y lo que no.

**Aceptación**
- La escritura de r1 de las 00:09:00Z del 12-21 (backlog, punto 1) se rechaza, con la cadena y la sesión de FIX-1 en el mensaje; con `status: waiting` añadido, pasa e imprime `startChain`; la lista de r0 de las 22:07:35Z pasa sin él.
- Pasan sin cambios las escrituras de `event/SKILL.md:294`, `:300`, `:318`, `:331`, `:392` y de `deliver.md:153`, cada una con su prueba; la de `:331`, además, sin imprimir `startChain`. Pasa también un `done` con `exit: 1` y `accepted`, y no pasa sin él.
- Las sesiones `-final`, `-close`, `-ci` y `-steps` no escriben ningún `done` de una parte que la exigencia de `inventory` rechace: el reviewer sigue cada una de esas escrituras en `deliver.md`, `close.md` y `skills/run/hooks.md`.
- Cada caso del «Verificar» de los puntos 0 (a), 2 (c), 5, 11, 14 (b) y 15 (a) que es de `state.mjs` tiene su prueba, también la de un estado de 0.6.0 que no se ve afectado.
- Ningún campo nuevo que el script exija falta en la línea de la skill que manda escribir ese evento: la entrada de decisión lleva la tabla campo → líneas.
- Los dos gates, con exit 0.

## Parte 2 — La skill de eventos cargada, y las llamadas a la app como la app las pide

**Puntos:** 0 (a), 2 (a), 8 (a), 10 (a), 13, 15 (b) y 16 (a).

Lo que tiene que hacer:
- **0 (a):** la regla de carga, con las mismas palabras, en `run/SKILL.md:12` y `:265` (que pasa de Read a la herramienta Skill), en `status/SKILL.md:33`, `:55` y `:59` y en `event/SKILL.md:9`; y una tabla corta junto a esta última, que dice qué sección pide cada caso.
- **2 (a):** la nota de la propuesta y las tres frases que hablan de sesiones reutilizadas o abiertas por adelantado (`event/SKILL.md:266`, el final de `models.md:70` y `run/SKILL.md:291`).
- **8 (a):** la regla 9 nombra el `Monitor`.
- **10 (a):** la carpeta de una ronda por `claude -p`, las lecturas con `git -C` y las reglas de los gates, en `implementer.md`, `agents/reviewer.md` y `templates/brief.md`. La regla de un gate con `cd`, prefijo o expansión se dice con las mismas palabras en los tres; lo que solo toca a la sesión que lanza la ronda va solo en `implementer.md`.
- **13:** la etiqueta de `get_session` desde la primera llamada, en todos los sitios de la lista, y la documentación.
- **15 (b):** qué se escribe sin herramienta de push.
- **16 (a):** las filas de `docs/probes/0.6-app-results.md`, y la entrada de decisión que corrige la causa de «live work» y la primera llamada de D-100.

**Aceptación**
- `git grep -n -e archive_session -e clear_session -e set_session_effort -e set_session_model -e stop_session -- skills prompts`: cada sitio que manda una llamada dice que lleva `session`, y de dónde sale la etiqueta. La entrada de decisión lleva la tabla sitio → lectura, y el reviewer la coteja con el grep y con la lista del punto 13. Solo quedan sin ella los sitios que no mandan llamar (listas de herramientas, historia).
- `git grep -n -e "once per conversation" -e "already in this conversation" -- skills`: ninguna línea sobre la skill de eventos deja pasar por cargada una copia cortada, un trozo ni un Read. `run/SKILL.md` ya no manda leerla con Read.
- Las primeras 60 000 letras de `run/SKILL.md` y de `event/SKILL.md` contienen, cada una, la orden de cargar o releer la skill de eventos.
- Cada fila nueva de `0.6-app-results.md` cita su fuente, y el reviewer las coteja con los transcripts.
- Los dos gates, con exit 0.

## Parte 3 — Los modelos de hoy, y tres scripts

**Puntos:** 4 (a), 14 (a) y 14 (c).

Lo que tiene que hacer:
- **4 (a):** los ids, nombres, fechas y precios de Opus 5.6 y Sonnet 5.6 en todos los sitios de la lista; la regla de la herencia de versión en `models.md`; Claude Code 2.1.354 como mínimo en el README; y la lectura de caché de Haiku, de Fable y Mythos 5.1 y de la fila genérica de los dos.
- **14 (a):** `addressesIn` descarta una parte local vacía.
- **14 (c):** `findings.mjs log` con `--state`, su salida 2 con otra ruta, y las líneas de `event/SKILL.md` y `deliver.md` que lo llaman.

**Aceptación**
- `git grep -n -e "opus-5-5" -e "sonnet-5-5" -e "Opus 5\.5" -e "Sonnet 5\.5"` solo da pruebas, sondas, historia (`docs/`, y en el README las secciones de versiones anteriores) y las comparaciones que nombran 5.5 a propósito.
- `usage.test.mjs` cobra un mensaje de `claude-opus-5-6` y otro de `claude-sonnet-5-6` a su precio de lista, y la lectura de caché según la página *Pricing*: Haiku a 0,01 y 0,05, Fable 5.1 a 0,25, Fable 5 a 1 y Fable 5.2 a 0,20.
- `findings.mjs log` con otra ruta no escribe nada, imprime la buena y sale con 2.
- Los dos gates, con exit 0.

## Parte 4 — La ronda de 0.6.1 y la documentación

Lo que tiene que hacer:
- **El laboratorio, ampliado** en su copia: la etiqueta de `get_session` exigida en las cinco herramientas, con su campo `session`; un `get_usage` con el medidor de Fable; los ids de 5.6; y la negativa de Remote Control de r1, a elegir, además de la del turno automático.
- **Una ronda en el laboratorio** con el plugin de la rama, de al menos tres partes, que ejercite lo que las pruebas de `state.mjs` no pueden ver: que el coordinador carga `/baton:event` antes de su primer evento (0 a); un arranque rechazado que llega a la tarjeta y después a la sesión viva (1); el hook de la etiqueta sobre las cinco herramientas, sin ninguna negativa (13); `archiveDue` vacío al cierre (5); `pushDue` apagado tras un escalado, y sin herramienta de push, `push` no repetido en la misma cuenta (15 a, b); y la nota de la propuesta con un chat en `high` y una fila `xhigh` (2 a).
- **El README** («What 0.6.1 fixes», «Upgrading» de 0.6.0 a 0.6.1, «Limits of the app»), y `docs/DESIGN.es.md`.
- **«Upgrading» dice cómo sigue un run de 0.6.0 en marcha**: qué cambia si se actualiza a mitad, y qué puede aplicar su coordinador a mano sin actualizar.

**Aceptación**
- El registro de la ronda, en `.baton/runs/plan-0-7-es/lab-0.6.1.md`, cita para cada punto de la lista la línea del transcript, de `decisions.md` o de `events.jsonl` del laboratorio que lo muestra, o dice que no se vio y por qué. La entrada de decisión lo resume, con el coste.
- (Lo comprueba el coordinador.) La review final del diff entero de la rama da `Verdict: OK`.
- Los dos gates, con exit 0, y la versión `0.6.1` en los dos archivos.

## Entrega 2 — baton 0.7.0

## Parte 5 — `event/SKILL.md` cabe entera tras una compactación

**Punto:** 0 (b).

Lo que tiene que hacer:
- La versión `0.7.0` en `plugin.json` y `marketplace.json`, en su primer commit.
- Partir `event/SKILL.md` como dice la tabla de arriba. Es un traslado: el texto de cada regla no cambia, salvo las referencias entre secciones («below», «above», «step 2», el título de una sección que ahora es un archivo).
- Actualizar toda referencia a una sección trasladada en `skills/`, `prompts/`, `agents/`, `templates/`, `scripts/` (también los mensajes de `state.mjs` de la parte 1) y el README. Las de `docs/DECISIONS.md` se quedan: son historia, y la entrada nueva dice dónde está hoy cada sección.
- La tabla de `SKILL.md` que dice qué archivo pide cada caso, en su primera mitad. El lote 4 del lanzamiento (`run/SKILL.md`) lee también `start.md`, que el lote 7 necesita, y `resources.md` cuando la primera parte tiene `uses`.
- `scripts/test/skills.test.mjs`, con las dos pruebas de arriba.

**Aceptación**
- `skills/event/SKILL.md` tiene como mucho 54 000 caracteres, y la prueba de los 60 000 pasa en todos los archivos de `skills/event/`.
- La prueba de las referencias falla cuando se le cambia a mano el archivo de una mención, y cuando una mención se queda sin archivo: el reviewer hace los dos cambios en una copia, uno sobre un encabezado y otro sobre un título en negrita. Falla también al mover una sección a otro archivo sin tocar el mapa.
- Un script de una sola vez, guardado en la carpeta del run, muestra que cada línea del `SKILL.md` anterior está en uno de los archivos, tal cual o cambiada. De las cambiadas da el diff palabra a palabra, y el reviewer las lee todas: solo cambia la referencia. También lista cada «above», «below», «step `n`» y «check `n`» de `skills/`, `prompts/`, `agents/`, `templates/`, `scripts/` y el README, y el reviewer mira cada una que habla de la skill de eventos: apunta a algo de su mismo archivo o nombra el otro.
- Los dos gates, con exit 0.

## Parte 6 — Las reglas de la tabla de modelos, con datos

**Puntos:** 4 (b), y de 4 (c) `model-data.md` y los hallazgos.

Lo que tiene que hacer:
- **`prompts/models.md`:** el punto de partida por modelo, con la frase que lo acota; el modelo de cada papel; el orden de una subida por modelo; las razones de coste, con su regla y sus †; los pesos; y un modelo nuevo sin datos.
- **`prompts/model-data.md`**, fechado: por modelo, su id, su alias, su precio, sus razones con sus fuentes y el aviso a los 45 días. `models.md` y los sitios que arrancan sesiones remiten a él.
- **La cuota:** `get_usage` en la propuesta, con su línea y la fila de reserva por encima del 40 % de Fable; en cada cambio de parte; y la pregunta antes de arrancar una fila Fable al 100 %.
- **Los prompts para Opus 5.6** (punto 4 b): `agents/reviewer.md` pide lo que dispara cada P1 y P2 y cómo se comprobó, con las sospechas aparte; `implementer.md` pesa el aviso de otro agente frente al plan, y da el bloque de resultado entero.
- **`implementer.md`:** releer la fila en el brief antes de una ronda en Fable o en un modelo exacto, y el coordinador que edita esa línea al cambiar una fila. Las docs de `reviewer_usage`.
- **`findings.mjs log`:** modelo y esfuerzo en cada hallazgo, opcionales al leer un registro viejo.
- El ejemplo de `run/SKILL.md` y el de un FIX, rehechos con los factores nuevos. `README.md:204-219`.

**Aceptación**
- Una prueba falla si un precio de `usage.mjs` no es el de `model-data.md`, o si un factor o una razón de `models.md` no es el suyo.
- Dos propuestas del laboratorio: dos partes del mismo tipo con trabajo distinto salen con filas distintas, cada una con su razón; y la tabla lleva la línea de cuota. La subida de una parte en Sonnet `high` propone Opus `medium`.
- `findings.test.mjs` lee un registro viejo, sin modelo ni esfuerzo, y uno nuevo con los dos.
- Los casos de un FIX del punto 4 (b) (los que ya no caben y los que ahora sí) salen del texto nuevo sin contradicción: la review los calcula uno a uno.
- Los dos gates, con exit 0.

## Parte 7 — Arranques, esfuerzo y despertares

**Puntos:** 1 (d, e), 2 (b), 2 (d) y 8 (b).

Lo que tiene que hacer:
- **1 (e):** la regla de la lista para `refused`, en `applyFile`, y las cinco líneas que la enseñan. **1 (d):** el título de una sesión viva que toma otra parte.
- **2 (b):** en el lanzamiento, las partes cuya fila pasa del chat toman primero los sitios de `openAhead`; un turno automático nunca llama a una subida, ni a un cambio de modelo, que la app vaya a preguntar; la subida pendiente se hace en el siguiente turno de la persona; y la nota que la persona aprueba lo dice.
- **2 (d):** el script compara el esfuerzo del coordinador leído en cada arranque con el del anterior, y avisa cuando baja de una fila pendiente; la línea lo dice y pide a la persona que lo restaure.
- **8 (b):** el despertar silencioso de un fin de turno con un `Monitor` propio, con su límite y su cuenta en el estado.

**Aceptación**
- Pruebas de `state.mjs`:
  - los casos de 1 (e) del «Verificar»;
  - el aviso de 2 (d) cuando el esfuerzo leído baja de una fila pendiente, y ninguno cuando no baja;
  - la cuenta de 8 (b) al llegar a 3 fines de turno y a 30 minutos, y su vuelta a cero.
- En el laboratorio, un plan cuya parte 4 pasa del chat, sin `openAhead` en el perfil: la propuesta la abre por adelantado, y con `openAhead: 0` ningún turno automático llama a la subida. Un fin de turno con un `Monitor` propio en marcha no se contesta ni se escala hasta el límite, y una sesión que se paró de verdad recibe el mensaje y después la ruta de siempre (8 b).
- `git grep` de `set_session_effort` y `set_session_model` en `skills/`: cada sitio que manda una llamada dice en qué turno vale, y ninguno contradice la regla.
- Los dos gates, con exit 0.

## Parte 8 — Critics y rondas

**Puntos:** 9, 10 (b, c, d) y 12.

Lo que tiene que hacer:
- **10 (b) primero, en vivo:** las cuatro pruebas de reglas con `claude -p`, y una ronda de `baton:reviewer` en Fable 5.2 por el Agent tool que corra los gates de su prompt. Su registro va a `docs/probes/0.7-rounds.md`. Si la ronda en Fable falla por cuota, 10 (c) entra igual con su respaldo, y queda `no medida`.
- **9:** `extraCriticRounds` por parte, y el límite en vigor, con su cuenta, en la salida del script. **12:** `when` en la fila de Critic y `criticSkipped` en el `done`.
- **10 (c):** la fila Fable por el Agent tool, con el modo nuevo de `cli-review.mjs` que comprueba los modelos del transcript y `claude -p` de respaldo. **10 (d):** la ronda repetida por un gate denegado.
- Las reglas de `implementer.md` sobre gates que las pruebas de 10 (b) desmientan se corrigen con lo medido.

**Aceptación**
- `docs/probes/0.7-rounds.md` tiene cada prueba con su comando, su regla y lo que salió.
- En el laboratorio, una ronda con otro modelo en su transcript se repite por `claude -p` (10 c); y una parte con un gate denegado en todas sus rondas lanza una más y solo una, y sin hueco lo declara (10 d).
- Pruebas de `state.mjs` para 9 y 12, y de `cli-review.mjs` para un transcript de un solo modelo, uno mezclado y uno vacío.
- El límite de una ronda se dice igual en `supervisor.md`, `implementer.md` y las skills: la review lo busca con `git grep criticRoundLimit`.
- Los dos gates, con exit 0.

## Parte 9 — La entrega: la CI, los skills por ruta y el informe

**Puntos:** 3, 6 y 7.

Lo que tiene que hacer:
- **3:** «the checks» tras toda entrega `pr`, sin `localCi` (las PR de una entrega parcial se siguen mirando con la final, `deliver.md:142`), con el FIX propuesto antes de decir «entregado» (el estado se escribe `delivered` como hoy, `deliver.md:154`, porque `reopen` solo se acepta desde ahí: es la línea la que no lo dice); y `runs-on` en `detect.md`.
- **6:** `repos[].reviewSkillsByPath` en el perfil, la propuesta y `detect.md`.
- **7:** `scripts/report.mjs`, que rehace la cabecera, «Cost», «What needed you» y «Observations» desde el estado, `events.jsonl`, `decisions.md` (de donde salen las filas `obs:`) y `usage.mjs`, en primer plano, sin tocar el resto del informe. Recibe como argumentos lo que solo da la app (`get_usage` y los títulos de los chats), y coteja `presses` con los mensajes de la persona en el transcript del coordinador. `deliver.md` manda correrlo en cada entrega.

**Aceptación**
- Pruebas de `report.mjs` sobre un estado con una reapertura y su reentrega: el FIX sale en «Cost», la cabecera está al día, y las secciones escritas a mano quedan byte a byte. Un `decisions.md` con filas `obs:` de dos clases da una línea por clase, con su cuenta, sus partes y un ejemplo.
- `deliver.md` corre «the checks» en toda entrega `pr` completa y en cada repo entregado, y solo la réplica depende de `localCi`. En una prueba seca con un `gh` falso en rojo y sin `localCi`, la línea sale con el FIX propuesto y no dice «entregado».
- `detect.md`, seguido sobre un workflow `ubuntu-latest` en Windows, propone un gate `ci` o `localCi`.
- En el laboratorio o en una prueba seca de la propuesta, una parte que toca una ruta con glob lleva su skill.
- Los dos gates, con exit 0.

## Parte 10 — La ronda de 0.7 y la documentación

Lo que tiene que hacer:
- **Una ronda en el laboratorio** de al menos cuatro partes, con modelos distintos: un coordinador que compacta o al que se le quita la skill a mitad, y lee el archivo que pide su evento (0 b); una parte abierta por adelantado por su esfuerzo (2 b); un Critic condicional que se salta con su motivo (12); y una reentrega con su informe rehecho (7).
- **`docs/probes/0.7-app.md`**, el kit para la persona: S2 con la tarjeta y Remote Control (1 c), el brazo de «live work» (16 b), el aviso de una subida y el esfuerzo del primer turno de trabajo de una parte abierta por adelantado (2 b), y el cambio de esfuerzo del chat, en el orden del backlog (2 d), cada prueba con sus llamadas y lo que decide.
- **La documentación:** «What 0.7 adds», «Not seen live», «Upgrading» de 0.6.1 a 0.7, y `docs/DESIGN.es.md`.

**Aceptación**
- El registro de la ronda, en `.baton/runs/plan-0-7-es/lab-0.7.md`, con las mismas reglas que el de la parte 4.
- (Lo comprueba el coordinador.) La review final del diff entero de la rama da `Verdict: OK`, y cada punto del backlog está hecho o en «Lo que no entra».
- Los dos gates, con exit 0, y la versión `0.7.0` en los dos archivos.

## Las filas

Mi recomendación por parte, con el trabajo que la decide. El chat coordina en Opus 5.6 `xhigh`.

| Parte | Qué hace | Implementador | Reviewer | Critic | Motivo |
|---|---|---|---|---|---|
| 1 | comprobaciones de `state.mjs` | Opus 5.6 high | Opus 5.6 high | Fable 5.2 high | una regla de más bloquea un run de noche: el riesgo está en las rutas que la escriben sin saberlo |
| 2 | texto de skills en unos 40 sitios | Opus 5.6 high | Opus 5.6 high | — | el fallo típico es una línea vieja que contradice a la nueva |
| 3 | ids, precios y dos arreglos | Opus 5.6 medium | Opus 5.6 medium | — | prescrito línea a línea, con pruebas |
| 4 | laboratorio y documentación | Opus 5.6 high | la review final | — | juzgar un transcript y contar solo lo visto |
| 5 | partir 173 000 caracteres | Opus 5.6 high | Opus 5.6 high | Fable 5.2 high | perder una regla no da ningún error: hay que buscarla |
| 6 | reglas de la tabla de modelos | Opus 5.6 high | Opus 5.6 high | — | aritmética y texto que se contradicen con facilidad |
| 7 | arranques y esfuerzo | Opus 5.6 high | Opus 5.6 high | Fable 5.2 high | el turno, el techo, la cuota y la cadena se cruzan: el riesgo es una ruta que nadie siguió, y eso lo ve mejor otro lector que más esfuerzo |
| 8 | rondas y Critics | Opus 5.6 high | Opus 5.6 high | — | pruebas en vivo y tres límites que tienen que cuadrar |
| 9 | CI, skills por ruta, informe | Opus 5.6 medium | Opus 5.6 high | — | código nuevo y aislado, con pruebas propias |
| 10 | laboratorio, kit y documentación | Opus 5.6 high | la review final | — | como la 4 |
| Finales | el diff entero de cada versión | — | Opus 5.6 high | Fable 5.2 high | dos lectores en modelos distintos antes de fusionar sin que la persona mire |

- **Sin cuota de Fable**, el Critic corre en Opus 5.6 `high`, y la entrada de decisión de la parte dice cuál corrió.
- **Las partes 1 y 3 van en paralelo**, cada una en su worktree. Comparten pocas líneas: `run/SKILL.md:64`, las dos plantillas de estado y el final de `DECISIONS.md`. Antes de la parte 2 el coordinador junta las dos ramas en `feat/0-6-1` y corre los dos gates sobre el resultado. Las demás van en orden.
