# baton 0.3.1 y 0.4: fiabilidad y calidad de lo que se entrega

Arreglar los bugs de 0.3 que la Fase 4 de MSG encontró en nueve runs reales (0.3.1, partes 1 a 6), y después atacar la causa del correctivo de fase4a, que se llevó el 77 % del coste: reviews que no aplican las reglas del repo, entregas que crecen sin aviso, gates verdes que saltan tests y correctivos fuera de baton (0.4, partes 7 a 15). La fuente es `docs/analysis/fase4a.es.md`, con sus 75 propuestas, y las retros de `C:/MSG/.claude/runs/_baton-trazas/retro-*.md`.

baton: mode=normal delivery=merge base=main decided=§1

## Ya decidido

- **0.3.1 sale aparte y primero.** Son las partes 1 a 6. Se entrega en la pausa antes de la parte 7: merge `--no-ff` en `main`, push de `main` y versión `0.3.1` en `.claude-plugin/plugin.json` y `.claude-plugin/marketplace.json`, sin tag, como 0.3.0. 0.4 son las partes 7 a 15, y sale como `0.4.0` al final.
- **Dónde va cada propuesta** lo dice la tabla de §1, que cuenta como decidida. Lo que §1 manda a 0.5 no entra en este plan, aunque una parte toque el mismo archivo.
- **Política de la Critic (propuesta 70):** un `Verdict: FAIL` de la Critic exige al menos un hallazgo P1 o P2. Un P3 de la Critic es una nota: el implementador lo arregla dentro de la siguiente ronda de review, que lo comprueba, sin volver a pasar por la Critic, y va al informe. Un criterio de aceptación que no se cumple, o un contrato roto (API, esquema, formato que otros leen), nunca es P3: `agents/reviewer.md` lo dice.
- **Archivar las sesiones verificadas (propuesta 56) va por defecto:** la clave de perfil `archiveVerifiedSessions`, `true` por defecto, se ve en la línea de opciones de la propuesta, así que la persona puede decir que no al aprobar. Nunca se archiva una sesión que trabaja, ni la de la última parte antes del cierre (puede hacer falta para la CI). Archivar libera de 0,5 a 1 GB por sesión, ya medido en `post4c-idem`.
- **D-11 cambia:** baton puede llevar scripts pequeños de Node en `scripts/`, solo para el estado, los registros y la aritmética (aplicar y validar `state.json`, hallazgos y repetidos, tandas de auditoría, id del run, traza). Nada de vigilantes, hooks ni procesos en segundo plano. Node ≥ 18 y ninguna dependencia: solo módulos de Node. Los tests van en `scripts/test/` y corren con `node --test scripts/`. El preflight de `/baton:run` comprueba `node --version`; sin Node ≥ 18, la propuesta lo dice y el lanzamiento no sigue. La decisión es de la persona («Sí, las cinco», 2026-12-03) y se escribe como entrada nueva en `docs/DECISIONS.md`, que sustituye a D-11.
- **Idiomas:** el plan está en español. Los archivos de baton (skills, prompts, agentes, plantillas, scripts, README y `docs/DECISIONS.md`) van en inglés, y `docs/DESIGN.es.md` en español. Cada parte que cambia el diseño añade su entrada `D-<n>` a `docs/DECISIONS.md`, a partir de D-71, en orden.
- **Gates:** `claude plugin validate . --strict` en todas las partes, y `node --test scripts/` desde la parte 3. Los dos con exit 0.
- **Las sondas de la app las hace la persona.** Una sesión de implementador no puede arrancar sesiones, y la app solo deja arrancarlas en un turno de la persona. Por eso la parte 1 escribe un kit de sondas y la pausa antes de la parte 2 lo ejecuta la persona, en un chat de escritorio. Los resultados quedan en `docs/probes/0.4-app-results.md` del worktree del plan, y las partes 2, 5 y 11 diseñan con ellos.
- **Lo que se prueba sin la app** se prueba con sondas CLI como en D-54: `claude -p` con el plugin del worktree sobre un laboratorio con la app simulada. Cada parte deja el registro de sus sondas en `probes-<parte>.md` de la carpeta del run, con el comando, la salida relevante y el resultado. El laboratorio va en la carpeta del run o en una carpeta temporal, nunca en el checkout de baton fuera del worktree.
- **`C:\MSG` es solo lectura.** Ninguna parte escribe ahí. Las retros y los runs de MSG se leen como evidencia.
- **Si la sonda S4 (sesiones abiertas por adelantado) sale mal** (la sesión en espera caduca, no despierta con un mensaje en un turno automático, o la espera cuesta más que un arranque), la parte 11 hace solo la cadena de respaldo de la propuesta 6, y la 40 pasa a 0.5 con su entrada en `docs/DECISIONS.md`. Si sale bien, la 40 entra entera.
- **Si la sonda S5 dice que un despertar programado no se puede cancelar,** baton no programa ningún despertar de respaldo (propuestas 7 y 72), y lo dice en `docs/DECISIONS.md`.
- **El brief sigue citando por rangos de línea** las secciones decididas de un plan largo. Las retros de MSG lo dan por decisión tomada en `fase4a-limites`, y no se toca en este plan.
- **Este plan lo ejecuta baton 0.3.0, el instalado.** Los cambios de las partes no cambian al coordinador que lo lleva. Si una sesión de parte no puede escribir en la carpeta del run (el bug de la propuesta 71), el coordinador copia sus archivos desde `side-session-notes`, como en `post4c-idem`, dice de dónde salen y lo apunta como `obs`.
- **Preferencias de la persona para la tabla de modelos:** las reviews nunca en Sonnet medium, y el techo es opus/xhigh en cualquier papel.
- **Entrega:** `delivery=merge` sobre `main`, en la pausa antes de la parte 7 (0.3.1) y al final (0.4). El push de `main` tras cada merge es regla de la persona en este repo; al lanzar lo delega con una frase («autorizo push de main tras cada entrega»). Los commits no llevan líneas de atribución.
- **Las tres pausas de este plan son de la persona.** La de antes de la parte 2 la necesita a ella (las sondas). Las de antes de las partes 7 y 15 las puede delegar al lanzar.

## 1. Dónde va cada propuesta

| Propuestas | Dónde | Nota |
|---|---|---|
| 34 | — | Retirada: la causa fue una caída de Claude Code por memoria |
| 71, 48 (con la 13), 18 (solo el aviso), 22, 25 | Parte 2 | La 13 entra por la 48; su parte de README, en la parte 11 |
| 8, 20, 42, 47, 54, 74 (campos de relevo), `createdBy`, `branchSha`, id del run | Parte 3 | La 74 completa (traza) sigue en la parte 14 |
| 49, 53, 28, 67, hallazgos de la Critic en el registro | Parte 4 | |
| 21, 35, 66, 7 y 72 (según S5), 41 (opciones 2 y 3) | Parte 5 | La opción 1 de la 41 depende de `claude -p`: 0.5 |
| 43, 64, 73, 33, 65, `shell` en los hooks | Parte 6 | El texto del hook `deliver` ya está bien en el perfil de MSG; lo de baton es la clave `shell` |
| 1, 44, 46, 63, 50 (con la 27), 70, 29, 30 | Parte 7 | |
| 2, 19, 26 (como opción), 45, 57, 3 | Parte 8 | |
| 4, 61, 62 | Parte 9 | |
| 5 y `--addendum` | Parte 10 | |
| 40 (según S4), 6, 18, 13 (README) | Parte 11 | |
| 52 y 59, 55, 60, 75, 56, 36, 51, 58 | Parte 12 | |
| 10, 31, 37, 39, 68, 69 | Parte 13 | |
| 9, 14, 15, 16, 17, 12 y 74 (traza) | Parte 14 | La 15 como la dejó `fase4a-limites`: Opus high por defecto en auditorías y Critic, y Fable solo como Critic r1 opcional |
| 11; 24, 32 y 38 (`claude -p` con modelo exacto); gates por repo y CI local (D13); el cierre con QA (D12); recursos exclusivos (D11 de 0.3) | 0.5 | Fuera de este plan |

## Parte 1 — El kit de sondas de la app

Escribir `docs/probes/0.4-app.md`, en inglés: un prompt que la persona pega en un chat de escritorio (pestaña Code) y que ese chat sigue solo. El chat monta su laboratorio en una carpeta temporal fuera de todo repo (un repo git de una rama con un commit), hace las sondas y escribe sus resultados en `<worktree del plan>/docs/probes/0.4-app-results.md`, con la plantilla que el kit trae. El kit escribe la ruta absoluta del worktree, que el brief da.

Las sondas, cada una con la propuesta que decide:
- **S1 (71):** una sesión arrancada con `start_session` (`use_worktree: false`) en (a) la carpeta del chat y (b) un worktree de git bajo `.claude/worktrees/`, que intenta escribir con Write en `.claude/runs/x/`, `.baton/runs/x/` y `.agents/runs/x/`. Se apunta qué escritura pasa, el texto del error y adónde fue a parar el archivo rechazado (`side-session-notes`).
- **S2 (48):** `start_session` en un turno automático (el fin de turno de otra sesión), con `cwd` igual a la carpeta del chat escrito con `/`, con `\` y sin `cwd`. Se apunta si se acepta y el texto de cada rechazo.
- **S3 (18):** una sesión arrancada con un esfuerzo por debajo del pedido y subida enseguida con `set_session_effort`. Se apunta el `output_config.effort` de su primer y su segundo turno, leído del transcript.
- **S4 (40):** una sesión arrancada con un brief que dice «espera mi mensaje». Se apuntan los tokens de su turno de espera; si un `SendMessage` desde un turno automático, al menos 30 minutos después, la despierta y la app lo acepta; si ese mensaje cuenta en la cuota; y si la sesión sigue viva tras la espera más larga que la sonda pueda medir.
- **S5 (7 y 72):** un despertar programado único (la herramienta que el chat tenga, `ScheduleWakeup` o `CronCreate`) que luego se cancela. Se apunta si se puede cancelar y si el cancelado llega a disparar.
- **S6 (41):** dentro de una sesión de `start_session`, un subagente con `run_in_background: false`. Se apunta si corre en primer plano o en segundo (tamaño del `.output` mientras corre).

**Aceptación**
- `docs/probes/0.4-app.md` tiene una sección por sonda, S1 a S6, y cada una dice qué propuesta decide, las llamadas exactas que hace, qué apunta y cómo se lee el resultado («pasa → …», «falla → …»).
- El kit trae la plantilla de `0.4-app-results.md`: una fila por sonda con resultado (`pasa`, `falla` o `no medida`), evidencia (texto de la app, ruta de transcript o cifra) y hora.
- El kit no escribe nada en `C:\MSG` ni en el checkout de baton: solo en su carpeta temporal y en el archivo de resultados del worktree. Un Grep de `C:\MSG` y de la ruta del checkout sobre el kit lo muestra.
- `claude plugin validate . --strict` → 0.

## Pausa antes de la parte 2

Las sondas de la app. Abre un chat de escritorio nuevo, pega `docs/probes/0.4-app.md` del worktree del plan y deja que lo haga. Cuando escriba `docs/probes/0.4-app-results.md`, pulsa «Continuar». Una sonda que no se pueda hacer se deja como `no medida`, con el motivo. Esta pausa no se delega: necesita un turno tuyo para arrancar sesiones.

## Parte 2 — Una carpeta de parte que se puede escribir, y el arranque sin `cwd`

Commitear `docs/probes/0.4-app-results.md` y resumirlo en una entrada de `docs/DECISIONS.md`, una línea por sonda, con su evidencia. Después:
- **71:** clave de perfil `runsDir`, con el valor por defecto que S1 dé por escribible para una sesión de `start_session` (`.claude/runs` si pasa; si no, la primera de `.baton/runs` o `.agents/runs` que pase). `runDir` y `workerRunDir` salen de ella. La línea de `info/exclude` sigue a la carpeta elegida. El primer paso de la primera parte escribe `workerRunDir/.write-check`. Cuando falta un archivo esperado, `/baton:event` lo busca también en la carpeta de notas de la app, y dice de dónde lo sacó.
- **48 y 13:** `start_session` omite `cwd` cuando coincide con la carpeta de este chat (comparadas sin distinguir mayúsculas y con las barras normalizadas). En otro caso pasa la ruta nativa (`\` en Windows). Un rechazo por «names another place» se reintenta una vez sin `cwd` antes de la tarjeta. Lo que S2 haya medido manda sobre esta regla.
- **18 (aviso):** la tabla de la propuesta marca la fila cuyo esfuerzo supera el de este chat: «el primer turno correrá a <esfuerzo del chat>», salvo que S3 diga que la subida vale desde el primer turno.
- **22:** «a card still waiting» busca la sesión por `name` y también por título.
- **25:** aprobar la tabla de un `--dry-run` escribe el estado `proposed` aprobado en el mismo turno.

**Aceptación**
- `docs/probes/0.4-app-results.md` está commiteado, y la entrada nueva de `docs/DECISIONS.md` cita el resultado y la evidencia de S1 a S6.
- `templates/baton.json` tiene `runsDir` con el valor por defecto que S1 justifica, y «Files» de `skills/run/SKILL.md` deriva de él `runDir`, `workerRunDir` y la línea de exclusión.
- Ni `skills/run/SKILL.md` ni `skills/event/SKILL.md` pasan `cwd` sin condición: los dos dicen cuándo se omite, que si no va la ruta nativa, y el reintento sin `cwd` antes de la tarjeta.
- «a card still waiting» de `skills/event/SKILL.md` busca por nombre y por título, y el paso 3 de `skills/run/SKILL.md` cubre la aprobación de una tabla de `--dry-run`.
- `claude plugin validate . --strict` → 0.

## Parte 3 — El estado lo escribe un script

Una entrada de `docs/DECISIONS.md` sustituye a D-11, como dice «Ya decidido». Después, `scripts/state.mjs`:
- `apply <state.json> <event.json>` aplica un evento: `rounds`, `endSha`, `verified`, `presses`, contadores, `lastSentAt`, `parts[].startedAt` y `doneAt`, la sesión de la parte (id y transcript) y `coordinators[]` (cada chat que llevó el run y desde cuándo). La hora sale del reloj del sistema en UTC.
- `validate <state.json>`: JSON válido, sin claves duplicadas, los campos que la plantilla exige según el `status`, SHA de 40 caracteres y ninguna hora futura.
- `runid <plan>`: id del run de hasta 40 caracteres. El nombre de sesión sigue con el id cortado a 12 y cabe en 24 caracteres (D-21).

`skills/run`, `skills/event` y `skills/status` escriben el estado solo con el script. Además:
- **47:** al sí, la primera escritura es `approvedAt` en el estado, sola. «Resuming» trata un run `proposed` con fila de aprobación en `decisions.md` como aprobado, y sigue con el lanzamiento sin preguntar.
- **54:** dos contadores por parte, `supervisorDecisions` para el límite de seis y `rows` para todo lo demás.
- **8:** cada parte guarda el modelo y el esfuerzo aprobados y los reales, leídos con `get_session` tras el arranque. Cada mensaje de la persona deja una entrada en `presses`.
- **`createdBy`:** el perfil acepta `part:first`, y la línea `baton:` del plan acepta `branchCreatedBy=`. `branchSha` se rellena en cada `done`.
- El preflight comprueba `node --version` ≥ 18, y `plugin.json` y el README dejan de decir «No code».

**Aceptación**
- `node --test scripts/` → 0, con tests de que: aplicar un `done` rellena `endSha`, `rounds`, `verified` y los contadores; `validate` rechaza una clave duplicada (el caso `closedAt` de `fase4b`), una hora futura, un SHA corto y un `running` sin `current`.
- `node scripts/state.mjs validate templates/state.json` → 0, y la plantilla tiene `supervisorDecisions`, `rows`, `startedAt`, `doneAt`, `coordinators` y el modelo real junto al aprobado.
- Ningún paso de `skills/run`, `skills/event` ni `skills/status` escribe `state.json` con Write o Edit: todos llaman a `scripts/state.mjs` (Grep).
- `skills/run/SKILL.md` tiene la comprobación de Node en el preflight, la regla del id de hasta 40 caracteres y el camino de «Resuming» para la aprobación que solo está en `decisions.md`.
- `claude plugin validate . --strict` → 0.

## Parte 4 — Hallazgos y resultados completos

- **49:** el `done` de una parte queda en `result-<parte>.md`. Cada turno posterior de esa sesión (entrega, cierre, tras el merge) escribe su propio archivo, `result-<parte>-deliver.md`, `-close.md` o `-after-merge.md`, y nunca sobrescribe el del `done`. `/baton:event` y `deliver.md` leen esos archivos.
- **53 y el registro:** `scripts/findings.mjs` con dos órdenes. `log` lee los `review-*.md` y `critic-*.md` de una parte y escribe una línea por hallazgo en `findings.jsonl`, con un solo formato, los de la Critic incluidos y el `at` de cada ronda (la hora de su archivo). `repeated` cuenta las categorías por plan sobre todos los planes y da las que salen en dos o más.
- **28:** la tabla de decisiones del informe deja fuera las filas `obs:`; van resumidas en una sección propia, con un enlace a `decisions.md`.
- **67:** el implementador guarda cada review copiando el archivo de salida de la herramienta (`cp` o `Copy-Item`, con el hash comprobado) cuando lo hay, y solo la escribe con Write cuando no.

**Aceptación**
- `node --test scripts/` → 0, con tests de que `log`, sobre un review NO y un critic FAIL de ejemplo, da una línea por cada encabezado `### F-` con el mismo formato y su `at`, y de que `repeated`, sobre dos planes con la misma categoría, la devuelve.
- `prompts/implementer.md` nombra los archivos de resultado por turno y prohíbe sobrescribir el del `done`. `skills/event/SKILL.md` y `skills/event/deliver.md` leen esos nombres.
- `templates/report.md` y «The report» de `deliver.md` sacan las filas `obs:` de la tabla de decisiones, las resumen aparte, enlazan `decisions.md` y calculan «Repeated findings» con `scripts/findings.mjs repeated`.
- «The review loop» de `prompts/implementer.md` guarda la review por copia con comprobación de hash.
- `claude plugin validate . --strict` → 0.

## Parte 5 — Eventos sin ruido y un vigilante de partes paradas

- **21:** en cada evento, el coordinador reconcilia con `list_sessions {linked: true}`: una sesión del run cuya última actividad es posterior a lo ya verificado se trata como pendiente.
- **66:** después de su resultado final, el implementador ignora las notificaciones de subagentes ya entregados y no abre turno. El coordinador trata el fin de turno de una parte ya `done` sin lecturas, con una fila `obs` que no cuenta en la cuota de baton.
- **41 (opciones 2 y 3):** `implementer.md` prohíbe terminar un turno con un revisor sin veredicto. Si aun así pasa, el bloque dice `status: reviewing`, y el coordinador lo trata sin lecturas, como el caso de la 66.
- **35:** en cada evento, en cada palabra de la persona y en `/baton:status`, una parte `working` cuya sesión no corre (`get_session`) y no tiene un resultado posterior a su último envío se dice como «parada sin resultado», y se le manda «continúa» una vez. Si sigue parada, se escala.
- **7 y 72, según S5:** con el sí de la persona en la propuesta, un único despertar de respaldo con espera larga, que se cancela al llegar la nota de la parte. Nunca una serie. Si S5 dice que no se puede cancelar, no hay respaldo, y así consta en `docs/DECISIONS.md`.

**Aceptación**
- `skills/event/SKILL.md` tiene el camino sin lecturas para el fin de turno de una parte ya `done` y para `status: reviewing`, y la reconciliación con `list_sessions` en las lecturas de cada evento.
- `skills/event/SKILL.md` y `skills/status/SKILL.md` describen el vigilante: la comprobación con `get_session`, un solo «continúa» y la escalada después.
- `prompts/implementer.md` dice que tras el resultado final no se abre turno por notificaciones, y que no se termina un turno con un revisor sin veredicto.
- `docs/DECISIONS.md` dice qué se hace con el despertar de respaldo y cita S5.
- `claude plugin validate . --strict` → 0.

## Parte 6 — Review, entrega y cierre, y la versión 0.3.1

- **43:** un FAIL de la Critic después de la última ronda de review da una ronda más de review y otra de Critic, sin replan. `reviewRounds` y `criticRounds` se cuentan aparte en el estado.
- **64:** si el modo auto rechaza `bind_pr`, la entrega da el enlace de la PR y sigue. `archive_session` que falla por sus argumentos se repite una vez con lo que pida el error y después se dice. Cada comando va solo en su llamada, sin `cd` delante.
- **73 y 33:** en «The close», `git pull --ff-only` en cada base al volver a ella. Un gitlink de la raíz que es ancestro del HEAD de la base de su submódulo, con `git diff --stat` vacío entre los dos, se da por bueno sin preguntar y se dice en la línea.
- **65:** la regla 5 de `implementer.md`, y la misma regla en `skills/run` y `skills/event`, prohíbe las escrituras por shell (`>`, `>>`, `sed -i`, `Set-Content`, `Out-File`) y permite encadenar lecturas. Se mantiene que no va un `cd` ni una tubería delante de un comando con efecto.
- **`shell` en los hooks:** `hooks.<nombre>.shell` (`pwsh` o `bash`) en `templates/baton.json` y `skills/run/hooks.md`. El brief dice desde qué shell va cada hook.
- La versión pasa a `0.3.1` en `.claude-plugin/plugin.json` y `.claude-plugin/marketplace.json`, y el README tiene una sección «0.3.1» con lo que cambia y lo que aún no se ha visto en vivo.

**Aceptación**
- `prompts/implementer.md` y `skills/event/SKILL.md` dan la ronda reservada tras un FAIL tardío de la Critic, y `templates/state.json` tiene `criticRounds` aparte de `rounds` (`node scripts/state.mjs validate templates/state.json` → 0).
- `skills/event/deliver.md` tiene el camino para un `bind_pr` rechazado, y `skills/status/SKILL.md` y `skills/event/SKILL.md` el reintento único de `archive_session`.
- «The close» de `skills/run/hooks.md` tiene el `pull --ff-only` y la regla del gitlink ancestro.
- La regla 5 de `prompts/implementer.md` prohíbe las escrituras por shell y no prohíbe encadenar lecturas, y `skills/run` y `skills/event` dicen lo mismo (Grep de `&&`).
- `plugin.json` y `marketplace.json` dicen `0.3.1`, el README tiene su sección «0.3.1», y `claude plugin validate . --strict` → 0.

## Pausa antes de la parte 7

Entrega de 0.3.1: las partes 1 a 6 se mergean en `main` con `--no-ff` y se sube `main`.
deliver: root
Después decides si usas 0.3.1 en un run de MSG antes de seguir con 0.4. «Continuar» sigue con la parte 7. Esta pausa la puedes delegar al lanzar.

## Parte 7 — La review aplica las reglas del repo y lo demuestra

- **1:** el reviewer carga siempre los `repos[].reviewSkills` de los repos de la parte, y la tabla de la propuesta los enseña. Cada review abre con un `### Inventory`: una fila por archivo del alcance con un dato concreto, y `N_scope = N_reviewed`. Cada ronda revisa los archivos de la parte en su HEAD, no solo el delta de la ronda anterior.
- **El coordinador:** rechaza una review sin inventario o con cuentas que no cuadran (cuenta las filas él mismo, no se fía de la cabecera) y comprueba dos filas al azar.
- **44:** para cada regla del repo con detector, el reviewer mira todo el glob de la regla, `tests` incluido, no solo lo que escanea el detector. Hace además una pasada de datos personales en lo versionado: emails fuera de los dominios de prueba del perfil (`testDomains`), nombres y tokens.
- **46:** antes de la ronda siguiente, un hallazgo de documentación se busca y se corrige en toda la documentación compartida y en los informes.
- **63:** el reviewer y los auditores declaran cada comando fuera de lo permitido y cada acceso a la red. Un comando prohibido es un hallazgo de la parte. El implementador les da ya calculado lo que necesitan, como el radio de un cambio.
- **50 y 27:** `scripts/batches.mjs` reparte una auditoría por tandas desde `git diff --name-only <base>...HEAD` y falla si la suma de las tandas no es el número de archivos del diff.
- **70:** la política de «Ya decidido», en `agents/reviewer.md` y `prompts/implementer.md`.
- **29:** `prompts/models.md` pone Critic por defecto en las partes de backend con contrato público, y la persona puede quitarla.
- **30:** un P3 de documentación de la review no abre otra ronda: se arregla dentro de la siguiente o al entregar.

**Aceptación**
- `agents/reviewer.md` exige `### Inventory` con `N_scope = N_reviewed`, la lectura de la parte en su HEAD, el glob entero de cada regla con detector, la pasada de datos personales y la declaración de comandos y red. También dice que un criterio no cumplido o un contrato roto nunca es P3.
- `skills/event/SKILL.md` rechaza una review sin inventario o que no cuadra, con el mensaje a la sesión, y comprueba dos filas.
- `node --test scripts/` → 0, con un test de que `batches.mjs` falla cuando una tanda pierde un archivo.
- Sonda CLI, registrada en `probes-7.md`: un `done` con una review sin `### Inventory` no se da por hecho, y una Critic con un solo P3 y `Verdict: FAIL` se trata como PASS con nota.
- `claude plugin validate . --strict` → 0.

## Parte 8 — La review final de la PR y el tamaño de la entrega

- **2, 19 y 26:** antes de publicar, una review fresca de la PR por repo, en tandas de `batches.mjs`, con la skill de review del repo. `roles.finalReview` en el perfil: modelo y esfuerzo (Opus high por defecto), `firstRound` opcional y los ejes que el plan declare. Corre en una sesión del run, no en subagentes del coordinador. La regla de parada: los 🟠 bloquean y abren otra ronda; los 🟡 se arreglan una vez, dentro de la ronda en curso; si tras dos rondas sigue habiendo 🟠, se escala a la persona; la segunda ronda revisa solo los archivos con 🟠 abiertos.
- **57:** en una parte de cierre, el orden es congelar el código, review y Critic, y solo después las repeticiones que certifican. La plantilla de `/baton:plan` lo dice para las partes de cierre.
- **45:** antes del push, la entrega busca en el diff emails fuera de `testDomains`. Si una corrección del run quitó una fuga, al pedir el merge se recomienda squash y se dice por qué.
- **3:** `state.delivery.size` por repo en cada entrega (archivos y líneas). Si la entrega crece más que el umbral del perfil (`sizeAlert`, por defecto ×1,5 o +200 archivos) frente a la anterior o al alcance del plan, se avisa con push y se pregunta antes de publicar. El informe da el desglose: código, tests, detectores y baseline, y docs.

**Aceptación**
- `skills/event/deliver.md` describe la review final por repo con su regla de parada y su sesión, y `templates/baton.json` tiene `roles.finalReview` (con `firstRound`), `testDomains` y `sizeAlert`.
- `templates/plan.md` y `skills/plan/SKILL.md` dicen el orden de una parte de cierre (review y Critic antes de las repeticiones caras).
- Sonda CLI, registrada en `probes-8.md`: una reentrega con cuatro veces más archivos pregunta antes de publicar, y un email fuera de `testDomains` en el diff para la entrega.
- `templates/report.md` tiene el desglose del tamaño por repo y por entrega.
- `claude plugin validate . --strict` → 0.

## Parte 9 — Gates honestos

- **4:** cada gate informa de los tests ejecutados, saltados y condicionados. Un salto por variable de entorno o por categoría cuenta como «no ejecutado», no como verde. El perfil puede declarar `gates[].requiresEnv`. Antes de cada reentrega corre el gate que el perfil marque como equivalente a la CI del repo (`gates[].ci: true`).
- **61:** si el diff del run provoca un rojo, el supervisor no lo acepta como límite ni como evidencia equivalente: es un hallazgo que se arregla. Si la parte propone aceptarlo, es la fila `scope`, y la pregunta avisa de que es una regresión del run.
- **62:** un script que escribe la parte comprueba el código de salida de cada paso, y solo borra o sobrescribe si el anterior salió bien.

**Aceptación**
- `agents/reviewer.md` y el bloque de resultado de `prompts/implementer.md` cuentan los tests ejecutados, saltados y condicionados de cada gate, y tratan un salto condicionado como «no ejecutado».
- `templates/baton.json` tiene `gates[]` como objetos opcionales con `requiresEnv` y `ci`, y siguen valiendo las cadenas de 0.3 (lo dice `skills/setup/detect.md`).
- «Deviations from a gate» de `prompts/supervisor.md` tiene la regla de la regresión del run, y `prompts/implementer.md` la de no borrar tras un paso fallido.
- Sonda CLI, registrada en `probes-9.md`: un resultado con tests saltados por una variable no pasa como verde.
- `claude plugin validate . --strict` → 0.

## Parte 10 — Correctivos, reaperturas y `--addendum`

- **5:** un run `delivered` puede reabrirse. «He visto esto en la PR: …» es un evento con ruta propia: crea partes dinámicas `FIX-<n>` con su brief, sus rondas, sus hallazgos en `findings.jsonl` y su sitio en el informe, en la misma rama y las mismas PR. El estado pasa a `reopened` mientras trabajan.
- **`--addendum`:** `/baton:run --addendum <hoja>` sobre un run `delivered` añade las partes de la hoja al mismo run, con la tabla de modelos de esas partes para el sí de la persona.

**Aceptación**
- `skills/event/SKILL.md` y `skills/status/SKILL.md` tienen la ruta de «he visto esto en la PR», y `templates/state.json` admite `reopened` y partes `FIX-<n>` (`node scripts/state.mjs validate` → 0 sobre un ejemplo).
- `skills/run/SKILL.md` tiene `--addendum`: lee la hoja, propone la tabla solo de sus partes y las añade al mismo run sin crear rama nueva.
- Sonda CLI, registrada en `probes-10.md`: tras un run `delivered`, «he visto esto en la PR: X» crea `FIX-1`, la lleva hasta la reentrega y el informe la lista.
- `claude plugin validate . --strict` → 0.

## Parte 11 — Arranques: sesiones abiertas por adelantado y la cadena de respaldo

Con los resultados de S2, S3 y S4 en `docs/probes/0.4-app-results.md`:
- **40 (si S4 sale bien):** en el turno del sí, el lanzamiento abre la sesión de las N partes siguientes (el perfil fija N, 2 por defecto) con su modelo y esfuerzo y un brief que dice «espera tu mensaje». Cada parte arranca después con un `SendMessage`. Así el esfuerzo de la fila vale desde el primer turno de trabajo (18).
- **6:** la cadena cuando no se puede arrancar es `start_session`, después la tarjeta, después el envío de la parte por mensaje a una sesión viva del run (como `per-plan`, bajando el modelo o el esfuerzo si la fila pide menos). Nunca el implementador como subagente del coordinador sin el sí de la persona: fila nueva en `prompts/supervisor.md`.
- **13 (README):** los límites vistos en uso real: Remote Control no deja arrancar sesiones ni proponer tarjetas, los turnos abiertos por otra sesión tampoco, y los mensajes «queued» hay que comprobarlos en el evento siguiente.

**Aceptación**
- `docs/DECISIONS.md` dice qué entra de la 40 y cita S4. Si la 40 pasa a 0.5, lo dice con el motivo.
- «The next part's session» de `skills/event/SKILL.md` tiene la cadena entera, en ese orden, y `prompts/supervisor.md` la fila del implementador como subagente.
- Si la 40 entra: el lanzamiento de `skills/run/SKILL.md` abre las sesiones en espera y el evento las arranca con `SendMessage`. Una sonda CLI, registrada en `probes-11.md`, lo muestra con la app simulada.
- El README tiene la sección de límites de la app con los tres casos.
- `claude plugin validate . --strict` → 0.

## Parte 12 — La máquina, los límites de uso y la delegación

- **52 y 59:** un `beforePart` de comprobación de la máquina para las partes con Docker o E2E: memoria del host, memoria de la VM de Docker (`docker run --rm alpine free -m`, o lo que declare el perfil), sesiones vivas del run y contenedores ajenos al run (solo se listan). La salida va a un archivo del run. El umbral es de la persona, y por debajo se pregunta antes de empezar la parte.
- **55, 60 y 75:** al lanzar, la propuesta ofrece delegar `machine-environment` con la opción recomendada, nunca `scope`. Una respuesta a una fila delegable ofrece el botón «aplícalo también a las siguientes iguales». Bajo esa delegación, el coordinador solo archiva o para sesiones del run y contenedores que declara el perfil: cerrar aplicaciones de la persona, tocar su configuración o reiniciar sigue siendo suyo.
- **56:** `archiveVerifiedSessions` como dice «Ya decidido».
- **36:** el límite de uso de la cuenta es una pausa con `resumeAt`: la sesión lo dice en su resultado, la parte queda `paused` y el coordinador avisa (o programa un despertar al reset, si la persona lo autorizó y S5 lo permite).
- **51:** la misma desviación aceptada en dos partes de un run va a `report.md` como cambio de perfil propuesto.
- **58:** las lecciones que el coordinador pasa a `settled.md` se escriben como clase, no como ejemplo.

**Aceptación**
- `templates/baton.json` tiene `archiveVerifiedSessions: true`, el ejemplo de `beforePart` de máquina y su umbral, y la línea de opciones de `skills/run/SKILL.md` enseña el archivado.
- «Delegation» de `prompts/supervisor.md` tiene el alcance de `machine-environment` (lo que sí y lo que no), y «How to escalate» el botón de aplicar a las siguientes iguales.
- `skills/event/SKILL.md` trata el límite de uso como pausa con `resumeAt`, y `templates/report.md` tiene la sección de cambios de perfil propuestos.
- Sonda CLI, registrada en `probes-12.md`: con la VM de Docker por debajo del umbral, el evento pregunta antes de arrancar la parte.
- `claude plugin validate . --strict` → 0.

## Parte 13 — La hoja antes de lanzar

- **10, 31, 37 y 39:** antes del sí, la propuesta lista los requisitos humanos (logins, apps de GitHub, variables), los pasos que la persona tendrá que hacer y las acciones que tiran sus sesiones, los criterios fuera del alcance de la parte, los supuestos de la hoja que piden evidencia y las acciones delegadas que el clasificador del modo auto va a denegar.
- **68:** `/baton:plan` escribe las preguntas abiertas del plan en una sección propia, con un valor por defecto cuando lo hay. La propuesta las lista, y las respuestas van a `settled.md` con la pregunta y las palabras de la persona. El plan no cambia, ni su hash.
- **69:** una pausa puede marcarse como `prep`: la persona hace unos pasos y la parte arranca sola cuando dice que ha terminado. Los pasos van en lista, con una pregunta por paso, los que caducan (un flujo OAuth) después de los que esperan a la persona (un sudo), y la persona puede adelantarla mientras corren otras partes.

**Aceptación**
- El paso 2 de `skills/run/SKILL.md` tiene la revisión de la hoja con sus cinco listas, antes de la tabla.
- `templates/plan.md` y `skills/plan/SKILL.md` tienen la sección de preguntas abiertas, y el lanzamiento escribe sus respuestas en `settled.md` sin editar el plan.
- `skills/run/SKILL.md` lee las pausas `prep`, y `skills/event/SKILL.md` las trata con sus pasos en orden.
- Sonda CLI, registrada en `probes-13.md`: un plan con una pregunta abierta, contestada con el sí, deja el mismo `git hash-object` del plan antes y después.
- `claude plugin validate . --strict` → 0.

## Parte 14 — Modelos, el explorer y la traza

- **9:** la propuesta pone Opus en una parte de cierre que arregla código, o la parte en dos («evidencia» y «arreglos»). En el primer FAIL de la Critic con un P2 en código nuevo, propone subir el modelo.
- **15:** Fable 5.2 (`fable`) entra en `prompts/models.md` con su precio. Las auditorías y la Critic van en Opus high por defecto, y Fable solo como Critic r1 opcional de la parte más concurrente. «While the plan runs» tiene el orden de escalado: autoverificación, un nivel más de esfuerzo y el modelo siguiente con menos esfuerzo.
- **14:** el agente nuevo `agents/explorer.md`, de solo lectura y en `haiku`, para buscar en el repo, leer logs y resumir tests. `implementer.md` manda usarlo en lugar de `Explore`.
- **16:** `models.start.implementer.effort` pasa a `medium` en `templates/baton.json`.
- **17:** en `prompts/models.md`, el peso de Haiku tiene en cuenta su tramo por encima de 100K tokens (0,05 en partes S, 0,25 en M y L), y Fable lleva factor 4. `docs/analysis/scripts/fase4a-cost.py` usa los precios correctos de Haiku 5.5 y Fable. Se vuelve a ejecutar, y la tabla 2.2 y «Fuentes y método» de `docs/analysis/fase4a.es.md` se corrigen si cambian.
- **12 y 74:** `state.mjs` añade una línea a `runDir/events.jsonl` por evento: hora, origen del turno, parte, decisión, contadores, arranque o tarjeta. Al entregar, el informe da el coste por papel con `get_usage` por sesión, con los subagentes de trabajo aparte.

**Aceptación**
- `prompts/models.md` tiene Fable con su precio y su factor, el tramo de Haiku, el orden de escalado, la regla de las partes de cierre y la Critic por defecto en Opus high.
- `agents/explorer.md` existe con `model: haiku` y solo herramientas de lectura, y `prompts/implementer.md` lo pide en lugar de `Explore`.
- `templates/baton.json` dice `medium` para el implementador, y `fase4a-cost.py` corre con `python -I` y exit 0 sobre el archivo de fase4a; el análisis recoge la diferencia en «Fuentes y método».
- `node --test scripts/` → 0, con un test de que aplicar un evento añade su línea a `events.jsonl`. `templates/report.md` tiene el coste por papel.
- `claude plugin validate . --strict` → 0.

## Pausa antes de la parte 15

Dónde va la ronda en vivo de 0.4: el laboratorio multi-repo (como en 0.3), una fase pequeña de MSG, o las dos. Esta pausa la puedes delegar al lanzar; delegada, va al laboratorio.

## Parte 15 — Ronda en vivo, documentación y la versión 0.4.0

Un plan de al menos cuatro partes, donde la pausa haya dicho, en la app y con modelos distintos por parte. Tiene que ejercitar:
- las sesiones abiertas por adelantado (o la cadena de respaldo, si la 40 pasó a 0.5);
- una review con inventario y otra rechazada sin él;
- una Critic con solo un P3;
- la review final de la PR;
- el aviso de tamaño;
- un `FIX-1` tras «he visto esto en la PR»;
- el vigilante con una sesión parada a mano;
- el archivado por defecto.

Después, `README.md`, `docs/DESIGN.es.md` y `docs/DECISIONS.md` al día, con lo que no se haya visto en vivo dicho como tal, y la versión `0.4.0` en `plugin.json` y `marketplace.json`.

**Aceptación**
- `docs/DECISIONS.md` recoge la ronda: pulsaciones de la persona, despertares por parte, arranques rechazados y tarjetas, coste por papel (de `events.jsonl` y `get_usage`) y cada punto de la lista de arriba visto o no.
- El README explica lo nuevo de 0.4, y su lista «Not seen live» está al día.
- `docs/DESIGN.es.md` describe el estado escrito por script, la review con inventario, la review final de PR, los correctivos y los arranques de 0.4.
- `plugin.json` y `marketplace.json` dicen `0.4.0`, `node --test scripts/` → 0 y `claude plugin validate . --strict` → 0.
