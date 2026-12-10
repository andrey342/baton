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
  - Lo que una parte no pueda medir se deja como `no medida`, con el motivo.
- **La propuesta 40 entra como opción, sin esperar a la sonda S4.**
  - La sonda S4 nunca se ha ejecutado (`docs/probes/0.4-app-results.md`), así que la 40 entra como clave de perfil apagada por defecto, `openAhead`.
  - Con la clave apagada, la cadena de respaldo de 0.4 (D-81) sigue igual.
  - El README dice que encenderla es una apuesta hasta que S4 se mida.
- **Lo que se prueba sin la app se prueba con sondas CLI**, como en D-54: `claude -p` con el plugin del worktree, sobre un laboratorio con la app simulada.
  - Cada parte deja el registro de sus sondas en `probes-<parte>.md` de la carpeta del run, con el comando, la salida relevante y el resultado.
  - El laboratorio va en la carpeta del run o en una carpeta temporal, nunca en el checkout de baton fuera del worktree.
- **D-11 revisado sigue en pie** (D-73):
  - scripts pequeños de Node ≥ 18 en `scripts/`, sin dependencias, solo para el estado, los registros y la aritmética;
  - nada de vigilantes, hooks ni procesos en segundo plano;
  - los tests van en `scripts/test/`.
- **La política de la Critic de 0.4 no cambia** (propuesta 70): un FAIL exige un P1 o un P2.
- **Idiomas:**
  - El plan está en español.
  - Los archivos de baton (skills, prompts, agentes, plantillas, scripts, README y `docs/DECISIONS.md`) van en inglés.
  - `docs/DESIGN.es.md` y `docs/analysis/*.es.md` van en español.
  - Cada parte que cambia el diseño añade su entrada `D-<n>` a `docs/DECISIONS.md`, a partir de D-86, en orden.
- **Gates:** `claude plugin validate . --strict` y `node --test scripts/`, los dos con exit 0, en todas las partes.
- **Preferencias de la persona para la tabla de modelos:**
  - todas las filas en Opus;
  - esfuerzo `high` como mínimo;
  - el techo es opus/xhigh en cualquier papel;
  - las reviews nunca en Sonnet medium.
- **Si el plugin instalado al lanzar es 0.4.0, este run es la primera prueba en vivo de 0.4.**
  - Lo que 0.4 haga mal mientras coordina se apunta como `obs` en `decisions.md` y va al informe.
  - Si bloquea el run, se arregla en una parte `FIX`.
  - Con 0.3.0 instalado, la carpeta del run va fuera de `.claude/`, como en el run de 0.4: el bug de la propuesta 71.
- **Las claves que ya están en `templates/baton.json` sin usar** (`resources`, `closing`, `localCi`) se respetan con la forma que tienen. Una parte que necesite cambiar esa forma lo dice en su `D-<n>`.
- **La ronda en vivo de la última parte va al laboratorio multi-repo**, como en 0.3 y 0.4. No se usa ninguna fase de MSG.

## Parte 1 — Registro y estado escritos por script

Lo que tiene que hacer:
- **L2: `findings.mjs log` registra también:**
  - los rounds de la review final (`final-*`);
  - las respuestas de las tandas de auditoría (`batches-*`);
  - las preguntas escaladas, como hallazgos de categoría `question`.

  Un `log` que sale con exit 1 escala a la persona con el error, en vez de dejar solo una fila en `decisions.md`.
- **L6: las filas de `decisions.md` las escribe un script** (`state.mjs` u otro nuevo). Toma la hora del reloj y se niega a escribir una fila anterior a la última.
- **L6: `presses` solo guarda los mensajes de la persona.**
  - `proposal`, `approve` y `launch` pasan a otro campo de eventos del coordinador.
  - `state.mjs` rechaza un evento con origen `person` en `trace` que no traiga `person`.
  - `startedAt` de una parte sale del evento `session`, no de `next`.
- **L18: `reviewer_usage` tiene un formato fijo**, que `findings.mjs` o `state.mjs` comprueban. Si no, se quita del resultado y el coste sale solo de `usage.mjs`. La parte elige y lo justifica en su `D-<n>`.

**Aceptación**
- Hay tests en `scripts/test/` para estos casos, y `node --test scripts/` → 0:
  - `log` sobre un archivo `final-*` y otro `batches-*`;
  - `log` sobre un registro con una línea rota, que sale con exit 1 sin escribir nada;
  - una fila de `decisions.md` con una hora anterior a la última, que se rechaza;
  - un evento `person` sin `person`, que se rechaza.
- `skills/event/SKILL.md` manda escalar cuando `log` sale con exit 1, y escribir cada fila de `decisions.md` con el script, nunca con Edit.
- `presses` de `templates/state.json` y de `state.mjs` ya no recibe `proposal`, `approve` ni `launch`.

## Parte 2 — Las llamadas a la app

Lo que tiene que hacer:
- **L1: la llamada a `archive_session` lleva `{ "session": "<id>" }` escrito tal cual**, en «Archiving sessions» de `skills/event/SKILL.md`, en el cierre y en `skills/status/SKILL.md`. Cada rechazo deja en `decisions.md` las palabras del error y lo que `get_session` dice de la sesión.
- **L17: `start_session` dice que `background` necesita 80 caracteres o más.** Ante un error de argumentos, reintenta una vez con exactamente lo que pida el error, como ya hace `archive_session`.
- **L10, la segunda mitad: quien abre una pestaña de terminal la cierra.**
  - El coordinador apunta en el estado las pestañas que abre (`state.tabs`).
  - Las cierra con `stop_terminal_tab` cuando acaba la parte que las usaba, o al cerrar el run.
  - Una sesión de parte cierra las suyas antes de su `done`.

**Aceptación**
- Grep encuentra `"session"` en la llamada a `archive_session` de `skills/event/SKILL.md` y de `skills/status/SKILL.md`.
- `skills/event/SKILL.md` dice el mínimo de 80 caracteres de `background` y describe el reintento único.
- `templates/state.json` tiene `tabs`, y `skills/event/SKILL.md` dice cuándo se cierra cada pestaña.
- `probes-2.md` registra una sonda CLI con una app simulada que rechaza el primer `archive_session` por falta de `session`, y el resultado.

## Parte 3 — El implementador y el reviewer

Lo que tiene que hacer:
- **L3:** en `prompts/implementer.md`, estos casos son `status: question` y nunca una nota, salvo que el plan o `settled.md` ya los respondan:
  - un cambio que la parte considera necesario y que el plan deja fuera de alcance;
  - un defecto que la parte apuntaría como límite o deuda.

  El mensaje de arranque de cada parte lo repite.
- **L5: formas de shell permitidas**, cada una en una sola llamada:
  - un comando con su código de salida, `<cmd>; echo "exit=$?"` en bash o `$LASTEXITCODE` en PowerShell;
  - un bucle de espera con un límite de tiempo.

  La regla de un comando con efecto por llamada sigue en pie para todo lo demás.
- **L11: el reviewer corre los gates en serie**, nunca dos en el mismo mensaje. El perfil puede dar a un gate un `resultsDir`, que la propuesta y el brief pasan como carpeta temporal por gate.
- **L12: `needs: coordinator`.** Si el clasificador de modo auto le niega a la sesión una acción que la tabla de autoridad deja hacer al coordinador, la sesión acaba con `status: question`, `needs: coordinator` y la acción exacta. El coordinador la hace bajo la misma fila, o la escala.
- **L13:** las rondas de review que abre un FAIL de la Critic no cuentan para el límite `reviewRounds`.
- **L20:** antes de una auditoría, el implementador rompe a propósito, una vez, cada aserción nueva de contrato, y comprueba que el test falla. El resultado dice cuántas probó.

**Aceptación**
- `prompts/implementer.md` tiene la regla de L3 y las dos formas de L5, cada una con un ejemplo.
- `agents/reviewer.md` dice «en serie» y explica cómo se usa `resultsDir`.
- `prompts/supervisor.md` tiene la ruta de `needs: coordinator`.
- La cuenta de rondas de L13 se ve en `implementer.md` y en `state.mjs` (si el script cuenta las rondas), con su test.
- `probes-3.md` registra una sonda CLI con una parte que encuentra un cambio fuera de alcance y acaba en `question`.

## Parte 4 — Pausas, preguntas y delegaciones

Lo que tiene que hacer:
- **L4:**
  - Una pausa del plan cuyo texto no pide ningún paso de la persona la decide el coordinador (`plan-pause` delegada): sigue sola y lo dice en una línea.
  - La propuesta ofrece delegar `plan-pause` junto a `machine-environment`.
  - Una clave de perfil nueva, `standingDelegations: [{ "row", "scope", "words", "at" }]`, guarda las delegaciones que valen para todos los runs. La propuesta las muestra y el lanzamiento las copia en `settled.md`.
- **L7:** de una pregunta mixta, el coordinador contesta al momento las filas que el plan o `settled.md` ya deciden, y solo escala las de la persona.
- **L8:** un naranja que se repite en las auditorías se pregunta una sola vez, como «hasta rN mientras siga», y vale también para `spending`.
- **L9:**
  - Tras una espera de más de una hora, o un reinicio de la app, el coordinador revisa lo que dejó abierto antes de decir que todo está listo: puertos, pestañas (`state.tabs` de la parte 2), navegadores y logins.
  - La propuesta da la hora estimada de cada pausa con paso humano.
- **L10, la primera mitad: un agente `agents/worker.md` (`baton:worker`)** para el trabajo que el coordinador hace en una pausa. Corre en primer plano, con modelo y esfuerzo de la tabla y con las herramientas justas. El coordinador nunca hace ese trabajo en su propio contexto.
- **L16:** las preguntas abiertas sin respuesta por defecto y las delegaciones que se ofrecen salen como botones antes del de «Sí, lanza».

**Aceptación**
- `templates/baton.json` tiene `standingDelegations`, y `skills/run/SKILL.md` la muestra en la propuesta y la copia al lanzar.
- `prompts/supervisor.md` tiene la ruta de la pregunta mixta (L7) y la del naranja repetido (L8).
- `agents/worker.md` existe con `model`, `effort` y herramientas en su cabecera, y `claude plugin validate . --strict` → 0.
- `skills/event/SKILL.md`, en «Resuming», tiene la revisión de L9.
- `probes-4.md` registra dos sondas CLI: una pausa sin paso humano que sigue sola con la delegación, y una pregunta mixta que se contesta en parte.

## Parte 5 — Opciones del plan, versiones fijadas y la pila

Lo que tiene que hacer:
- **L15:** la línea `baton:` del plan acepta `reviewRounds=`, `criticRounds=` y `snapshot=<repos>`, por encima del perfil. Los lee el paso 1.5 de `skills/run/SKILL.md`, y los documentan `templates/plan.md` y `skills/plan/SKILL.md`.
- **11:** `/baton:setup` (`skills/setup/detect.md`) y la revisión de la hoja en la propuesta marcan como riesgo un `@latest`, o una versión sin fijar, en hooks y gates, y piden fijarla.
- **L19:** la comprobación de máquina (`skills/run/hooks.md`) acepta `stack`, una lista de contenedores que tienen que estar en marcha. Si falta uno, la parte espera en `machine-environment`, como con la memoria.

**Aceptación**
- `skills/run/SKILL.md` lista las tres opciones nuevas, y `templates/plan.md` las enseña en su comentario.
- `skills/setup/detect.md` tiene el aviso de `@latest`, con un ejemplo como `npx x@latest`.
- `skills/run/hooks.md` describe `stack`, y `templates/baton.json` lo trae vacío.
- `probes-5.md` registra una sonda CLI de una propuesta sobre un plan con `reviewRounds=2` que la tabla y el estado muestran.

## Parte 6 — El modelo exacto por `claude -p`

Lo que tiene que hacer (propuestas 24, 32, 38 y la opción 1 de la 41):
- Cuando la fila pide una versión concreta de modelo, o un esfuerzo que la herramienta Agent no puede fijar, el implementador lanza el reviewer o la Critic con `claude -p --model <id> --effort <esfuerzo>`, en primer plano.
- La salida se escribe en un archivo desde el propio comando. Un JSON vacío cuenta como fallo y se repite una vez.
- La línea `Model:` de la review se compara con la fila.
- Los USD del JSON van al resultado de la parte y a `usage.mjs`.
- Como corre en primer plano, el turno de la parte espera de verdad al veredicto: esa es la opción 1 de la 41. La ruta `status: reviewing` sigue para la herramienta Agent.
- `prompts/models.md` dice cuándo una fila va por `claude -p`.

**Aceptación**
- `prompts/implementer.md` trae el comando completo, con el archivo de salida, y la regla del JSON vacío.
- `scripts/usage.mjs` suma el coste de las ejecuciones de `claude -p` que el resultado declara, con su test.
- `probes-6.md` registra una review por `claude -p` en el laboratorio: el comando, la línea `Model:` y los USD.
- `docs/DECISIONS.md` dice qué parte de la 41 queda resuelta y qué no.

## Parte 7 — Sesiones abiertas por adelantado, como opción

Lo que tiene que hacer (propuesta 40, más el aviso de B6):
- Con `openAhead: <n>` en el perfil, el lanzamiento abre en el turno de la persona las sesiones de las `n` partes siguientes, con su modelo y esfuerzo.
- Cada una recibe un brief que dice «espera mi mensaje» y su `.write-check`.
- Cada parte arranca después con un `SendMessage` desde el evento, que funciona en un turno automático.
- Una sesión en espera que ya no responde vuelve a la cadena de respaldo de D-81.
- Sin la clave, nada cambia.
- Con o sin la clave, la propuesta avisa de que cada arranque tras un turno automático puede necesitar un clic de la persona en una tarjeta, y de que de noche eso es una espera.

**Aceptación**
- `templates/baton.json` tiene `openAhead` con valor `0`.
- `skills/run/SKILL.md` (el lanzamiento) y `skills/event/SKILL.md` («The next part's session») describen la ruta con la clave encendida.
- `README.md` dice que encender `openAhead` es una apuesta hasta que S4 se mida, y por qué.
- `probes-7.md` registra una sonda CLI con la app simulada: lanzamiento con `openAhead: 2` y arranque de la parte 2 por mensaje.

## Parte 8 — La entrega: gates por repo, CI local y cuerpos de PR

Lo que tiene que hacer:
- **Gates por repo** (D13 de 0.3): `repos[].gates` en el perfil, y cada parte y la review final corren los gates de sus repos.
- **CI local** (D13): con la clave `localCi` que ya está en la plantilla:
  - si `gh pr checks` falla en segundos por facturación o porque no hay ejecutores, se marca `ciUnavailable`;
  - una sesión reproduce cada job del workflow sobre los HEAD publicados y devuelve una tabla job → comando → exit;
  - el comentario en la PR cuenta como publicación (D7).
- **L14:**
  - El coordinador escribe los cuerpos de PR en la entrega.
  - Comprueba `baseRefName` contra la base del perfil.
  - Los hooks reciben marcadores para las PR hermanas, el orden de merge y el SHA del snapshot.
- **L21:** un paso opcional del cierre lista las carpetas vacías que quedan bajo las raíces que el plan borró.

**Aceptación**
- `skills/event/deliver.md` describe los gates por repo, `localCi` y la comprobación de `baseRefName`.
- `skills/run/hooks.md` lista los marcadores nuevos.
- Las partes de cálculo que añadan scripts tienen tests en `scripts/test/`, y `node --test scripts/` → 0.
- `probes-8.md` registra una entrega en el laboratorio multi-repo, con `gh` simulado y la CI no disponible, que produce la tabla de jobs.

## Parte 9 — El cierre con QA y los recursos exclusivos

Lo que tiene que hacer:
- **D12 de 0.3:** el cierre del plan como fase de baton, en un archivo nuevo, `skills/event/close.md`, que se activa con `closing` en el perfil. Sus pasos, en orden:
  - `freshReviewPerRepo`, que ya es la review final de 0.4 (D-78): se reutiliza, no se duplica;
  - `userReview`;
  - `clientTests`;
  - `qaMatrix`;
  - `qaRound2`;
  - `shortReport`.

  Lo que falla va a partes `FIX` (D-79). Cada sesión del cierre es una parte dinámica con su `result-*.md`.
- **D11 de 0.3:** recursos exclusivos.
  - `resources` en el perfil.
  - Cada parte declara `uses` en el plan o en el mapa.
  - El estado lleva `locks`.
  - Una parte que pide un recurso exclusivo ocupado espera en `waiting.kind: "resource"`.
  - Un recurso de tipo pool da un navegador distinto a cada sesión que corre a la vez.

**Aceptación**
- `skills/event/close.md` existe y `skills/event/SKILL.md` lo enlaza desde la entrega.
- `templates/state.json` tiene `locks`, y `scripts/state.mjs` toma y suelta un recurso, con tests.
- `skills/run/SKILL.md` lee `uses` de una parte.
- `probes-9.md` registra un cierre en el laboratorio con `closing: ["userReview", "shortReport"]` y un recurso exclusivo pedido por dos partes.

## Parte 10 — Ronda en el laboratorio, documentación y la versión 0.5.0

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
- **Una sección del README para pasar de 0.3 o 0.4 a 0.5** («Upgrading»), con los cambios de perfil que un repo como MSG necesita:
  - `runsDir`;
  - `untrackedPolicy: "exclude-local"`;
  - `branchCreatedBy` en la línea `baton:`;
  - `standingDelegations`;
  - el umbral de memoria y `stack`.
- **La versión `0.5.0`** en `plugin.json` y `marketplace.json`.

**Aceptación**
- `docs/DECISIONS.md` recoge la ronda: cada punto de la lista de arriba, visto o no, y el coste por papel sacado de `events.jsonl` y `usage.mjs`.
- `README.md` tiene «What 0.5 adds», «Not seen live» al día y «Upgrading».
- `docs/DESIGN.es.md` describe lo nuevo de 0.5.
- `plugin.json` y `marketplace.json` dicen `0.5.0`; `node --test scripts/` → 0 y `claude plugin validate . --strict` → 0.
