# baton 0.5: lo que las retros de MSG dejaron abierto, el modelo exacto y el cierre como fase

Cerrar lo que las cuatro retros de MSG posteriores al plan de 0.4 dejaron parcial o abierto frente a 0.4.0 (`docs/analysis/backlog-0.5.es.md`, §2), y hacer lo que el plan de 0.4 mandó a 0.5:
- el modelo exacto por `claude -p`;
- las sesiones abiertas por adelantado;
- los gates por repo y la CI local;
- el cierre con QA;
- los recursos exclusivos.

Sale como `0.5.0` al final.

baton: mode=normal delivery=merge base=main

## Ya decidido

- **La fuente es `docs/analysis/backlog-0.5.es.md`.**
  - `L<n>` es la fila `n` de su tabla «Nuevo, de las retros» (§2).
  - Los números sin `L` son las propuestas de `docs/analysis/fase4a.es.md`.
  - Cada parte lee las filas que le tocan y la retro que cita cada una, en `C:/MSG/.claude/runs/_baton-trazas/retro-*.md`.
- **`C:\MSG` es solo lectura.** Ninguna parte escribe ahí. Las retros y los runs de MSG se leen como evidencia.
- **Entrega:**
  - `delivery=merge` sobre `main`, una sola vez, al final: merge `--no-ff` y push de `main`.
  - El push de `main` es regla de la persona en este repo; al lanzar lo delega con una frase («autorizo push de main tras la entrega»).
  - La versión `0.5.0` va en `.claude-plugin/plugin.json` y `.claude-plugin/marketplace.json`, sin tag, como 0.4.0.
  - Los commits no llevan líneas de atribución.
- **Este plan no tiene pausas.**
  - La persona no quiere que se le pregunte durante el run («bro, no me preuntes, sigue y continua sin preguntar macho», 2026-12-03, en el `settled.md` de `plan-0-4-es`).
  - Lo que una parte no pueda medir se deja como `no medida`, con el motivo. Esto no vale para las sondas que nombra una Aceptación.
- **La propuesta 40 entra como opción, sin esperar a la sonda S4.**
  - La sonda S4 nunca se ha ejecutado (`docs/probes/0.4-app-results.md`), así que la 40 entra como clave de perfil apagada por defecto, `openAhead`.
  - Con la clave apagada, la cadena de respaldo de 0.4 (D-81) sigue igual.
  - El README dice que encenderla es una apuesta hasta que S4 se mida.
- **Lo que se prueba sin la app se prueba con sondas CLI**, como en D-54: `claude -p` con el plugin del worktree, sobre un laboratorio con la app simulada.
  - Cada parte deja el registro de sus sondas en `probes-<parte>.md` de la carpeta del run, con el comando, la salida relevante y el resultado.
  - El laboratorio va en una carpeta temporal, fuera del worktree: bajo `--plugin-dir`, la CLI niega las escrituras dentro de él (la ronda de 0.4, parte 15, D-85). El script que lo monta puede vivir en la carpeta del run, y la ronda de la parte 11 puede cargar un export del commit, como en D-85.
- **D-11 revisado sigue en pie** (D-73):
  - scripts pequeños de Node ≥ 18 en `scripts/`, sin dependencias, solo para el estado, los registros y la aritmética;
  - nada de vigilantes, hooks ni procesos en segundo plano, salvo el `claude -p` de la parte 6, que la sesión espera en el mismo turno, sin acabarlo. Esta excepción vale por encima de la nota del perfil (`.claude/baton.json`, «nothing in the background»);
  - los tests van en `scripts/test/`.
- **La política de la Critic de 0.4 no cambia** (propuesta 70): un FAIL exige un P1 o un P2.
- **Idiomas:**
  - El plan está en español.
  - Los archivos de baton (skills, prompts, agentes, plantillas, scripts, README y `docs/DECISIONS.md`) van en inglés.
  - `docs/DESIGN.es.md` y `docs/analysis/*.es.md` van en español.
  - Cada parte que cambia el diseño añade su entrada `D-<n>` a `docs/DECISIONS.md`, a partir de D-86, en orden.
- **Gates:** `claude plugin validate . --strict` y `node --test scripts/`, los dos con exit 0, en todas las partes. El perfil solo declara el primero, así que el brief añade el segundo al marcador `gates` del brief junto al del perfil, como en el run de 0.4, y la sesión, el reviewer y la Critic lo corren como un gate más.
- **Preferencias de la persona para la tabla de modelos.** Las dijo al lanzar el run de 0.4, el 2026-12-03, en el mensaje `/baton:run` del chat que lo coordinó; están en su transcript, no en `settled.md` («todas las filas en Opus, también los implementadores y revisores que irían en Sonnet; esfuerzo high como mínimo … El techo es opus/xhigh»). Este plan las toma como punto de partida, y la persona las cambia al aprobar la tabla:
  - todas las filas en Opus;
  - esfuerzo `high` como mínimo;
  - el techo es opus/xhigh en cualquier papel;
  - las reviews nunca en Sonnet medium.
- **Si el plugin instalado al lanzar es 0.4.0, este run es la primera prueba en vivo de 0.4.**
  - Lo que 0.4 haga mal mientras coordina se apunta como `obs` en `decisions.md` y va al informe.
  - Si bloquea el run, se arregla en una parte añadida o en un replan.
  - Con 0.3.0 instalado, la carpeta de las sesiones (workerRunDir) va fuera de `.claude/`, como en el run de 0.4: el bug de la propuesta 71.
- **Las claves que ya están en las plantillas sin que ninguna skill las use se respetan con la forma que tienen.** Son `resources` y `localCi` en `templates/baton.json` (`localCi` solo aparece en la lista de «ask-once» de `deliver.md`), `locks` y `parts[].uses` en `templates/state.json` (que ninguna skill lee: el reopen de un `FIX` solo escribe `uses: []`), y `waiting.kind: "resource"` en `scripts/state.mjs`. `closing` sí se lee: la propuesta pone por él una fila «Closing» en la tabla (`skills/run/SKILL.md`), y la parte 9 dice en qué se convierte esa fila. Una parte que necesite cambiar esa forma lo dice en su `D-<n>`. `reviewer.neverRun` (`templates/baton.json`) y los gates de evidencia de la mejora 7 de 0.3 tampoco se usan, y quedan fuera de este plan.
- **La ronda de la última parte va al laboratorio multi-repo, con la app simulada**, como en 0.3 y 0.4 (D-85). No se usa ninguna fase de MSG.
- **Las sesiones que trabajan después de la review final van en la sesión de la última parte**, que nunca se archiva antes del cierre (D-82), como ya hace la review final (`skills/event/deliver.md`, paso 0). Son los pasos del cierre con QA (con `merge`, antes del merge) y la réplica de la CI local (con `merge`, después). La app puede rechazar un arranque nuevo desde un turno automático (D-81), y entonces acaba en una tarjeta que espera a la persona.
- **Una clave nueva que se solapa con una de 0.4 no la duplica.** La `D-<n>` de la parte dice qué relación tienen, y su aceptación lo comprueba. Las que se solapan:
  - `standingDelegations` y `authority.allow`;
  - ofrecer `plan-pause` y la regla de D-82 («solo `machine-environment`»);
  - `stack` y `runContainers`;
  - `localCi` y `gates[].ci` (D-79);
  - el cierre con QA y la review final (D-78), las partes `FIX-<n>` (D-80) y `state.closing`.

## Parte 1 — Registro y estado escritos por script

Lo que tiene que hacer:
- **L2: las respuestas de las auditorías por tandas tienen un nombre de archivo:** `audit-<part>-r<n>-b<k>.md` en la carpeta del run, con la ronda, porque una auditoría se vuelve a partir y a correr, y un archivo de review nunca se sobrescribe.
  - En 0.4 no tienen nombre: `batches-<part>.json` es la lista que escribe `batches.mjs split`, no las respuestas.
  - El paso 8 de `prompts/implementer.md` manda guardar cada respuesta con ese nombre, tal cual llega.
- **L2: `findings.mjs log` registra también:**
  - las rondas de la review final (`final-*`; los de la primera entrega no llevan parte, y la `D-<n>` dice a cuál los atribuye `log`: la última);
  - las respuestas de las auditorías (`audit-*`);
  - las preguntas escaladas, como hallazgos de categoría `question`.

  Un `log` que sale con exit 1 escala a la persona con el error, en vez de dejar solo una fila en `decisions.md`.
- **L6: las filas de `decisions.md` las escribe un script** (`state.mjs` u otro nuevo). El script pone la hora del reloj y rechaza una hora anterior a la de la última fila. Con `--at`, que solo lleva una hora leída de una fuente (`get_session`, la hora de un archivo) y que la fila nombra, la hora solo se compara con el futuro, y el script coloca la fila en su orden. Desde la parte 1, toda fila nueva de `decisions.md`, también las de las partes siguientes y las de `skills/event/close.md`, se escribe con este script. Esto vale para todos los sitios que escriben filas:
  - `skills/run/SKILL.md` y `skills/run/hooks.md`;
  - `skills/event/SKILL.md` y `skills/event/deliver.md`;
  - `skills/status/SKILL.md`;
  - `prompts/supervisor.md` y `prompts/models.md`.
- **L6: `presses` solo guarda los mensajes de la persona.**
  - `proposal` y `launch` pasan a otro campo de eventos del coordinador. `approve` se queda, porque es el sí de la persona.
  - **Cada turno de la persona que escribe STATE deja exactamente una entrada en `presses`.** Un informe de `/baton:status` que no cambia nada no escribe STATE ni deja entrada; la `D-<n>` lo dice.
    - Para saber qué eventos son del mismo turno, el `trace` de cada STATE lleva un identificador del turno, además del `origin` de D-84.
    - `state.mjs` rechaza un evento con `trace.origin: person` cuando su turno aún no tiene entrada en `presses` y el evento no trae `person` ni `words`.
    - Un segundo evento del mismo turno sin `person` pasa y no añade otra entrada.
    - Quedan fuera los eventos que traen `words`: `approve`, `propose` con `words` y `addendum` con `words`. `revise` sigue llevando `person`, y también el `update` con `person` que precede a `reopen` y el `update` que lleva `prepStep`, como ya los escribe `skills/event/SKILL.md`.
    - La `D-<n>` dice cómo se llama el identificador del turno y cómo convive con `trace.origin`. Hoy `trace.origin` solo se escribe cuando ni `person` ni `wake` lo dicen, y `propose` no lleva `person`. Las skills que escriben eventos cambian para que el primer evento de cada turno de la persona lleve `person` o `words`, `propose` incluido.
  - `startedAt` de una parte es el momento en que sale su arranque:
    - el evento `session`, para `start_session`;
    - para una tarjeta, cuya sesión solo se apunta en su primer evento, la hora de creación que da `get_session`, pasada con el evento `session`;
    - `next` con `trace.start: subagent`, para un subagente (D-81), que no tiene sesión;
    - `next`, para un arranque por mensaje: pone `startedAt` cuando la parte ya tiene `session` (una sesión compartida, `per-plan`, o abierta antes); si no, lo deja a null.

    Una parte `working` puede no tener `startedAt` hasta entonces. Hoy `validateState` lo exige, y `launch` y `reopen` lo ponen antes de `start_session`; la `D-<n>` dice el cambio para los dos, y también las dos excepciones a la regla de `skills/run/SKILL.md` («Writing the state», D-73: «an event never carries a time of its own»): la hora de `get_session` en el `session` de una tarjeta y el `--at` del script de las filas. Dice también que la regla de `trace` («for the run's trace alone, never the state», `skills/run/SKILL.md`) cambia, porque `trace` pasa a decidir la validación y `startedAt`.
- **L18: `reviewer_usage` se queda, con un formato fijo que comprueba `state.mjs` en el evento `done`:** `r<n> <USD>|<tokens>`, y `c<n>` para las rondas de la Critic. Una ronda cuyo resultado no da el uso se escribe `r<n> ?` (no medido, nunca 0, como dice D-84). La parte 6 lo rellena con los USD de `claude -p`.

**Aceptación**
- Hay tests en `scripts/test/` para estos casos, y `node --test scripts/` → 0:
  - `log` sobre un `final-*` y sobre un `audit-<part>-r<n>-b<k>.md`;
  - `log` sobre un registro con una línea rota, que sale con exit 1 sin escribir nada;
  - una fila de `decisions.md` con una hora anterior a la última, que se rechaza;
  - un evento de un turno de la persona sin entrada en `presses` y sin `person`, que se rechaza; un segundo evento del mismo turno sin `person`, que pasa; y un `approve` con `words`, que pasa;
  - una fila con `--at` anterior a la última, que el script coloca en su orden y que nombra su fuente, y una con `--at` en el futuro, que se rechaza;
  - un `reviewer_usage` mal formado, que se rechaza, y uno con `r<n> ?`, que pasa (y el bloque de resultado de `prompts/implementer.md` muestra el formato, con `c<n>`);
  - una pregunta escalada que `log` registra con categoría `question`;
  - `startedAt` de una parte `working` puesto por el evento `session`; un `launch` y un `reopen` sin `startedAt` que pasan la validación; un `next` de un run `per-plan` que pone `startedAt`, y un `next` de una parte sin `session` que lo deja a null; un `next` con `trace.start: subagent` que pone `startedAt`; un `session` de tarjeta con la hora de `get_session`.
- Grep en los siete archivos de L6 no encuentra ninguna instrucción de escribir una fila de `decisions.md` con Edit o Write; todos nombran el script.
- `prompts/implementer.md`, paso 8, nombra `audit-<part>-r<n>-b<k>.md`.
- `skills/event/SKILL.md` manda escalar cuando `log` sale con exit 1, y el evento `done` de `state.mjs` comprueba `reviewer_usage`, con un test.
- Las llamadas a `log`: el paso 0 de `skills/event/deliver.md` corre `findings.mjs log` sobre los `final-*` al tener su resultado; `skills/event/SKILL.md` registra los `audit-*` en las escrituras de la parte, y cada pregunta escalada al escalarla.
- `skills/run/SKILL.md` («Writing the state», el `propose` y el lanzamiento), `skills/event/SKILL.md` y `skills/status/SKILL.md` ponen el identificador del turno en el `trace` de cada STATE, y el primer evento de cada turno de la persona lleva `person` o `words`. La `D-<n>` de la parte sustituye la frase de D-84 sobre `origin`, y D-84 se marca como sustituida en ese punto.
- `probes-1.md` registra una sonda CLI de `/baton:run` en el laboratorio (propuesta → sí → lanzamiento) que deja exactamente una entrada en `presses` por turno de la persona.
- Las reglas generales de `skills/event/SKILL.md` (cerca de la línea 15, «files changed with Write and Edit only and `state.json` with STATE») y de `skills/event/deliver.md` (cerca de la línea 4) nombran el script de las filas junto a STATE.
- Ni `presses` de `templates/state.json` ni el de `templates/state-reopened.example.json` contienen ya `proposal` o `launch`, y ni `state.mjs` ni `skills/run/SKILL.md` los escriben.
- «3. Write» de `skills/event/SKILL.md` pasa el `reviewer_usage` de `result-<X>.md` en el STATE `done`, y `state.mjs` lo guarda en `parts[].reviewerUsage`; en un estado 0.5, un `done` sin él se rechaza (test). La `D-<n>` nombra el campo que marca un estado 0.5, como `coordinators` marca uno 0.3.1, y la parte 3 usa el mismo.
- `skills/status/SKILL.md` dice que un informe sin cambios no escribe STATE.
- La ruta del subagente de `skills/event/SKILL.md` escribe STATE `next` con `trace.start: subagent`, y la adopción de la sesión de una tarjeta pasa la hora de creación de `get_session` en el evento `session`.
- `state.mjs` escribe `proposal` y `launch` en el campo de eventos del coordinador que la `D-<n>` nombra, con un test.
- `skills/run/SKILL.md` («Writing the state»: la hora y `trace») y la cabecera de `scripts/state.mjs` nombran las excepciones (la hora de `get_session` y `--at`) y dicen que `trace` decide la validación y `startedAt`.

## Parte 2 — Las llamadas a la app

Lo que tiene que hacer:
- **L1: la llamada a `archive_session` lleva `{ "session": "<id>" }` escrito tal cual.** Va así en «Archiving sessions» de `skills/event/SKILL.md` y en el cierre. En `skills/status/SKILL.md`, que hoy solo nombra la herramienta, se añade la llamada escrita así. Cada rechazo deja una fila en `decisions.md` con las palabras del error y lo que `get_session` dice de la sesión.
- **L17: `start_session` dice que `background` necesita 80 caracteres o más.** Ante un error de argumentos, reintenta una vez con exactamente lo que pida el error, como ya hace `archive_session`. La `D-<n>` dice que ese reintento va antes de la tarjeta de D-81.
- **L10, la segunda mitad: quien abre una pestaña de terminal la cierra.**
  - El coordinador apunta en el estado las pestañas que abre (`state.tabs`).
  - Las cierra con `stop_terminal_tab` cuando acaba la parte que las usaba, o al cerrar el run.
  - Una sesión de parte cierra las suyas antes de su `done`; `prompts/implementer.md` lo dice.

**Aceptación**
- Grep encuentra `"session"` en la llamada a `archive_session` de `skills/event/SKILL.md` y de `skills/status/SKILL.md`.
- `skills/event/SKILL.md` y `skills/status/SKILL.md` (el cierre) describen la fila de un rechazo de `archive_session`, con las palabras del error y la lectura de `get_session`.
- `skills/event/SKILL.md` dice el mínimo de 80 caracteres de `background` y describe el reintento único.
- `templates/state.json` tiene `tabs`, `skills/event/SKILL.md` dice cuándo se cierra cada pestaña y `prompts/implementer.md` tiene la regla de la sesión.
- `probes-2.md` registra una sonda CLI cuya app simulada solo acepta un `archive_session` que lleve `session`, y muestra que la primera llamada pasa.

## Parte 3 — El implementador, el reviewer y las rondas

Lo que tiene que hacer:
- **L3:** en `prompts/implementer.md`, estos casos son `status: question` y nunca una nota, salvo que el plan o `settled.md` ya los respondan:
  - un cambio que la parte considera necesario y que el plan deja fuera de alcance;
  - un defecto que la parte apuntaría como límite o deuda.

  El mensaje de arranque de cada parte (`skills/event/SKILL.md`, «The next part's session») lo repite en una línea.
- **L5: formas de shell permitidas**, cada una en una sola llamada:
  - un comando con su código de salida, `<cmd>; echo "exit=$?"` en bash o `$LASTEXITCODE` en PowerShell;
  - un bucle de espera con un límite de tiempo, por debajo de los 10 minutos que la herramienta de shell admite en primer plano.

  La regla de un comando con efecto por llamada sigue en pie para todo lo demás.
- **L11: el reviewer corre los gates en serie**, nunca dos en el mismo mensaje. Un gate del perfil puede llevar `resultsDir`. La propuesta lo muestra y el brief lo pasa como carpeta temporal por gate, en el marcador `gates` del brief.
- **L12: `needs: coordinator`.** Si el clasificador de modo auto le niega a la sesión una acción que la tabla de autoridad deja hacer al coordinador, la sesión acaba con `status: question`, `needs: coordinator` y la acción exacta. El coordinador la hace bajo la misma fila, o la escala. El bloque de resultado de `prompts/implementer.md` admite ese valor, y `skills/event/SKILL.md` tiene su ruta. Esto cambia la regla de D-83 (`prompts/supervisor.md`, «A delegation does not change auto mode») y la quinta lista de la revisión de la hoja (`skills/run/SKILL.md`); la `D-<n>` lo dice.
- **L13: las rondas de review que abre un FAIL de la Critic no cuentan para `reviewRounds`.**
  - Las limita una clave nueva, `criticRoundLimit`, en el perfil y en el estado, con valor 3 en la plantilla.
  - La ronda reservada (propuesta 43, D-76) desaparece, porque esta regla la sustituye. Se quita de todos los sitios que la nombran:
    - `prompts/implementer.md` y `prompts/supervisor.md`;
    - `skills/event/SKILL.md` (también la ruta «blocked after a late Critic FAIL») y `skills/run/SKILL.md`;
    - `templates/brief.md`, `templates/state.json` y `templates/state-reopened.example.json` (el campo `reservedRound`).
  - `state.mjs` acepta `reservedRound` solo en estados anteriores a 0.5. Como los dos son `version: 2`, los distingue por el campo que la parte 1 eligió para marcar un estado 0.5. La `D-<n>` cubre `reservedRound`.
- **L20:** antes de una auditoría, el implementador rompe a propósito, una vez, cada aserción nueva de contrato, y comprueba que el test falla. El resultado dice cuántas probó, en una línea `mutations: <probadas>/<nuevas>`.

**Aceptación**
- `prompts/implementer.md` tiene:
  - la regla de L3;
  - las dos formas de L5, cada una con un ejemplo;
  - `needs: coordinator` en el bloque de resultado;
  - la regla de L20 (romper cada aserción nueva una vez antes de la auditoría) y su línea `mutations:`.
- Grep de `reserved` en `skills/`, `prompts/` y `templates/` no encuentra la ronda reservada, salvo una mención en `skills/event/SKILL.md` para leer el `reservedRound` de un estado anterior a 0.5; en `README.md` solo la nombra la historia de 0.3.1 (la sección «0.3.1», D-76).
- `docs/DECISIONS.md` marca D-76 como sustituida en la ronda reservada y ampliada en la regla de shell (L5).
- `prompts/supervisor.md` («A delegation does not change auto mode») y la quinta lista de la revisión de la hoja en `skills/run/SKILL.md` dicen la ruta de `needs: coordinator`, y la `D-<n>` dice qué cambia de D-83.
- El paso 5 de `prompts/implementer.md`, `templates/brief.md` y la comprobación de `done` de `skills/event/SKILL.md` dicen que las rondas abiertas por un FAIL de la Critic no cuentan para `reviewRounds` y que las limita `criticRoundLimit`. La frase «counts toward the part's review rounds like any other» ya no está.
- `skills/event/SKILL.md` repite L3 en el mensaje de arranque y tiene la ruta de `needs: coordinator`.
- `agents/reviewer.md` dice que los gates corren en serie (in series, one at a time) y explica `resultsDir`; `templates/baton.json` documenta `resultsDir` en un gate escrito como objeto.
- `scripts/state.mjs` cuenta aparte las rondas que abre la Critic y aplica `criticRoundLimit`, con un test que llega al límite, otro de un estado anterior a 0.5 con `reservedRound` que se acepta y uno de un estado 0.5 con `reservedRound` que se rechaza.
- `skills/run/SKILL.md` escribe `criticRoundLimit` en el `propose` (del perfil, si no 3), y «Filling the brief» llena el marcador que gane `templates/brief.md` para él.
- `templates/baton.json` tiene `criticRoundLimit: 3`, y la propuesta de `skills/run/SKILL.md` muestra el `resultsDir` de cada gate, que el brief pasa.
- `probes-3.md` registra una sonda CLI con una parte que encuentra un cambio fuera de alcance y acaba en `question`.

## Parte 4 — Pausas, preguntas y delegaciones

Lo que tiene que hacer:
- **L4: las pausas sin paso de la persona.**
  - 0.4 ya decide sin preguntar una pausa con `plan-pause` delegada (`skills/event/SKILL.md`, `prompts/supervisor.md`). Lo nuevo es que la propuesta ofrece esa delegación, que puede venir de `standingDelegations`, y que solo cubre las pausas cuyo texto no pide ningún paso de la persona. Con ella, la pausa sigue sola y lo dice en una línea.
  - La propuesta ofrece delegar `plan-pause` junto a `machine-environment`. Esto cambia la regla de D-82, que solo ofrecía `machine-environment`, y la `D-<n>` lo dice.
  - Una clave nueva del perfil, `standingDelegations: [{ "row", "scope", "words", "at" }]`, guarda las delegaciones que valen para todos los runs. La propuesta las muestra y las escribe en `state.authority.delegated` (con `row`, `scope`, `words` y `at`), de donde sale la decisión (`skills/event/SKILL.md`), y de ahí pasan a `settled.md`.
  - La `D-<n>` dice qué relación tiene con `authority.allow`: si una sustituye a la otra o si conviven, y cuál gana.
- **L7:** de una pregunta mixta, el coordinador contesta al momento las filas que el plan o `settled.md` ya deciden, y solo escala las de la persona.
- **L8:** un naranja que se repite en las auditorías se pregunta una sola vez, como «hasta rN mientras siga». Vale también para las filas de `spending`.
- **L9: lo que queda abierto en las esperas.**
  - Tras una espera de más de una hora, o un reinicio de la app, el coordinador revisa lo que dejó abierto antes de decir que todo está listo: puertos, pestañas (`state.tabs`, de la parte 2), navegadores y logins.
  - La propuesta da la hora estimada de cada pausa con paso humano.
- **L10, la primera mitad: un agente `agents/worker.md` (`baton:worker`)** para el trabajo que el coordinador hace en una pausa. Su fila aprobada (modelo y esfuerzo) se guarda en `state.pauseWorker`, nunca en `worker`, que es el campo de la sesión única de un estado v1.
  - Corre en primer plano, con modelo y esfuerzo de la tabla y con las herramientas justas.
  - El coordinador nunca hace ese trabajo en su propio contexto.
- **L16:** las preguntas abiertas sin respuesta por defecto y las delegaciones que se ofrecen salen como botones antes del de «Sí, lanza».

**Aceptación**
- `templates/baton.json` tiene `standingDelegations`. `skills/run/SKILL.md` la muestra en la propuesta y la escribe en `state.authority.delegated`, y de ahí en `settled.md`.
- `skills/run/SKILL.md` ofrece `plan-pause` en la propuesta, da la hora estimada de cada pausa con paso humano y pone los botones de L16 antes del de lanzar.
- `skills/run/SKILL.md` y `prompts/supervisor.md` dicen que el `plan-pause` ofrecido solo cubre las pausas sin paso de la persona.
- `prompts/supervisor.md` tiene:
  - la ruta de la pregunta mixta (L7);
  - la del naranja repetido (L8), con `spending` nombrado;
  - la relación entre `standingDelegations` y `authority.allow`, que la `D-<n>` también dice.
- `agents/worker.md` existe con `model`, `effort` y herramientas en su cabecera, y `claude plugin validate . --strict` → 0.
- La propuesta de `skills/run/SKILL.md` muestra el modelo y el esfuerzo del worker, que el `propose` guarda en `state.pauseWorker`. `skills/event/SKILL.md`, en la ruta de las pausas, y `prompts/supervisor.md` mandan el trabajo de una pausa a `baton:worker` en primer plano, nunca al contexto del coordinador.
- La `D-<n>` de `docs/DECISIONS.md` dice que ofrecer `plan-pause` cambia la regla de D-82 («solo `machine-environment`»).
- `skills/event/SKILL.md` tiene la revisión de L9 en «Resuming» y en «The person's answer» tras una espera de más de una hora, y lee `state.tabs`.
- `probes-4.md` registra cuatro sondas CLI:
  - una pausa sin paso humano que sigue sola con una delegación de `standingDelegations`;
  - una pausa con un paso humano que, con la delegación ofrecida, sigue preguntando;
  - una pregunta mixta que se contesta en parte;
  - el trabajo de una pausa hecho por `baton:worker`.

## Parte 5 — Opciones del plan, versiones fijadas y la pila

Lo que tiene que hacer:
- **L15:** la línea `baton:` del plan acepta `reviewRounds=`, `criticRounds=` y `snapshot=<repos>`, por encima del perfil. `snapshot=` son los repos que registra el hook `snapshot` (proy N11): llena un marcador nuevo de ese hook (el marcador `snapshotRepos`, por ejemplo; por defecto, los repos del run), que `skills/run/hooks.md` lista.
  - `criticRounds=` lo añade baton por su cuenta, a raíz de L13; las retros solo piden `reviewRounds=` y `snapshot=`. Es la forma de escribir en el plan el `criticRoundLimit` de la parte 3, y no el contador `parts[].criticRounds` del estado.
  - Los lee el paso 1.5 de `skills/run/SKILL.md`, y los documentan `templates/plan.md` y `skills/plan/SKILL.md`.
- **11:** `/baton:setup` (`skills/setup/detect.md`) y la revisión de la hoja en la propuesta marcan como riesgo un `@latest`, o una versión sin fijar, en hooks y gates, y piden fijarla.
- **L19:** la comprobación de máquina (`skills/run/hooks.md`) acepta `stack`, una lista de contenedores que tienen que estar en marcha. Si falta uno, la parte espera en `machine-environment`, como con la memoria. La `D-<n>` dice cómo se relaciona con `runContainers`: si `stack` se toma de ahí cuando no se da, o si son dos listas distintas.

**Aceptación**
- `skills/run/SKILL.md` lista las tres opciones nuevas y dice que `criticRounds=` va a `criticRoundLimit`. `templates/plan.md` las enseña en su comentario, y `skills/plan/SKILL.md` las documenta.
- `skills/run/hooks.md` lista el marcador de `snapshot=`, y `probes-5.md` muestra el hook `snapshot` relleno con los repos de `snapshot=`.
- `skills/setup/detect.md` tiene el aviso de `@latest`, con un ejemplo como `npx x@latest`, y la revisión de la hoja de `skills/run/SKILL.md` marca `@latest` en hooks y gates.
- `skills/run/hooks.md` describe `stack` y su relación con `runContainers`, que la `D-<n>` también dice, y que un contenedor de `stack` parado deja la parte esperando en `machine-environment`; el ejemplo de `hooks.$beforePart` en `templates/baton.json` trae `machine.stack: []`.
- `probes-5.md` registra una sonda CLI de una propuesta sobre un plan con `reviewRounds=2` que la tabla y el estado muestran.

## Parte 6 — El modelo exacto por `claude -p`

Lo que tiene que hacer (propuestas 24, 32, 38 y la opción 1 de la 41):
- **Cuándo se usa:** si la fila pide una versión concreta de modelo (`prompts/models.md`), el implementador lanza el reviewer o la Critic con `claude -p`, porque la herramienta Agent solo acepta alias. `prompts/models.md` dice cuándo una fila va por ese camino, y la línea **Reviewer:** o **Critic:** de esa parte en el brief da el id de la fila.
- **El comando:**
  - carga baton con `--plugin-dir <la raíz de baton>`, la carpeta encima de los scripts de baton que nombra el brief, no el worktree del repo: en un repo como MSG el worktree no es un plugin;
  - usa el agente reviewer de esa raíz (`--agent baton:reviewer`). Si el baton instalado le hace sombra, el comando pasa la definición con `--agents`, construida desde el `agents/reviewer.md` de la raíz. La parte elige y lo dice en su `D-<n>`;
  - pasa `--model <id>` y `--effort <esfuerzo>` de la fila;
  - no pide permisos a nadie: `--permission-mode dontAsk` y `--permission-prompts none`, con `--allowedTools` limitado a las herramientas que `agents/reviewer.md` lista, los gates del brief y las lecturas de git;
  - prohíbe `Edit`, `Write` y `NotebookEdit` con `--disallowedTools`;
  - pide `--output-format json`, y le da el prompt por stdin;
  - pasa `--add-dir` por cada repo de la parte que queda fuera de la carpeta de trabajo.
- **Cómo corre:** una review de Opus high de una parte real tarda a menudo más de los 10 minutos que la herramienta de shell admite en primer plano. Por eso:
  - el comando corre en segundo plano y escribe su salida en un archivo de la carpeta del run;
  - la salida JSON solo se escribe al terminar, así que la sesión espera a que el proceso acabe, con el bucle de espera de L5 (parte 3) y un límite total en minutos;
  - si se pasa el límite, la sesión mata el proceso y lo cuenta como fallo;
  - la sesión no acaba su turno mientras espera, así que este camino resuelve la opción 1 de la 41;
  - un JSON vacío o sin veredicto cuenta como fallo y se repite una vez.
- **Lo que se comprueba y se apunta:** el modelo se compara con la fila, tanto en la línea `Model:` de la review como en `modelUsage` del JSON. La cabecera de `agents/reviewer.md` lleva `model: sonnet` y `effort: medium`, que pueden ganar a `--model` y `--effort` (la propuesta 32 nació de una Critic aprobada en `high` que corrió en `medium`). Por eso el comando nunca deja que esa cabecera fije el modelo ni el esfuerzo: la definición de `--agents` que se construye desde `agents/reviewer.md` va sin `model` ni `effort`, o la `D-<n>` muestra que `--model` y `--effort` ganan a la cabecera. Si `Model:` o `modelUsage` no dan el id de la fila, cuenta como fallo: se repite una vez con esa definición de `--agents`, y si sigue, la herramienta Agent con el alias y una entrada en `deviations:`. Los USD del JSON van a `reviewer_usage`, con el formato de la parte 1, y a `usage.mjs`.
- **Excepciones explícitas:** este comando es una excepción a dos reglas de `prompts/implementer.md`, y la `D-<n>` lo dice:
  - la regla 4: no es una sesión de la app, es un proceso que la sesión espera;
  - la regla 5: la salida va a un archivo.
- La ruta `status: reviewing` de 0.4 sigue para la herramienta Agent.
- **El modo auto:** las sesiones de las partes corren en modo auto, y su clasificador puede negar un `claude -p` anidado con `--permission-mode dontAsk`. Si lo niega, la sesión usa la herramienta Agent con el alias y lo apunta en `deviations:`. La `D-<n>` dice qué pasó en la sonda.

**Aceptación**
- `prompts/implementer.md` trae el comando completo y el bucle de espera con su límite. El comando lleva:
  - `--plugin-dir` con la raíz de baton;
  - `--agent`, `--model` y `--effort`;
  - el modo de permisos y `--allowedTools`;
  - `--disallowedTools`, `--permission-prompts none` y `--output-format json`;
  - `--add-dir` por cada repo de la parte fuera de la carpeta de trabajo;
  - el archivo de salida, y el prompt por stdin, porque `--allowedTools`, `--disallowedTools` y `--add-dir` toman varios valores y se tragarían un prompt puesto detrás.
- `prompts/implementer.md` tiene la regla del JSON vacío y la del proceso que se pasa del límite, compara el modelo en `Model:` y en `modelUsage`, dice qué hace un desajuste y nombra las dos excepciones.
- `prompts/models.md` dice cuándo una fila va por `claude -p`.
- `prompts/implementer.md` dice qué hacer si el modo auto niega el comando: la herramienta Agent con el alias y una entrada en `deviations:`.
- `scripts/usage.mjs` suma el coste que declara `reviewer_usage` de las ejecuciones de `claude -p`, leído de `parts[].reviewerUsage` del estado, con su test.
- `probes-6.md` registra tres sondas:
  - una review real por `claude -p` en el laboratorio, lanzada desde la sesión de la parte (si el clasificador la niega ahí, la negación copiada en `probes-6.md` y la review lanzada por una sesión exterior `claude -p --permission-mode dontAsk` abierta en el laboratorio, con su comando), con el comando, la línea `Model:`, los USD y el tiempo, con `--model` un id distinto del `model` de la cabecera de `reviewer.md` y `--effort` distinto de su `medium`, con `Model:` y `modelUsage` mostrando ese id y el esfuerzo con el que corrió apuntado (o la regla del desajuste actuando), que demuestra que se usó el `reviewer.md` de la raíz dada y no el del baton instalado;
  - una sesión de implementador en `--permission-mode auto` que lanza el `claude -p` anidado, y lo que hizo el clasificador: si lo deja correr, o si lo niega y la sesión sigue por la herramienta Agent con `deviations:`;
  - una espera de más de 10 minutos, con un comando simulado que duerme 11 minutos y luego escribe un JSON, sin coste de modelo.
- `docs/DECISIONS.md` dice qué parte de la 41 queda resuelta y qué no.

## Parte 7 — Sesiones abiertas por adelantado, como opción

Lo que tiene que hacer (propuesta 40, más el aviso de B6):
- **Con `openAhead: <n>` en el perfil:**
  - El lanzamiento abre en el turno de la persona las sesiones de las `n` partes siguientes, con su modelo y esfuerzo. Como `start_session` solo acepta un esfuerzo igual o menor que el del chat (D-72), cada sesión abierta cuya fila esté por encima recibe `set_session_effort` en el mismo turno del lanzamiento, y la propuesta no le pone la marca de D-72. Así el primer turno de trabajo ya corre con el esfuerzo aprobado: es la mitad de la propuesta 18 que D-81 dejó para 0.5 con la 40.
  - Cada una recibe un prompt de arranque que dice «espera mi mensaje», y su `.write-check`.
  - El primer turno de una sesión abierta acaba sin trabajo y despierta al coordinador, porque la app lo despierta en cada fin de turno. Así que:
    - `prompts/implementer.md` tiene ese turno de espera como excepción a la regla 4 («never wait for input»), con un estado propio en el bloque de resultado, `status: waiting-start`;
    - `/baton:event` trata ese despertar como silencioso, sin lecturas, solo cuando el mensaje trae `status: waiting-start`; un `blocked` del `.write-check` sigue la ruta de D-81;
    - la propuesta dice que `openAhead: n` cuesta `n` despertares en el lanzamiento, que cuentan para el límite de D-56, y que cada mensaje de arranque cuenta en `messagesSinceUser` (D-59).
  - Cada parte arranca después con un `SendMessage` desde el evento, que funciona en un turno automático. Antes del mensaje, si la fila de la parte cambió desde el lanzamiento (una fila rebajada, por ejemplo), el coordinador aplica `set_session_model` y `set_session_effort`, como en el paso 3 de D-81. La `D-<n>` dice que ese ajuste sigue el techo de D-81 (nunca por encima del chat), y que la subida por encima del chat solo se hace en el lanzamiento.
  - Ese mensaje solo se manda cuando la parte pasa los mismos filtros que un arranque: la comprobación de máquina, una pausa `prep` o una pausa `pauseBefore`.
  - Una sesión en espera que ya no responde vuelve a la cadena de respaldo de D-81.
  - **Si cambia el coordinador.** Una sesión despierta al chat que la arrancó, aunque otro chat haya tomado el run después. Por eso:
    - el estado apunta qué chat abrió cada sesión por adelantado y cuándo (`session.openedBy` y `session.openedAt`);
    - el mensaje de arranque solo sale si `coordinator.sessionId` es ese chat;
    - si no lo es, el coordinador para la sesión en espera y arranca la parte como sin la clave;
    - la comprobación de D-81 de «arrancada por este chat» lee `session.openedBy` para una sesión abierta por adelantado, y `startedAt` como hoy para las demás; la `D-<n>` lo dice.
  - El `startedAt` de una parte con sesión abierta por adelantado sale del mensaje de arranque (`next`), no del evento `session` del lanzamiento, que llega horas antes. Es la regla de la parte 1 para los arranques por mensaje.
  - La propuesta dice lo que cuesta: cada sesión abierta ocupa de 0,5 a 1 GB de memoria (D-82) mientras espera.
- **Sin la clave, nada cambia.**
- **Con o sin la clave,** la propuesta avisa de que cada arranque tras un turno automático puede necesitar que la persona haga clic en una tarjeta, y de que de noche eso es una espera.

**Aceptación**
- `templates/baton.json` tiene `openAhead` con valor `0`.
- `skills/run/SKILL.md` (el lanzamiento) y `skills/event/SKILL.md` («The next part's session») describen la ruta con la clave encendida, con los filtros que pasa el mensaje de arranque, y el prompt de cada sesión abierta lleva «espera mi mensaje» y su `.write-check`.
- `prompts/implementer.md` tiene el turno de espera y `status: waiting-start`, y `skills/event/SKILL.md` trata ese despertar como silencioso solo con ese estado.
- `skills/event/SKILL.md` manda el mensaje de arranque solo si el coordinador es el chat que abrió la sesión, y si no, la para y arranca la parte sin la clave. `scripts/state.mjs` guarda `session.openedBy` y `session.openedAt`, con un test, y la comprobación de la sesión viva de D-81 lee `session.openedBy`.
- `skills/event/SKILL.md` aplica `set_session_model` y `set_session_effort` antes del mensaje de arranque cuando la fila cambió, y manda a la cadena de D-81 una sesión en espera que ya no responde.
- La propuesta de `skills/run/SKILL.md` dice:
  - la memoria por sesión abierta;
  - los `n` despertares del lanzamiento y los mensajes que cuentan en `messagesSinceUser`;
  - el aviso de la tarjeta nocturna.
- `scripts/state.mjs` tiene un test: un evento `session` sobre una parte `pending` deja `startedAt` a null, y el `next` posterior lo pone.
- `README.md` dice que encender `openAhead` es una apuesta hasta que S4 se mida, y por qué.
- `skills/run/SKILL.md` (el lanzamiento) sube el esfuerzo de cada sesión abierta por encima del chat y les quita la marca «the first turn will run at …».
- `probes-7.md` registra una sonda CLI con la app simulada: lanzamiento con `openAhead: 2`, el `get_session` de la parte 2 con el esfuerzo de su fila antes del mensaje de arranque, y el arranque de la parte 2 por mensaje.

## Parte 8 — La entrega: gates por repo, CI local y cuerpos de PR

Lo que tiene que hacer:
- **Gates por repo** (la mejora 7 de 0.3, que §1 del plan de 0.4 junta con la CI local): `repos[].gates` en el perfil. El brief es uno para todo el plan, así que el marcador `gates` del brief lista los gates de cada repo con su nombre delante, y cada parte y la review final corren los de sus repos. El `propose` escribe los gates de cada repo en el estado, y los gates `ci` del paso 0 salen de ahí.
- **CI local** (D13 de 0.3), con la clave `localCi` que ya está en la plantilla:
  - si `gh pr checks` falla en segundos por facturación o porque no hay ejecutores, se marca `ciUnavailable`; con `localCi.when: "always"`, la réplica corre siempre;
  - en un run con worktree, el paso 2 de `deliver.md` guarda el worktree cuando la réplica puede correr: `localCi` con `workflows` no vacío y, o bien `delivery=pr`, o bien `when: "always"` (con `merge`, `branch` o `none` no hay PR que mirar). La parte 9 lo extiende a `closing`;
  - la sesión de la última parte recibe un mensaje propio (`baton · local ci: …`), reproduce cada job del workflow sobre los HEAD publicados y escribe una tabla job → comando → exit en `result-<part>-ci.md`;
  - la comprobación de `gh pr checks` y la réplica van entre la publicación (paso 4 de `deliver.md`) y el paso 5, y el run sigue en `closing` para ellas. `/baton:event` encamina ese resultado con un valor nuevo de `closing.phase`, que la `D-<n>` dice y `state.mjs` acepta;
  - con `merge`, no hay PR que mirar: la réplica solo corre con `when: "always"`, sobre los HEAD de las ramas, después del merge local, cuando D-80 ya no deja abrir un `FIX`; la `D-<n>` dice qué hace un resultado rojo ahí;
  - sin `closing`, el worktree guardado se quita cuando la comprobación de `gh pr checks` no pide réplica, o cuando la réplica acaba;
  - el comentario en la PR cuenta como publicación (D7), y `localCi.comment` dice si se escribe;
  - la `D-<n>` dice cómo se relaciona `localCi` con `gates[].ci` (D-79).
- **L14: cuerpos de PR.** En la ruta `pr` de baton, el coordinador ya escribe los cuerpos y la línea de las PR hermanas (`skills/event/deliver.md`). Lo nuevo:
  - comprobar `baseRefName` contra la base del repo en el estado (`repos.<name>.base`), que hoy no se mira (solo `headRefOid`);
  - para un hook `deliver` que escribe la sesión, marcadores para las PR hermanas, el orden de merge y el SHA del snapshot. Ninguno existe al escribir el brief, así que quedan fuera de su comprobación de marcadores sin llenar (`skills/run/hooks.md` y «Filling the brief» y el punto 2 del lote 5 del lanzamiento en `skills/run/SKILL.md`). El orden de merge se llena en el mensaje `baton · entrega`. Las URL de las PR hermanas y el SHA del snapshot solo existen después: tras el `done` de la sesión con sus líneas `pr:`, el coordinador rehace cada cuerpo con `gh pr edit`, como el paso 4 de `deliver.md` hace con «Sibling pull requests».
- **L21:** un paso opcional del cierre lista las carpetas vacías que quedan bajo las raíces que el plan borró. Va en «The close» de `skills/run/hooks.md`, cuando cada repo ha vuelto a su base, porque antes del merge esas carpetas aún no existen.

**Aceptación**
- `skills/event/deliver.md` describe:
  - la comprobación de `gh pr checks` y la réplica entre los pasos 4 y 5, con el run en `closing`;
  - los gates por repo;
  - `localCi`, enviado a la sesión de la última parte, y su relación con `gates[].ci`, que la `D-<n>` también dice;
  - el comentario de la CI local como publicación, según `localCi.comment`, y lo que hace un resultado rojo después de un merge;
  - el worktree que el paso 2 guarda cuando la réplica puede correr, y que sin `closing` se quita cuando la comprobación no pide réplica o al acabar la réplica;
  - que con `localCi.when: "always"` la réplica corre siempre;
  - la comprobación de `baseRefName`.
- `scripts/state.mjs` acepta el valor nuevo de `closing.phase` de la CI local, con un test.
- El `propose` de `skills/run/SKILL.md` escribe los gates de cada repo en el estado, y el paso 0 de `deliver.md` toma de ahí los gates `ci`.
- «The close» de `skills/run/hooks.md` tiene el paso opcional de las carpetas vacías, cuando cada repo ha vuelto a su base.
- `prompts/implementer.md` («Messages you receive» y «How you end every turn») nombra el mensaje `baton · local ci: …` y su archivo `result-<part>-ci.md`, y `skills/event/SKILL.md` encamina ese resultado mientras el run está `closing`.
- `skills/run/SKILL.md` llena el marcador `gates` del brief con los gates de cada repo, cada uno con el nombre de su repo, y el brief dice a la sesión y al reviewer que corran los de los repos de la parte. El paso 0 de `skills/event/deliver.md` corre los gates de cada repo en su review final.
- `skills/run/hooks.md` lista los marcadores nuevos y dice cuándo se llena cada uno; él, «Filling the brief» y el punto 2 del lote 5 del lanzamiento en `skills/run/SKILL.md` los dejan fuera de la comprobación de marcadores sin llenar del brief.
- «By the session» de `skills/event/deliver.md` describe la segunda pasada con `gh pr edit`, y `probes-8.md` muestra un cuerpo con los tres marcadores llenos tras una entrega por un hook de la sesión.
- `templates/baton.json` documenta `repos[].gates`.
- `scripts/delivery.mjs` (o un script nuevo) detecta `ciUnavailable` a partir de la salida de `gh pr checks`, con tests, y `node --test scripts/` → 0.
- `probes-8.md` registra una entrega en el laboratorio multi-repo, con `gh` simulado y la CI no disponible, que produce la tabla de jobs, y otra con la CI disponible en la que el worktree guardado se quita sin réplica.

## Parte 9 — El cierre con QA

Lo que tiene que hacer (D12 de 0.3, con los cambios que la `D-<n>` dice: `freshReviewPerRepo` pasa a ser la review final de D-78, con `merge` el cierre corre antes del merge, `clientTests` y `qaMatrix` corren en la sesión de la última parte y los fallos van por las reaperturas de D-80):
- **El cierre del plan como fase de baton**, en un archivo nuevo, `skills/event/close.md`, que se activa con `closing` en el perfil. La fila «Closing» que la propuesta ya pone por esa clave pasa a decir los pasos del cierre y su modelo.
- **Sus pasos, en orden:**
  - `freshReviewPerRepo`, que es la review final de 0.4 (D-78) y corre antes de publicar (`deliver.md`, paso 0). Si ya corrió, el cierre lo da por hecho con `result-<part>-final.md` y no lo repite. Si no corrió (`delivery=branch` o `none`, o la review final apagada), el paso se salta con una línea y una fila en `decisions.md`;
  - `userReview`;
  - `clientTests`;
  - `qaMatrix`: el coordinador escribe `qa-matrix.md` (de `contracts` o del plan), y la sesión de la última parte la ejecuta;
  - `qaRound2`;
  - `shortReport`.
- **El estado:**
  - los pasos van en `state.closing.steps`, que ya existe;
  - no se añade ningún campo nuevo a `state.closing` (la reapertura por un paso sí añade `reopens[].step`, que la `D-<n>` nombra);
  - la `D-<n>` dice qué valor de `closing.phase` usan los pasos.
- **Cuándo corre:**
  - con `delivery=pr`, `branch` o `none`, con el run ya `delivered`;
  - con `delivery=merge`, entre los pasos 0 y 1 de `deliver.md` (justo después de la review final), porque tras el merge ya no hay reapertura posible (D-80).
- **El worktree:** en un run con worktree, el paso 2 de `deliver.md` lo quita antes de publicar, y la sesión de la última parte se quedaría sin carpeta para la CI local (parte 8) y los pasos del cierre. Así que el paso 2 lo guarda cuando la réplica puede correr (parte 8) o hay un `closing` no vacío (`delivery.worktree: "kept: localCi/closing"`), y se quita cuando acaba lo último que lo usa: el cierre con `pr`, `branch` o `none`; sin cierre, la comprobación de `gh pr checks` que no pide réplica, o la réplica. Con `merge`, el cierre acaba antes del paso 2, así que el paso 2 solo lo guarda si la réplica puede correr (`when: "always"`), y si no, lo quita.
- **Quién lo hace:**
  - los pasos corren en la sesión de la última parte;
  - cada paso le llega en un mensaje propio (`baton · close step: <step>`) y devuelve `result-<part>-<step>.md`, que `/baton:event` encamina mientras el run está `closing`;
  - `userReview` lo espera el coordinador, no la sesión: es la persona quien revisa;
  - `clientTests` corre en la misma sesión, un cliente tras otro, y no en una sesión por cliente como decía D12.
- **Lo que falla** va a una parte `FIX-<n>`:
  - con el run entregado, como reapertura con `step: "<step>"` en lugar de las palabras de la persona (`from` ya guarda el estado desde el que se reabre, D-80);
  - con el merge aún pendiente, como parte añadida.

  El cierre espera a que acabe el `FIX-<n>` antes de pasar al paso siguiente. Con `merge`, tras un `FIX-<n>` añadido antes del merge, la entrega vuelve al paso 0 de `deliver.md`: review final desde el `startSha` del FIX y gates `ci`, antes de publicar.

  Hoy `state.mjs` solo reabre un run `delivered` y con las palabras de la persona, y `skills/event/SKILL.md` rechaza reabrir mientras el run está `closing`. La `D-<n>` dice qué cambia de D-80 y de D12.

**Aceptación**
- `skills/event/close.md` existe y dice cuándo corre el cierre con cada `delivery`.
- `close.md` describe los seis pasos en orden: `freshReviewPerRepo`, `userReview` (lo espera el coordinador), `clientTests` (en la misma sesión, un cliente tras otro), `qaMatrix`, `qaRound2` y `shortReport`. Dice también que el cierre espera a que acabe un `FIX-<n>`, y que con `merge` un `FIX-<n>` devuelve la entrega al paso 0 de `deliver.md`. Dice de dónde salen los clientes de `clientTests`: de donde diga la `D-<n>` (del perfil o del plan, como en D12, o solo del plan).
- La fila «Closing» de la propuesta de `skills/run/SKILL.md` muestra los pasos del cierre y su modelo.
- La `D-<n>` de `docs/DECISIONS.md` dice el valor de `closing.phase` de los pasos, `reopens[].step`, y qué cambia de D-80 y de D12.
- `skills/event/deliver.md` enlaza `close.md`: con `merge`, entre los pasos 0 y 1 de `deliver.md`; con `pr`, `branch` o `none`, tras `delivered`.
- El paso 2 de `skills/event/deliver.md` guarda el worktree cuando la réplica puede correr o hay un `closing` no vacío, y lo quita lo último que lo usa: `close.md` al final del cierre con `pr`, `branch` o `none`; sin cierre, la comprobación que no pide réplica o la réplica; con `merge`, `branch` o `none`, la réplica con `when: "always"`, o el propio paso 2 sin ella. `probes-9.md` incluye un caso `merge` con `closing` y `localCi`.
- `templates/baton.json` documenta de dónde salen los clientes de `clientTests` y los `contracts` de `qaMatrix`, o la `D-<n>` dice que salen solo del plan.
- `skills/event/close.md` escribe sus filas de `decisions.md` con el script de las filas de la parte 1.
- `close.md` da `freshReviewPerRepo` por hecho cuando hay `result-<part>-final.md`, lo salta con su línea y su fila cuando no lo hay, y manda los fallos a `FIX-<n>`.
- `prompts/implementer.md` nombra el mensaje `baton · close step: <step>` y su archivo `result-<part>-<step>.md`, y `skills/event/SKILL.md` encamina ese resultado mientras el run está `closing`.
- `scripts/state.mjs` lleva los pasos en `state.closing.steps`, con tres tests:
  - uno que avanza un paso;
  - uno que reabre desde un paso con `step` mientras el run está `closing` tras una entrega `pr`;
  - uno que añade un `FIX-<n>` antes de un merge y devuelve la entrega al paso 0.
- `probes-9.md` registra un cierre en el laboratorio con `closing: ["userReview", "shortReport"]`.

## Parte 10 — Los recursos exclusivos

Lo que tiene que hacer (D11 de 0.3):
- **Lo que ya hay:** la plantilla de estado de 0.4 tiene `locks` y `parts[].uses`, y `state.mjs` admite `waiting.kind: "resource"`, pero ninguna skill los usa.
- **Dónde compiten las sesiones.** Las partes corren de una en una, y el `baton:worker` de la parte 4 corre en primer plano, dentro del turno del coordinador, y acaba en ese turno. Así que una parte nunca espera al worker. El worker no hace pasos `prep`, que son de la persona (D-83).

  El caso real es una pausa dentro de una parte (`waiting.inside`, `plan-pause`): la sesión de la parte está detenida en la pausa con el navegador y las pestañas (B12), y el worker hace el trabajo de la pausa. Esperar al `done` de la parte bloquearía las dos cosas: la parte espera a la pausa y la pausa al worker. Por eso:
  - mientras la parte está detenida en su pausa, el coordinador presta al worker el recurso que la parte tiene, y lo apunta en `state.locks` como préstamo;
  - el coordinador recupera el recurso antes de mandar «Go on past» a la parte;
  - `waiting.kind: "resource"` no se usa, y la `D-<n>` lo dice.

  Otros casos que no compiten:
  - las partes `FIX-<n>` del cierre, porque el cierre espera a que acaben (parte 9);
  - las sesiones de `openAhead`, que no hacen nada hasta su mensaje de arranque, y ese mensaje sale después del `done` de la parte anterior;
  - los auditores en paralelo de la review final («The final review», paso 2 de `prompts/implementer.md`), que son subagentes de una misma sesión, así que es esa sesión la que les reparte los elementos de un pool.
- **Lo que falta:**
  - `resources` en el perfil, con recursos `exclusive` o de tipo pool;
  - cada parte declara `uses` en el plan, con una línea `**Usa:**`, o en el mapa;
  - el coordinador toma un recurso antes de arrancar la parte o el worker, y lo suelta en el `done` de la parte o cuando el worker acaba;
  - un recurso de tipo pool da un elemento distinto (un navegador, por ejemplo) a la parte y al worker. Lo escribe en el mensaje de arranque de la parte (el prompt de `start_session` o el `SendMessage`), en el prompt del worker y en `state.locks`, nunca en el brief, que es uno para todo el plan.

**Aceptación**
- `scripts/state.mjs` tiene tests de cuatro casos: tomar un recurso, soltarlo, prestarlo al worker mientras la parte que lo tiene está detenida en una pausa y recuperarlo antes de «Go on past», y asignar del pool.
- `skills/run/SKILL.md` lee la línea `**Usa:**` de una parte, y `templates/plan.md` y `skills/plan/SKILL.md` la documentan. `templates/map.json` y `--adapt` aceptan `uses` en el mapa.
- `templates/baton.json` documenta la forma de `resources`, con un recurso `exclusive` y uno de tipo pool.
- `skills/event/SKILL.md`:
  - toma y suelta los recursos, también para el `baton:worker`;
  - en una pausa dentro de una parte, presta al worker el recurso de la parte y lo recupera antes de «Go on past»;
  - dice dónde compiten las sesiones y dónde no;
  - escribe el elemento del pool en el mensaje de arranque y en el prompt del worker.
- `prompts/implementer.md`, en «The final review», paso 2, dice que la sesión reparte los elementos del pool entre sus auditores.
- `probes-10.md` registra una sonda CLI de una parte detenida en una pausa con un recurso exclusivo: el worker hace el trabajo de la pausa con el recurso prestado, y la parte lo recupera antes de seguir.

## Parte 11 — Ronda en el laboratorio, documentación y la versión 0.5.0

Lo que tiene que hacer:
- **Una ronda en el laboratorio multi-repo**, con un plan de al menos cuatro partes y modelos distintos por parte. Ejercita:
  - `archive_session` a la primera;
  - una pausa sin paso humano que sigue sola;
  - una pregunta mixta;
  - una review por `claude -p` con modelo exacto;
  - `openAhead`;
  - los gates por repo;
  - un cierre con `userReview`;
  - un recurso exclusivo.
- **La documentación al día:**
  - `README.md`, con «What 0.5 adds» y su lista «Not seen live»;
  - `docs/DESIGN.es.md`, con la sección de 0.5;
  - `docs/DECISIONS.md`.
- **Una sección del README para pasar de 0.3 o 0.4 a 0.5** («Upgrading»), con los cambios de perfil y de plan que un repo como MSG necesita:
  - `runsDir`;
  - `untrackedPolicy: "exclude-local"`;
  - `branchCreatedBy` en la línea `baton:`;
  - `standingDelegations`;
  - el umbral de memoria y `stack`.
- **La versión `0.5.0`** en `plugin.json` y `marketplace.json`.

**Aceptación**
- `docs/DECISIONS.md` recoge la ronda:
  - el plan del laboratorio, con sus partes (cuatro o más) y el modelo de cada una;
  - cada punto de la lista de arriba: visto, con la fila de `decisions.md` o la línea de `events.jsonl` del laboratorio que lo muestra; o no visto, solo cuando la app simulada no puede producirlo, con la fila o la línea del intento;
  - el coste por papel, sacado de `events.jsonl` y `usage.mjs`.
- Grep en los siete archivos de L6 y en `skills/event/close.md` no encuentra ninguna fila de `decisions.md` escrita con Edit o Write.
- `README.md` tiene «What 0.5 adds» y «Not seen live» al día, y su «Upgrading» nombra los cinco cambios de perfil y de plan de la lista de arriba.
- `docs/DESIGN.es.md` describe lo nuevo de 0.5.
- `plugin.json` y `marketplace.json` dicen `0.5.0`; `node --test scripts/` → 0 y `claude plugin validate . --strict` → 0.
