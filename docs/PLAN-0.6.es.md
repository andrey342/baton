# baton 0.6: lo que dejaron abierto la retro de elicitation y el run de 0.5

Cerrar las catorce filas de la lista para 0.6 (`docs/analysis/backlog-0.6.es.md`, §3), que salen de la retro del run `elicitation` de MSG y del propio run de 0.5. Lo que depende de una sonda de la app que nadie ha medido entra apagado por defecto. El run es además la primera prueba en vivo de 0.5. Sale como `0.6.0` al final.

baton: mode=normal delivery=merge base=main

## Ya decidido

- **La fuente es `docs/analysis/backlog-0.6.es.md`.**
  - `L<n>` es la fila `n` de su tabla «Lista para 0.6» (§3); `N<n>` es un punto de la retro elicitation (§1) y `R<n>` una lección del run de 0.5 (§2).
  - Cada parte lee las filas que le tocan y las fuentes que cita cada una: la retro, en `C:/MSG/.claude/runs/_baton-trazas/retro-elicitation.md`, y los archivos del run de 0.5, en `C:/Users/javi-/source/repos/baton/.claude/runs/plan-0-5-es/` (solo en el checkout: `.claude/` está en `.gitignore` y no llega al worktree).
- **`C:\MSG` es solo lectura.** Ninguna parte escribe ahí. Si una lectura fuera del worktree (la retro de MSG, los archivos del run de 0.5) se deniega, la parte cita el backlog, que ya recoge lo que hace falta.
- **Entrega:**
  - `delivery=merge` sobre `main`, una sola vez, al final: merge `--no-ff` y push de `main`.
  - Una entrega `merge` de 0.5 no hace push (`skills/event/deliver.md:155`). El push de `main` es regla de la persona en este repo («cada vez que se necesite, haz commit, merge y push por favor sin preguntar, solo informa», 2026-11-09). Tras el paso 4 de `deliver.md`, hace `git push origin main` solo en su llamada y escribe una fila.
  - La versión `0.6.0` va en `.claude-plugin/plugin.json` y `.claude-plugin/marketplace.json`, sin tag, como 0.4.0 y 0.5.0.
  - Los commits no llevan líneas de atribución.
- **Este plan no tiene pausas.**
  - La persona no quiere que se le pregunte durante el run («bro, no me preuntes, sigue y continua sin preguntar macho», en el `settled.md` de `plan-0-4-es` y de `plan-0-5-es`).
  - Lo que una parte no pueda medir se deja como `no medida`, con el motivo.
- **El plan se commitea en `main` antes del lanzamiento**, como los de 0.4 y 0.5: una entrega `merge` exige el checkout limpio (`skills/event/deliver.md:71`, `:125`). Ese commit no mueve ninguna referencia `archivo:línea` del plan.
- **Las delegaciones de este run.** Las filas de la tabla de `prompts/supervisor.md` que la persona se guarda las decide 0.5 por su cuenta solo cuando están en `state.authority.delegated` (o en `allow`); si no, las escala. Así que, con el sí de la persona y con sus palabras (por ejemplo «sí, lanza; delego publish, merge y push de main, y todo lo delegable, que no se detenga»), el coordinador escribe por STATE en `state.authority.delegated` dos delegaciones, que el lanzamiento copia a `settled.md` (`skills/run/SKILL.md:253`, `:269`), como en el run de 0.5:
  - `publish`: el merge `--no-ff` en `main` y el push de `main`;
  - `*`: toda fila delegable y toda pausa del run, decididas como lo haría el autor del plan y de la forma conservadora; nunca `neverDelegate`, `credentials`, `credential-stores` ni `permissions`.

  Si las palabras del sí no las traen, el coordinador sigue «Words that delegate» (`skills/run/SKILL.md:253`) y, si aún faltan, pregunta una vez en el turno del lanzamiento, antes de arrancar la primera parte.
- **Un arranque rechazado no espera a la tarjeta.** Con la delegación `*`, cuando la app rechaza el arranque de una parte en un turno automático, el coordinador no deja la parte esperando el clic en la tarjeta (`skills/event/SKILL.md:285-290`): la manda por mensaje a la sesión viva de la parte anterior (paso 3 de D-81), como en el run de 0.5 (fila de las 23:39:12Z de su `decisions.md`), con una fila `obs` del rechazo y su texto.
- **Lo que depende de una sonda sin medir entra apagado por defecto, como `openAhead` en 0.5 (D-92).**
  - Son la reanudación tras el límite de uso (L2, sonda S5), seguir pasado el tope de despertares (L7, sonda S8) y `clear_session` antes de mandar una parte a una sesión viva (L10, sondas S4 y S9).
  - Cada uno es una fila delegable nueva, con estos ids, que las partes 3 a 6 usan igual: `usage-limit-wake` (L2), `wake-cap` (L7) y `live-session-clear` (L10). La propuesta de 0.6 la ofrece y puede venir de `standingDelegations`. Sin ella, baton hace lo mismo que 0.5.
  - Hoy la propuesta solo ofrece `machine-environment` y `plan-pause` («Only those two rows», `skills/run/SKILL.md:223`; «Offered at the launch», `prompts/supervisor.md:60`; D-89), en una sola pregunta multiSelect de AskUserQuestion (`:229`), que admite cuatro opciones. Con cinco filas, la propuesta las reparte en dos preguntas de la misma llamada: las dos de 0.5 en una y las tres nuevas en otra.
  - El README dice que encenderlo es una apuesta hasta que su sonda se mida.
- **Este run es la primera prueba en vivo de 0.5**: el plugin instalado es 0.5.0 desde el 2026-12-11.
  - El coordinador apunta como fila `obs` de `decisions.md` lo que vea de la app, con las palabras de la app tal cual. Son las **cuatro clases de `obs` de la app**:
    - cada arranque de una parte, con el tipo de turno (de la persona o automático), el `cwd` que llevaba y si la app lo aceptó;
    - la primera llamada a `archive_session` de cada sesión, con su entrada y la respuesta;
    - cada vez que la cuenta de despertares seguidos sin una palabra de la persona llega a 8 o a 9, con la cuenta;
    - cada parada por el límite de uso, con la hora de reinicio que da la app.
  - Lo que 0.5 haga mal mientras coordina también va como `obs` y al informe. El coordinador corre el 0.5.0 instalado, no el del worktree, así que lo que bloquee el run se arregla en 0.6 (en la parte que toque, o en un replan) y el run sigue a mano, con una fila `obs`. Después de la entrega, un arreglo es un plan nuevo: 0.5 no reabre un run cuyo repo se mergeó en su base (`skills/event/SKILL.md:362`, `skills/run/SKILL.md:291`).
  - La parte 6 pasa las filas de esas cuatro clases a `docs/probes/0.6-app-results.md`.
- **El `decisions.md` del coordinador** de este run es `C:/Users/javi-/source/repos/baton/.baton/runs/plan-0-6-es/decisions.md` (la carpeta del run en el checkout, con el `runsDir` por defecto). Las partes 4 y 6 y sus reviewers lo leen ahí, sin escribir en él. Como una lectura fuera del worktree puede pararse en un permiso que nadie contesta (D-15), antes de arrancar las partes 4 y 6 el coordinador copia además `decisions.md` a la carpeta del run del worktree, `decisions-copy.md`, con la hora de la copia en su primera línea; la parte y su reviewer pueden leer cualquiera de los dos y citan cuál. Al lanzar, el coordinador pone esa ruta en el `{{extra}}` del brief, y escribe en `decisions.md` una fila que nombra las cuatro clases de `obs` de la app, para que la vuelva a leer en cada `done` aunque el chat compacte. Esas filas se escriben también cuando la llamada pasa, no solo cuando falla.
- **La parada en 9 de 0.5 sigue en este run.** 0.5 retiene el siguiente mensaje o arranque al llegar a 9 mensajes o despertares desde la última palabra de la persona, y espera su «Continuar» (`skills/event/SKILL.md:221`). Ninguna delegación de 0.5 la salta, así que este run puede pedir esa palabra aunque no tenga pausas. Es lo que L7 cambia para los despertares.
- **Lo que se prueba sin la app se prueba con sondas CLI**, como en 0.5 (D-54):
  - `claude -p` con el plugin del worktree, sobre un laboratorio con la app simulada.
  - Cada parte deja el registro de sus sondas en `probes-<parte>.md` de la carpeta del run.
  - El laboratorio va en una carpeta temporal, fuera del worktree (D-85).
- **D-11 revisado sigue en pie** (D-73):
  - scripts pequeños de Node ≥ 18 en `scripts/`, sin dependencias, solo para el estado, los registros y la aritmética;
  - nada en segundo plano, salvo el `claude -p` de D-91, que la sesión espera en el mismo turno;
  - los tests van en `scripts/test/`.
- **La política de la Critic no cambia** (propuesta 70): un FAIL exige un P1 o un P2.
- **Idiomas:**
  - El plan está en español.
  - Los archivos de baton (skills, prompts, agentes, plantillas, scripts, README y `docs/DECISIONS.md`) van en inglés.
  - `docs/DESIGN.es.md` y `docs/analysis/*.es.md` van en español.
  - Los dos archivos nuevos de `docs/probes/` van en inglés, como los de 0.4; la sección de los resultados se llama «Seen live in the 0.6 run».
  - Cada parte que cambia el diseño añade su entrada `D-<n>` a `docs/DECISIONS.md`, a partir de D-97, en orden.
- **Las referencias `archivo:línea` de este plan son de `main` en b3ee120.** Una parte que llega después de otra que ha editado ese archivo busca la sección por su nombre o su texto, no por el número.
- **Gates:** `claude plugin validate . --strict` y `node --test scripts/`, los dos con exit 0, en todas las partes. El perfil solo declara el primero, así que el brief añade el segundo al marcador `gates`, como en los runs de 0.4 y 0.5.
- **Preferencias de la persona para la tabla de modelos**, como en el plan de 0.5; la persona las cambia al aprobar la tabla:
  - todas las filas en Opus;
  - esfuerzo `high` como mínimo;
  - el techo es opus/xhigh en cualquier papel;
  - las reviews nunca en Sonnet medium.
- **La ronda de la última parte va al laboratorio multi-repo, con la app simulada**, como en 0.3, 0.4 y 0.5 (D-85, D-96). No se usa ninguna fase de MSG.
- **Una clave o fila nueva que se solapa con otra de 0.5 no la duplica.** La `D-<n>` de la parte dice qué relación tienen, y su aceptación lo comprueba. Las que se solapan:
  - la reanudación tras el límite y `paused.resumeAt` (D-82);
  - seguir pasado el tope y la parada en 8 y 9 de D-69;
  - `clear_session` antes de una parte y el paso 3 de D-81, y `openAhead` (D-92);
  - `beforePart` como lista y el machine check (D-82);
  - la excepción de `neverDelegate` y `authority.delegated` (D-89);
  - el campo de la actualización y `trace` (D-84, D-86).

## Preguntas abiertas

- **Q1** (parte 6): ¿ejecutas tú el kit de sondas de la parte 1 en un chat aparte mientras corre el run, y me pasas la ruta de sus resultados antes de la parte 6? — por defecto: no. Las filas de los resultados se quedan con su indicio parcial o `no medida`, más lo que el coordinador vea en vivo, y lo que depende de una sonda sigue apagado por defecto. Con un sí: hasta la entrega, el kit está en el worktree, en `C:/Users/javi-/source/repos/baton/.claude/worktrees/baton-plan-0-6-es/docs/probes/0.6-app.md`, y el coordinador se lo dice a la persona cuando la parte 1 acaba; el coordinador escribe en `settled.md` la ruta que le dé la persona, y la parte 6 lee ese archivo. Si al arrancar la parte 6 `settled.md` no tiene la ruta, Q1 cuenta como no, con una fila.
- **Q2** (parte 2): para que el registro de hallazgos esté completo antes de la Critic (L3), ¿(a) la parte escribe `findings-<parte>.jsonl` y la Critic comprueba ese archivo, o (b) el brief dice que el registro se completa en el `done`? — por defecto: (b), y además el coordinador llama a `findings.mjs log` en cada evento que lea los archivos de la parte.
- **Q3** (parte 2): ¿admite D-76 una tubería entre comandos que solo leen y un `cd <ruta> &&` delante de un comando que solo lee (L14)? — por defecto: sí. Un comando con efecto sigue solo en su llamada, sin `cd` delante ni tubería detrás.
- **Q4** (parte 6): ¿se crea `CLAUDE.md` en este repo con las dos reglas de «Repeated findings» del informe de 0.5? — por defecto: no.
- **Q5**: ¿`claude plugin validate <ruta absoluta de la carpeta de la parte> --strict` cuenta como el gate del perfil, sin desviación? — por defecto: sí, porque es la misma carpeta.

## Requisitos

- La app reiniciada después de actualizar el plugin a 0.5.0, para que el chat que coordina cargue las skills de 0.5.0.

## Supuestos

- El chat que coordina tiene `start_session`, `archive_session`, `get_session`, `SendMessage`, `CronCreate` y `CronDelete`, cargadas o diferidas.
- `clear_session` existe en la app (`mcp__ccd_session_mgmt__clear_session`) y vacía el contexto de una sesión sin archivarla.

## Parte 1 — Las sondas de 0.6 (L1)

Lo que tiene que hacer:
- **Un kit nuevo, `docs/probes/0.6-app.md`**, para que la persona lo ejecute en un chat aparte, con la forma del de 0.4 (`docs/probes/0.4-app.md`). Las sondas, cada una con las llamadas, lo que se apunta tal cual y la fila `L<n>` que decide:
  - **S2:** `start_session` desde un turno automático con el worktree como `cwd`, escrito con `\`, y sin `cwd`. Decide L1 y el reintento de D-72.
  - **S4:** una sesión abierta por adelantado, despertada por un mensaje desde un turno automático tras 30 minutos o más. Decide `openAhead` y L10.
  - **S5:** un `CronCreate` de una vez cancelado con `CronDelete`, y otro de control que salta. Decide L2.
  - **S7, nueva:** la primera llamada a `archive_session` con `session` igual al id, y otra sin `session`, cada una sobre una sesión de sonda distinta. Decide L4.
  - **S8, nueva:** los fines de turno seguidos que la app entrega sin una palabra de la persona, contados hasta que deje de entregarlos o hasta 15. Los fines de turno salen de sesiones de sonda que terminan turnos por sí solas, como en R3 (13 despertares con 8 mensajes), porque los mensajes tienen su propio límite de 10 (D-33). Decide L7 y vuelve a medir lo que vio D-56.
  - **S9, nueva:** `clear_session` desde un turno automático sobre una sesión de sonda, y después un mensaje: la sesión contesta sin el contexto anterior. Decide L10.
- **`docs/probes/0.6-app-results.md`**, con una fila por sonda y una sección «Seen live in the 0.6 run» vacía, que llena la parte 6. Cada fila empieza con el indicio parcial que ya hay, citando su fuente del backlog (§1 y §2), o `no medida` si no hay ninguno:
  - S2: el arranque rechazado de R1, en un turno automático con `cwd` en el worktree, sin el texto de la app; el rechazo de P4 en fase5, en un turno automático y sin `cwd` registrado (retro fase5, B6); los arranques sin `cwd` aceptados en turnos automáticos en proyecciones-version, fase6, post-fase6 y elicitation (R1, D-62); en `seg`, el arranque sin `cwd` aceptado en un turno automático y el de `cwd` igual a la carpeta del chat rechazado; y en el turno de la persona, `cwd` con `/` rechazado y con `\` aceptado (`docs/probes/0.4-app-results.md`, fila S2 y «### S2»);
  - S4: la sesión viva de R1, despertada por mensaje desde turnos automáticos diez veces, aunque no era una sesión abierta por adelantado;
  - S7: la llamada del 2026-12-11 sin `session`, denegada por el hook con una etiqueta descriptiva, y la repetición que pasó (N4, R5);
  - S8: los 13 despertares seguidos de R3, a las 02:42Z, frente a D-56;
  - S5 y S9: `no medida`.
- **La `D-<n>`** dice qué decide cada sonda y qué clave o fila queda apagada hasta que se mida. Amplía D-71.

**Aceptación**
- `docs/probes/0.6-app.md` tiene S2, S4, S5, S7, S8 y S9, cada una con sus llamadas, lo que se apunta tal cual y la fila `L<n>` que decide.
- `docs/probes/0.6-app-results.md` tiene una fila por sonda, con el indicio parcial de la lista de arriba y su fuente en S2, S4, S7 y S8, `no medida` en S5 y S9, y la sección «Seen live in the 0.6 run».
- `docs/DECISIONS.md` tiene la entrada de la parte, con cada sonda, su fila `L<n>`, la clave o fila que queda apagada hasta medirla, y que S8 vuelve a medir D-56.
- `claude plugin validate . --strict` → 0 y `node --test scripts/` → 0.

## Parte 2 — El registro, el reviewer y las rondas (L3, L8, L9, L14)

Lo que tiene que hacer:
- **L3, el registro antes de la Critic**, con la respuesta a Q2:
  - el coordinador llama a `findings.mjs log` en cada evento de la parte que lea sus archivos, no solo en las escrituras de un `done`, `blocked` o `failed` («Logging findings» de `skills/event/SKILL.md`);
  - con (b), `templates/brief.md` y `prompts/implementer.md` dicen que el registro se completa en el `done` y que ninguna Critic lo comprueba antes;
  - con (a), la parte escribe `findings-<parte>.jsonl` en su carpeta antes de lanzar la Critic, la Critic comprueba ese archivo, y `findings.mjs log` lo une al registro en el `done`, con un test.
- **L8, un commit que solo anota resultados no abre ronda.** En una parte de cierre, tras la Critic PASS, un commit que solo cambia documentos para anotar los resultados de las repeticiones no lleva otra ronda de review ni de Critic.
  - El bloque de resultado de `prompts/implementer.md` lleva una línea `annotations:` con cada archivo y la fuente de cada cifra (un TRX, un log, un informe).
  - En el `done`, el coordinador comprueba que esos commits solo tocan esos archivos y que cada cifra coincide con su fuente, y escribe una fila.
  - Un commit que toque código, un contrato, un test o una regla sigue abriendo ronda.
  - La comprobación de `done` es `batches.mjs inventory` (`skills/event/SKILL.md:73`, `:140`; `scripts/batches.mjs:476`). Compara el conjunto de archivos del inventario de la última ronda con el de `git diff <startSha>...HEAD` y comprueba dos filas al azar (`checkInventory`, `:417-450`). Un commit posterior que solo edita archivos ya inventariados pasa hoy sin que nada lo vea, y uno que añade un archivo da exit 1. Ninguna review apunta el HEAD que revisó (`agents/reviewer.md:19`, `:64`).
  - Así que el resultado apunta, junto a `annotations:`, el HEAD de la última ronda (`reviewedHead: <sha>`), y `inventory` acepta `--after <sha>`: cada archivo cambiado en `<sha>..HEAD` tiene que estar en `annotations:` (si no, exit 1), y los de `annotations:` que no estaban en el inventario no cuentan como faltantes. `skills/event/SKILL.md` pasa `--after` cuando el resultado lo trae, y `inventory` lee la lista de `annotations:` del `result-<parte>.md` de la carpeta del run. Con `--after`, las dos filas al azar se leen en `reviewedHead`, no en HEAD (`scripts/batches.mjs:436-441`), para que un archivo anotado no falle por suerte.
  - Cambia D-77 (ningún commit tras la última ronda, `prompts/implementer.md:57`) y D-78 (la parte de cierre, `:69`).
- **L9, todas las variantes de una afirmación falsa.**
  - `agents/reviewer.md`: un hallazgo que es una afirmación falsa en la documentación lista todas sus apariciones, buscadas con al menos tres variantes de la frase, y la búsqueda.
  - `prompts/implementer.md`, paso 4: el resultado pega la búsqueda y el número de coincidencias antes de la ronda siguiente.
  - Amplía D-77.
- **L14, «un comando por llamada».**
  - `agents/reviewer.md` ya dice que un gate nunca se redirige ni pasa por una tubería (`:42`). La parte lo hace explícito: nombra `>`, `*>` y `2>&1`, y el caso de elicitation (cinco salidas de gate sacadas con `*>`).
  - Con la respuesta a Q3, cada archivo que dice qué comandos pueden compartir una llamada dice lo mismo de las tuberías entre lecturas y del `cd` delante de una lectura. Hoy son, en b3ee120: `prompts/implementer.md:14` (regla 5), `skills/run/SKILL.md:28`, `skills/event/SKILL.md:15`, `skills/event/deliver.md:5`, `agents/explorer.md:16`, `skills/setup/detect.md:3`, `skills/status/SKILL.md:12` y `agents/reviewer.md:36` (las lecturas del reviewer; `:42`, los gates, sigue sin tuberías) y `README.md:256` («lets reads be chained»). `prompts/supervisor.md` no la tiene y no la gana: sigue la de `skills/run/SKILL.md`. `agents/worker.md:20` se queda con su regla propia (cada comando que el prompt nombra, solo), porque el worker corre comandos con efecto.
  - Cambia D-76, tal como lo amplió D-88 (el código de salida y el bucle de espera).

**Aceptación**
- «Logging findings» de `skills/event/SKILL.md` llama a `log` en cada evento que lee los archivos de la parte; con (b), `templates/brief.md` y `prompts/implementer.md` dicen que el registro se completa en el `done` y que ninguna Critic lo comprueba antes; con (a), un test de `findings.mjs` sobre `findings-<parte>.jsonl` pasa.
- `prompts/implementer.md` tiene la línea `annotations:` en el bloque de resultado y la regla de L8; la comprobación de `done` de `skills/event/SKILL.md` pasa `--after`, compara cada cifra de `annotations:` con su fuente y escribe la fila; los tests de `batches.mjs` en `scripts/test/` cubren, con `--after` y las filas leídas en `reviewedHead`, un commit posterior que solo toca archivos de `annotations:` (exit 0, también si añade uno nuevo), uno que edita un archivo ya inventariado que no está en `annotations:` (exit 1) y uno que añade otro archivo (exit 1); `probes-2.md` registra una sonda CLI con una parte de cierre cuyo último commit solo anota resultados y acaba `done` sin otra ronda.
- `agents/reviewer.md` tiene la regla de las variantes (L9), y la de no redirigir un gate nombra `>`, `*>`, `2>&1` y el caso de elicitation (L14); el paso 4 de `prompts/implementer.md` pide la búsqueda y su número.
- `grep -rn -e chained -e pipe -e "cd .*&&" prompts agents skills README.md` encuentra la regla de Q3 en cada archivo de la lista de L14 con las mismas palabras, y ninguna frase que la contradiga (salvo la regla propia de `agents/worker.md` y la de los gates).
- La `D-<n>` de la parte dice qué cambia de D-76 (con D-88), D-77, D-78, y de D-86 cuándo corre `findings.mjs log`.

## Parte 3 — Despertarse solo: el límite de uso y el tope de despertares (L2, L7)

Lo que tiene que hacer:
- **L2, reanudar tras el límite de uso**, con una fila delegable nueva, apagada sin delegación.
  - Con la fila delegada y `CronCreate` disponible, en la pausa del límite de uso el coordinador programa un solo despertar de una vez a la hora de `resumeAt` más 5 minutos y guarda su id en el estado.
  - El turno de ese despertar retoma el run por «Resuming a paused run», pero no es una palabra de la persona: no lleva `person`, cuenta como un despertar y no pone a cero `messagesSinceUser` ni `wakesSinceUser` (D-33). Si toca arrancar una sesión, sigue la cadena de D-81 de un turno automático.
  - Una palabra de la persona antes de esa hora, o un `/baton:status` stop o pause, lo cancela con `CronDelete`, y el estado lo dice; `skills/status/SKILL.md` carga `CronDelete`. Con `resumeAt` nulo (la hora del reinicio no se sabe, `skills/event/SKILL.md:311`), no se programa nada.
  - Sin la fila o sin `CronCreate`, todo sigue como en 0.5. El resultado de S5 solo cambia el README y la `D-<n>`. El de S8 tampoco cambia ningún valor por defecto: si llega por Q1, la parte 6 lo pone en el README y en su `D-<n>`, y ajustar la parada de 9 a la medida queda para el plan siguiente.
  - `CronCreate` y `CronDelete` entran en la lista de herramientas que `/baton:run` y `/baton:event` cargan con ToolSearch (`skills/run/SKILL.md:32` y `skills/event/SKILL.md:15`). La frase de `skills/event/SKILL.md:15` que prohíbe programar despertares («no `ScheduleWakeup`, `CronCreate` or `/loop`») pasa a admitir este, solo con la fila delegada.
  - El turno que abre el despertar se traza en `events.jsonl` con un origen propio, `scheduled`, que `state.mjs` acepta junto a `person`, `session` y `notification`.
  - Cambia D-75 y D-82 (`skills/event/SKILL.md:312`).
- **L7, seguir pasado el tope de despertares**, con una fila delegable nueva, para el run o permanente.
  - Con ella, al llegar a 9 despertares seguidos el coordinador no se para: manda un push a los 8 y cada 5 después, y sigue.
  - Los mensajes no cambian: la parada en 9 sigue en pie, porque el límite de 10 está medido (D-33).
  - Si la app deja de entregar fines de turno (D-56), «sigue» retoma el run como hoy.
  - Cambia la parada de D-69.
- **La propuesta ofrece las dos filas**, `usage-limit-wake` y `wake-cap`, junto a `machine-environment` y `plan-pause`, como dice «Ya decidido»: cambia «Only those two rows» (`skills/run/SKILL.md:223`) y «Offered at the launch» (`prompts/supervisor.md:60`), y reparte las opciones en dos preguntas (D-89).

**Aceptación**
- «The account's usage limit» de `skills/event/SKILL.md` describe el despertar programado con la fila, su cancelación y la vuelta a 0.5 sin ella; `templates/state.json` tiene el campo del despertar.
- `scripts/state.mjs` valida ese campo, con tests: un despertar sin la fila delegada se rechaza; el turno del despertar no pone a cero las cuentas; la cuenta de despertares no para en 9 con la fila y sí sin ella; la de mensajes para en 9 siempre.
- `skills/run/SKILL.md` (`:223`, `:229`) y `prompts/supervisor.md` (`:60`) ofrecen `usage-limit-wake` y `wake-cap` en la pregunta de las filas nuevas; `skills/run/SKILL.md` y `skills/event/SKILL.md` cargan `CronCreate` y `CronDelete` con ToolSearch, y la frase de `skills/event/SKILL.md:15` sobre despertares programados admite el de L2; `prompts/supervisor.md` tiene las dos filas en su tabla de autoridad; `state.mjs` acepta el origen `scheduled`, con un test; «The message quota» de `skills/event/SKILL.md` separa despertares y mensajes: con la fila de L7, el push a los 8 despertares y cada 5 después, sin retener nada; sin ella, la parada en 9 de 0.5; los mensajes, la parada en 9 siempre.
- `probes-3.md` registra tres sondas CLI con `CronCreate` simulado: una pausa por el límite que programa un despertar y se retoma; una palabra de la persona que lo cancela; y un run con la fila de L7 que pasa de 9 despertares con un push.
- La `D-<n>` de la parte dice qué cambia de D-69, D-75, D-82 y D-89 (la oferta de filas), que la fila de L2 se aparta de la regla de D-75 y de la fila 2 del backlog («mientras S5 no esté medida, sigue como en 0.5»): con la delegación, el despertar se enciende antes de medir S5, como apuesta, y que la de L7 lo es hasta medir S8, que vuelve a medir D-56.

## Parte 4 — Las llamadas a la app y las sesiones (L4, L10, L13)

Lo que tiene que hacer:
- **L4, `archive_session`.**
  - Antes de cambiar nada, la parte lee las filas `obs` de `archive_session` que este run ya ha escrito, en el `decisions.md` del coordinador («Ya decidido»), y apunta en su resultado la hora de corte (la de lectura o, si leyó `decisions-copy.md`, la de la primera línea de la copia; 0.5 manda `session` con el id desde la primera llamada, `skills/event/SKILL.md:195`).
  - Si esas filas muestran que la primera llamada pasa, D-87 se queda como está y la parte solo lo anota.
  - Si muestran que se deniega, o si no hay ninguna (por ejemplo, porque las partes fueron por mensaje a una sesión viva y no se archivó nada), la primera llamada deja fuera `session`, como dice la herramienta, y se mantiene la repetición con la entrada exacta que cite la denegación. Sin filas, la `D-<n>` lo dice y se apoya en la denegación del 2026-12-11 (N4).
  - Una sesión que la app rechaza por estar en uso o abierta en pantalla no se intenta más durante el run. Se intenta una vez al cierre, solo si el cierre corre en el turno de la persona, donde la app puede pedirle permiso en su tarjeta. En un cierre en turno automático no se intenta. En los dos casos en que no se archiva (rechazo o turno automático), el informe y la línea final le dicen a la persona que la archive desde la barra lateral.
  - Cambia D-87.
- **L10, una parte mandada a una sesión viva que ya llevó otras** (paso 3 de D-81): la fila delegable nueva `live-session-clear`, apagada sin delegación, que la propuesta ofrece en la pregunta de las filas nuevas (como en la parte 3).
  - Con ella, el coordinador llama a `clear_session` sobre esa sesión antes del mensaje de arranque, y el mensaje es el arranque completo de la parte (el brief, `settled.md`, los resultados anteriores).
  - Si la app rechaza `clear_session`, se apunta una fila `obs` y la parte se manda sin vaciar, como en 0.5.
  - Una sesión abierta por adelantado (D-92) no se vacía: no ha llevado ninguna parte.
  - Amplía el paso 3 de D-81 y dice su relación con D-92.
- **L13, la carpeta vacía del worktree.** Donde ocurre el último archivado, el de la sesión de la última parte, en cada camino: «close» de `/baton:status` (`skills/status/SKILL.md:65`), y «Archiving sessions» de `/baton:event` (`skills/event/SKILL.md:191`) para el cierre que sigue enseguida a un merge (`skills/event/deliver.md:162`). Allí, justo después de ese archivado, `rmdir` de la carpeta del worktree si está vacía, un comando por llamada y nunca un borrado recursivo. Si sigue ocupada, una fila lo dice y `state.delivery.worktree` lo recoge. Amplía D-35 y D-82.

**Aceptación**
- La llamada a `archive_session` de `skills/event/SKILL.md` y de `skills/status/SKILL.md` sigue lo que la parte decidió, y la `D-<n>` cita las filas `obs` de `archive_session` del run hasta la hora de corte del resultado, o dice que no había ninguna; las dos skills tienen la ruta de la sesión «en uso», con la línea a la persona.
- `prompts/supervisor.md` tiene la fila `live-session-clear`; `skills/run/SKILL.md` la ofrece en la pregunta de las filas nuevas; `skills/event/SKILL.md` la usa en el paso 3 de D-81, con la ruta del rechazo; `clear_session` está en la lista de ToolSearch de `skills/run/SKILL.md` («Rules for every step»), de `skills/event/SKILL.md` (`:15`) y de `skills/status/SKILL.md` (`:12`).
- «close» de `skills/status/SKILL.md` y «Archiving sessions» de `skills/event/SKILL.md` (el cierre tras un merge) tienen el `rmdir` justo después del archivado de la sesión de la última parte, y la fila si la carpeta sigue ocupada; `skills/event/deliver.md` (paso 2, `:93`) no lo tiene, porque allí esa sesión aún no se ha archivado.
- `probes-4.md` registra tres sondas CLI con la app simulada: un `archive_session` cuya primera llamada se deniega y cuya repetición pasa; una parte mandada a una sesión viva con la fila de L10; y el `rmdir` al cierre.
- La `D-<n>` de la parte dice qué cambia de D-35, D-81, D-82, D-87 y D-89 (la oferta de filas), y qué relación tiene la fila de L10 con `openAhead` (D-92).

## Parte 5 — El perfil, las delegaciones y la actualización (L5, L6, L11, L12)

Lo que tiene que hacer:
- **L5, `beforePart` como lista.** `hooks.beforePart` acepta una lista de hooks, de sesión y del coordinador, y el machine check es uno de ellos; corren en orden. Un objeto solo sigue valiendo. Todo lo que lee o describe `beforePart` como un objeto pasa a la lista: el arranque de `/baton:event` (`skills/event/SKILL.md:278`), `machineParts` de `/baton:run`, la forma de un hook (`skills/run/hooks.md:9`), los hooks de sesión que se pasan al brief (`hooks.md:75`: uno de sesión dentro de la lista sigue llegando al brief), `skills/setup/detect.md:38`, `prompts/supervisor.md:63` (`hooks.beforePart.machine.runContainers`) y `README.md` (`:66`, `:162`). Cambia D-82 y la frase de `skills/run/hooks.md:73`.
- **L6, las delegaciones permanentes las escribe la persona.**
  - «Upgrading» del README lo dice.
  - `/baton:setup`, en el turno de la persona, ofrece escribir `standingDelegations`: lista las filas delegables, pide sus palabras y escribe la entrada con su hora.
  - `/baton:run` y `/baton:event` dicen que un coordinador nunca escribe `standingDelegations`.
  - Amplía D-89.
- **L12, una excepción a `neverDelegate`.** Una delegación de una fila de `neverDelegate` vale solo con un campo que nombre la excepción y un alcance de un solo caso, por ejemplo `install-software` solo para el plugin baton.
  - `credentials`, `credential-stores` y `permissions` nunca la admiten.
  - `scripts/state.mjs` (hoy `:508`) y `prompts/supervisor.md` (`:46`, `:55`) la aceptan así y la rechazan de cualquier otra forma; `templates/baton.json` (`$standingDelegations`, `:47`) y «Standing delegations» de la propuesta en `skills/run/SKILL.md` (`:183`) lo dicen igual.
  - Cambia D-67 y D-89.
- **L11, actualizar baton con un run vivo.**
  - Un campo oficial de `state.json`, escrito por un evento de `state.mjs`, con la versión de antes y la de después, la hora y los cambios de perfil aplicados y pendientes.
  - Para saber la versión de antes, `state.json` guarda en `propose` la versión del plugin que lo carga, del `plugin.json` de `PLUGIN`; hoy solo guarda la versión del esquema.
  - Lo escribe `/baton:event` («Resuming») o `/baton:status` cuando la persona dice que ha actualizado baton con el run vivo, o cuando el coordinador ve que la versión del `plugin.json` cargado no es la guardada en el estado.
  - «Install» del README da el comando que se usó el 2026-12-11: `claude plugin marketplace update baton` y después `claude plugin update baton@baton`, en lugar de instalar otra vez.
  - Dice también que la actualización pide reiniciar, y que no está medido si basta una sesión nueva.
  - «Upgrading» repite que el plugin va a nivel de usuario y vale para todos los repos.
  - Amplía D-12, D-86 y D-96.

**Aceptación**
- `skills/run/hooks.md` y `templates/baton.json` describen `beforePart` como lista, con un ejemplo de un hook de sesión y el machine check a la vez; la frase de `:73` ya no está; `grep -rn beforePart skills prompts templates README.md`: cada coincidencia que lee o describe la forma de la clave la trata como lista (o dice que un objeto solo sigue valiendo); las que solo la nombran entre los cambios de perfil (`templates/report.md`, `skills/event/deliver.md`) no cuentan, y `probes-5.md` registra una sonda CLI con los dos hooks.
- `skills/setup/SKILL.md` ofrece escribir `standingDelegations` en el turno de la persona, y `skills/run/SKILL.md` y `skills/event/SKILL.md` dicen que un coordinador nunca la escribe; `probes-5.md` registra una sonda CLI de `/baton:setup` que la escribe con las palabras de la persona.
- `scripts/state.mjs` tiene tests: `install-software` con la excepción pasa, sin ella se rechaza, y `credentials` con la excepción se rechaza; `propose` guarda la versión del plugin; el evento de la actualización se guarda en su campo con la versión de antes y la de después. `skills/event/SKILL.md` («Resuming») y `skills/status/SKILL.md` dicen cuándo se llama a ese evento, con los dos disparos (la palabra de la persona y la versión distinta); `probes-5.md` registra una sonda CLI con un `state.json` de una versión anterior que dispara el evento al retomar. `templates/baton.json` y `skills/run/SKILL.md` dicen lo mismo que `state.mjs` de la excepción.
- `README.md` («Install» y «Upgrading») tiene los comandos y las frases de L11 y la de L6 (las delegaciones permanentes las escribe la persona), y la `D-<n>` de la parte dice qué cambia de D-12, D-67, D-82, D-86, D-89 y D-96, y qué relación tiene el campo nuevo con `trace` (D-84).

## Parte 6 — Lo visto en vivo, la ronda en el laboratorio, documentación y 0.6.0

Lo que tiene que hacer:
- **Lo visto en vivo.** La parte lee las filas `obs` de las cuatro clases de la app («Ya decidido») que el coordinador de este run ha escrito, en su `decisions.md`, apunta en la sección la hora de corte (la hora a la que lo leyó o, si leyó `decisions-copy.md`, la de la primera línea de la copia), y pasa las de hasta esa hora a la sección «Seen live in the 0.6 run» de `docs/probes/0.6-app-results.md`:
  - cada arranque, con su turno, su `cwd`, el texto de la app y si se aceptó;
  - las primeras llamadas a `archive_session`;
  - los despertares seguidos;
  - las paradas por el límite de uso.

  Cada fila de sonda añade lo que esas filas muestran a su indicio parcial, o sigue como la dejó la parte 1. Con Q1 respondida que sí, también los resultados del kit, del archivo cuya ruta está en `settled.md`.
- **Una ronda en el laboratorio multi-repo**, con un plan de al menos cuatro partes y modelos distintos por parte. Ejercita:
  - el despertar tras el límite de uso, con `CronCreate` simulado (L2);
  - seguir pasado el tope de despertares (L7);
  - la primera llamada a `archive_session` como la dejó la parte 4 (L4);
  - una parte mandada a una sesión viva con `clear_session` (L10);
  - `beforePart` con un hook de sesión y el machine check (L5);
  - un commit que solo anota resultados en una parte de cierre (L8);
  - el registro de hallazgos en cada evento (L3).
- **La documentación al día:**
  - `README.md`, con «What 0.6 adds», su lista «Not seen live», «Upgrading» de 0.5 a 0.6 y «Limits of the app» con lo visto en vivo;
  - `docs/DESIGN.es.md`, con la sección de 0.6;
  - `docs/DECISIONS.md`, cuya entrada de la parte dice además que el cambio del perfil por el gate con la ruta de la parte (D-82, Q5) sigue abierto: escribir `.claude/baton.json` es de la persona.
- **Con Q4 respondida que sí**, `CLAUDE.md` con las dos reglas de «Repeated findings» del informe de 0.5.
- **La versión `0.6.0`** en `plugin.json` y `marketplace.json`.

**Aceptación**
- `docs/probes/0.6-app-results.md` tiene la sección «Seen live in the 0.6 run», con la hora de corte y una línea por cada fila `obs` de las cuatro clases de la app escrita hasta esa hora, que cita la hora de la fila, y cada fila de sonda dice lo que esas líneas añaden a su indicio, o sigue como la dejó la parte 1.
- `docs/DECISIONS.md` recoge la ronda: el plan del laboratorio, con sus partes (cuatro o más) y el modelo de cada una; cada punto de la lista de arriba, visto, con la fila de `decisions.md` o la línea de `events.jsonl` del laboratorio que lo muestra, o no visto, solo cuando la app simulada no puede producirlo, con la fila o la línea del intento; el coste por papel, sacado de `events.jsonl` y `usage.mjs`; y que el cambio del perfil por el gate con la ruta (D-82, Q5) sigue abierto.
- `README.md` tiene «What 0.6 adds», «Not seen live», «Upgrading» y «Limits of the app» al día, y dice que encender las filas de L2, L7 y L10 es una apuesta hasta medir su sonda; `docs/DESIGN.es.md` describe lo nuevo de 0.6.
- Con la ruta de Q1 en `settled.md`, `docs/probes/0.6-app-results.md` tiene los resultados del archivo cuya ruta está en `settled.md`, citándolo; con Q4 respondida que sí, `CLAUDE.md` existe con las dos reglas. Con las respuestas por defecto, ninguna de las dos cosas.
- `plugin.json` y `marketplace.json` dicen `0.6.0`; `node --test scripts/` → 0 y `claude plugin validate . --strict` → 0.
