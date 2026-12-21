# Backlog de baton 0.7 (y 0.6.1)

Fecha: 2026-12-21. Base: baton 0.6.0 (`main` 5d749f1). Al día con Opus 5.6 y Sonnet 5.6, publicados ese mismo día.

Toda línea `archivo:n` de baton es la de 0.6.0. La copia instalada que usaron los runs de MSG (`~/.claude/plugins/cache/baton/baton/0.6.0`) es idéntica a este repo en `scripts/state.mjs`, `skills/event/SKILL.md`, `skills/event/deliver.md`, `skills/run/SKILL.md`, `skills/status/SKILL.md`, `prompts/implementer.md` y `prompts/models.md` (comprobado con `cmp`). Así, el `PLUGIN/…:n` de un retro es el `…:n` de aquí.

## Fuentes y método

- **r0-kit-ia** (MSG, 0.6.0, 7 partes, 722 USD, 17 presses hasta la entrega y 18 con el cierre): `C:/MSG/.claude/runs/_baton-trazas/retro-r0-kit-ia.md` (12 hallazgos) y la carpeta del run, `C:/MSG/.baton/runs/r0-kit-ia/` (`decisions.md`, `events.jsonl`, `settled.md`, `report.md`).
- **r1-kit-ia** (MSG, 0.6.0, 8 partes y 2 FIX, 669,66 USD medidos hasta P8): `retro-r1-kit-ia.md` (A1–A4, M1–M7, B1–B8, propuestas 1–10) y `C:/MSG/.baton/runs/r1-kit-ia/` (`decisions.md`, `events.jsonl`, `settled.md`, `brief.md`, `result-*.md` y los `.json` de las rondas por `claude -p`).
- **Transcripts** (`~/.claude/projects/C--MSG/`): los coordinadores de r0 (`3ed3bb8e-…jsonl`) y r1 (`043b505a-…jsonl`), los de `fase4a` (`7df70928`), `fase4a-p7b` (`b645a730`), `fase6` (`d42a7f00`) y post-elicitation (`bfffd55e`), un chat de planificación de la persona (`15622f7a`), las sesiones de r1 que lanzaron rondas por `claude -p` (sus comandos y `--allowedTools`) y las rondas mismas. En `~/.claude/projects/C--Users-javi--source-repos-baton/`, los coordinadores de los runs de 0.3 (`96b13440-…jsonl`) y de 0.4, 0.5 y 0.6 (los tres, `9ee798d1-…jsonl`), para las llamadas de sesión (§3, puntos 2 y 13). Y los de todos los subagentes de esta máquina desde noviembre, para el modelo que da cada alias (puntos 4 y 10 c).
- **correctivo-gen** (MSG, 0.6.0, en marcha): `C:/MSG/.baton/runs/correctivo-gen/` (`decisions.md`, `events.jsonl`) y el transcript de su coordinador (`8effd3b3-…`), solo hasta las 22:00Z del 12-21 y solo para lo que mide de la app, de los modelos y de la carga de las skills (puntos 0, 2, 4 y 16). Su retro será fuente de la lista siguiente.
- **Los ARRANQUE de MSG**, las instrucciones de la persona para cada coordinador: `C:/MSG/.agents/runs/planner-r0-kit-ia/ARRANQUE-r0-kit-ia.md` y `C:/MSG/.agents/runs/planner-r1-kit-ia/ARRANQUE-r1-kit-ia.md`.
- **La investigación de modelo y esfuerzo:** `.baton/research/model-effort-2026-12-21.md`, §4.4 (los puntos de partida), §5 (las dos etapas), §7 (Bug Hunt Bench) y §8 (Opus 5.6 y Sonnet 5.6). Está fuera de git, así que las cifras que usa este backlog están copiadas en el punto 4, con su fuente pública.
- **El run que construyó 0.6** (`plan-0-6-es`, coordinado con 0.5.0 instalado):
  - `docs/probes/0.6-app-results.md`;
  - «Not seen live» (`README.md:273-285`);
  - `.baton/runs/plan-0-6-es/report.md` y `decisions.md`;
  - las dos notas de su review final (`final-root-r1-b1.md:89-90`, `result-6-final.md:31-33`);
  - lo que D-102 deja abierto (`docs/DECISIONS.md:1256`).
- **Retros anteriores** (`retro-elicitation.md`, `retro-post-elicitation.md`): solo para contar repeticiones.

Método:
- Lo que un retro dice de baton se comprobó contra el código de 0.6.0. Lo que dice de MSG, contra los archivos del run y los transcripts. Una cifra que no sale de un archivo citado va marcada como estimación.
- Estados:
  - **Abierto:** baton no lo cubre.
  - **Lapso:** la regla existe y el coordinador no la siguió. Lo que arregla un lapso es una comprobación del script, cuando cabe. En r1, casi todos coinciden en algo: la regla no estaba en su contexto (punto 0).
  - **Funcionó.**
  - **No es de baton.**
  - **Corregido:** el retro se equivoca sobre baton. Se da la línea buena.
- La lista (§5) va por coste para la persona (horas paradas, presses, partes FIX, cuota) y después por tamaño. Cada punto dice si va en un **0.6.1** de arreglos o en **0.7**, con la regla escrita al final de §5, antes del recuento.

## 1. Cruce del retro de r0-kit-ia

| n.º | Estado | Lo que hay en 0.6.0 | Punto |
|---|---|---|---|
| 1 · Remote Control no deja arrancar P5; `live-session-clear` lo resuelve; la sesión sigue titulada «· P4» | Funcionó, salvo el título | El coordinador siguió la cadena: tarjeta rechazada, sesión de P4 vaciada y bajada a medium (`decisions.md:88-89`; `event/SKILL.md:291-299`). Ninguna skill llama a `set_session_title`, que existe y funciona (punto 1 d) | 1 |
| 2 · `clear_session`, `set_session_effort` y `archive_session` necesitan la etiqueta `session` | Abierto (confirmado en el transcript) | Las filas de r0 solo lo muestran en `archive_session` (`decisions.md:19`, `:72`). El transcript del coordinador muestra también `clear_session`: a las 22:06:46Z del 12-16, con el título pelado, denegado («a hook changed this call's input»); 16 s después, con la etiqueta entera, pasó. Ninguna fila lo recoge. 0.6.0 manda la primera llamada sin `session` (`event/SKILL.md:194-196`, D-100) y ninguna skill nombra el campo `label` de `get_session` | 13 |
| 3 · El primer turno corre por debajo de su fila (P7) | Abierto | Una sesión nueva arranca al esfuerzo del chat y sube después (`event/SKILL.md:259`, `:286`). La propuesta lo avisa (`run/SKILL.md:202`). Nada evita el primer turno bajo. En r0, P3 y P7 quedaron por debajo porque el chat, lanzado en xhigh, bajó a high entre las 21:09Z y las 22:15Z del 12-15 (transcript; `decisions.md:71`); qué lo bajó no consta (punto 2). Lanzar desde un chat más alto, 2 (a), no lo habría evitado | 2 (c, d) |
| 4 · Defecto fuera de alcance tras el replan | Funcionó | Respondido desde el plan | — |
| 5 · El Critic halla 2 P2 tras una review OK (P4) | Evidencia | Reviews xhigh y Critic Opus high (`decisions.md:3`). Apoya el segundo lector del punto 4 (b) | 4 (b) |
| 6 · Un `done` sin línea `gates:` | Funcionó | El check 6b lo devolvió. La línea ya es del bloque (`implementer.md:181`) | — |
| 7 · Arnés congelado con defectos | No es de baton | — | MSG |
| 8 · `+@AGENTS.md` tomado por correo | Abierto | `EMAIL_RE` (`delivery.mjs:73`) y `addressesIn` (`:233-246`) quitan el `+` inicial pero no descartan una parte local vacía. `addressesIn("+@AGENTS.md", [])` da `['@AGENTS.md']` (ejecutado aquí) | 14 |
| 9 · P6 escribe `~/.codex/config.toml` | No es de baton | La regla 2 ya prohíbe escribir fuera de la carpeta (`implementer.md:10`). El check antes y después es de la hoja | MSG |
| 10 · Storage Sense borra `%TEMP%` | No es de baton | baton solo usa la carpeta temporal para el `resultsDir` de un gate (`run/SKILL.md:283`, D-88), que MSG no usa (`gates: []`): la carpeta borrada era la del arnés de MSG. Un `resultsDir` en `<temp>` correría el mismo riesgo | MSG |
| 11 · Restos de intentos fuera del repo | No es de baton | — | MSG |
| 12 · La misma desviación en las 7 partes (`fase4-parity-deferred`) | Funcionó | Check 6 «repeated» y la propuesta de perfil del report. También en post-elicitation (F7): 2 runs | MSG |

**Hay uno que el retro no recoge.** La sesión de P2 terminó 27 turnos sin bloque entre las 16:24 y las 17:43Z, y el coordinador los trató como despertares silenciosos (`decisions.md:23-49`). Casi todos esperaban un `Monitor` propio: 25 filas lo nombran, y `:30` y `:49` esperan su lote y su gate `run-all`. `wakesSinceUser` llegó a 29 (`events.jsonl`) → punto 8.

## 2. Cruce del retro de r1-kit-ia

| Id | Estado | Lo que hay en 0.6.0 | Punto |
|---|---|---|---|
| A1 · 8 h 09 parado en la subida de P3 | Abierto; **corregido en parte** | La causa, que el retro deja en «quizá», consta: la app esperaba a que la persona aprobara la subida (punto 2). El retro dice «Baton nunca sube por encima del chat (`event/SKILL.md:266`)». La lectura tiene base en el texto: `:266` dice «Only the launch raises an effort above this chat's», y `models.md:70` acaba con «at a later start, a session is set to its row never above this chat»; leídas solas, contradicen `:259` y `:286` (punto 2 a). Pero una sesión nueva sí sube justo después de arrancar (`:259`, `:286`). `:266` es la sesión abierta por adelantado; el techo vale para las subidas desde un evento en una sesión reutilizada (`:253`, `:266`, `:296`), y el lanzamiento sí sube las abiertas por adelantado y la primera `per-plan`. `run/SKILL.md:200` es el techo de *modelo*; la nota de esfuerzo y sus dos salidas están en `:202`. El «cuesta un 6,6 %» es lo que pesó el coordinador entero (44,24 de 669,66 USD), no lo que costaría subirlo: un 61 % ya corrió en xhigh, y subir el resto sería un 0,8–1,8 % (punto 2) | 2 |
| A2 · FIX-2 rechazado sin tarjeta ni `live-session-clear`; 8 h 08 | Lapso, sin la regla delante | El coordinador no tenía `event/SKILL.md` en su contexto, ni entera ni en parte (punto 0). La negativa (00:08:54Z, transcript) decía «Don't try again on this turn»; r0 recibió la misma y siguió la cadena. La tarjeta es otra llamada a `start_session`, con `initiation: "own_initiative"` (`event/SKILL.md:294`), pero `:291` manda pasar a ella: solo la negativa de la propia tarjeta prueba que se rechaza (prueba P11-2). El paso 3 es un mensaje a una sesión viva. `live-session-clear` estaba delegada (`settled.md:17`) y la sesión de FIX-1 seguía viva. La escritura de las 00:09:00Z puso `waiting` (`kind: start`, sin `taskId`) sin `status: waiting`, y el script la aceptó con el run `reopened` (transcript; `events.jsonl:79`). **Corregido:** el retro dice «`reopened` sin `waiting`» (`retro-r1-kit-ia.md:200`, `:286`); `waiting` sí se escribió, lo que faltó fue `status: waiting` | 0, 1 |
| A3 · CI de Linux roja, vista solo en GitHub | Abierto | El paso 4b y `delivery.mjs checks` solo corren con `localCi.workflows` (`deliver.md:142`, `:146`) | 3 |
| A4 · Lo generado en español | Abierto; **corregido en parte** | El retro dice que la tabla solo toma los `reviewSkills`. `run/SKILL.md:169` añade los `roles.reviewer.skills` del perfil y todo skill que nombre el texto de la parte. El coordinador de r1 dejó fuera `roles.reviewer.skills` (`decisions.md:6`), contra esa línea, que pone en la fila los `roles.reviewer.skills` del perfil. Ninguno de los dos caminos habría traído `msg-generated-code-review` | 6 |
| M1 · Ronda extra de Critic por `spending` | Abierto | `supervisor.md:28` frente a `state.mjs:1392-1393`. Lo de r0 P2 fue otra cosa, un límite mal leído (punto 9) | 9 |
| M2 · Critic condicional | Abierto | `state.mjs:1382-1383` | 12 |
| M3 · Archivo hecho y no anotado; cierre sin archivar | Lapso | `event/SKILL.md:190`, `:198`; `status/SKILL.md:67`. El script no comprueba nada | 0, 5 |
| M4 · Informe escrito en segundo plano y no rehecho | Lapso | `event/SKILL.md:15`; `deliver.md:29` | 7 |
| M5 · Seis arranques parados, subidos y reenviados | Abierto en P1 y P3; Lapso en P4, P5, P7 y P8 | P1 y P3 subían por encima del chat, entonces en high. P4, P5, P7 y P8, no: el chat estaba en xhigh desde las 11:41Z del 12-19, porque la persona lo subió desde otro chat (punto 2), pero el coordinador no volvió a leer su techo (`event/SKILL.md:76`), dejó de mandar `coordinator` en sus eventos `session` (`:286`) y las arrancó en high. La línea `:76` no estuvo nunca en su contexto (punto 0) | 2 (a, b); 0, 2 (c) |
| M6 · `claude -p` no puede correr gates de PowerShell | Abierto | `implementer.md:82` da un `"Bash(<gate>)"` por gate, y en r1 eso no bastó: el comando también tiene que encontrarse en la shell de la ronda, y `pwsh` vive en `…/Microsoft/WindowsApps`, fuera de su PATH. `pwsh` corrió con esa carpeta en el PATH del lanzamiento (`PATH="$PATH:$LOCALAPPDATA/Microsoft/WindowsApps" timeout 60m claude -p …`: critic-P3-r1, critic-P4-r1 y r2), o con una regla con la ruta entera de `pwsh.exe` (critic-P7-r1 y review-P7-r2 a r4). En critic-P3-r1 (lanzada por la sesión `2846c9fd` a las 11:44:06Z del 12-19; transcript `824a10b7`) pasaron 21 llamadas a `pwsh`: 6 por reglas exactas, y 15, cada una con otro archivo, por `Bash(pwsh -NoProfile -File ./scripts/fix-file-endings.ps1 -CheckOnly *)`. Sus 2 denegaciones fueron lecturas git. review-P7-r1 (lanzada a las 12:16:03Z del 12-20 por la sesión `1f6718be`, transcript `04692df8`) tenía `"Bash(pwsh -NoProfile -File ./scripts/*)"` sin la carpeta en el PATH: el comando casó y salió con «pwsh: command not found» (exit 127), la ruta entera se denegó por no tener regla, y seis `cd … && pwsh -NoProfile -Command …` se denegaron porque `-Command` no casa con `-File`. Aun así dio OK. Sin regla de `pwsh` se denegó en critic-FIX-1-r1, critic-FIX-2-r1, review-FIX-1-r1 y review-FIX-1-r2. critic-P8-r1 no lo intentó: recibió el gate (1) «calculado». También siguen abiertos la carpeta de lanzamiento, los gates con prefijo de variables y las lecturas `cd … && git …` (punto 10) | 10 |
| M7 · Cuota de Cursor sin comprobar | No es de baton | `requirements` con `check` ya existe (`run/SKILL.md:175`) | MSG |
| B1 · `reopen` con `rows` sin `part` | Lapso | La skill ya manda `part: "FIX-<n>"` y `rows: 1` (`event/SKILL.md:399`). La línea del retro (`state.mjs:1441-1446`) es correcta | — |
| B2 · Faltan dos presses | Abierto | Va con el informe | 7 |
| B3 · `logged: 0` muerto | Abierto | `state.mjs:1219`, `:1778`. Nadie lo mantiene en 0.6.0: 0 en todas las partes de r1, a mano en r0 P2 (20) y 0 en el resto, descuadrado en elicitation (N10) | 14 |
| B4 · Formato del inventario | Funcionó, en la sesión | El check de la sesión (paso 3 del bucle de review) devolvió la review r2 de P6. El del coordinador no corrió en ningún `done` de r1 | 11 |
| B5 · P3 de documentación de la última ronda | No es de baton | MSG no eligió review final (`decisions.md:5`). La ruta de baton para esas P3 es el 🟡 de la review final (`implementer.md:57`) | MSG |
| B6 · Decisiones traídas desde otro chat | No es de baton | — | MSG |
| B7 · 9 filas Fable con Fable al 43 % | Abierto | La propuesta no lee `get_usage` (`run/SKILL.md:163`), solo la entrega (`deliver.md:68`) | 4 (b) |
| B8 · Registro partido en dos | Abierto; la causa es una instrucción de la persona | Los dos ARRANQUE de MSG dicen «Hallazgos: … una línea validada en `C:\MSG\.claude\runs\findings.jsonl`» (r0 `ARRANQUE-r0-kit-ia.md:51`, r1 `ARRANQUE-r1-kit-ia.md:62`), contra la ruta de baton, `<checkout>/<runsDir>/findings.jsonl` (`event/SKILL.md:178`, `:181`). r0 no lo siguió: `C:/MSG/.baton/runs/findings.jsonl` tiene sus 95 líneas y ninguna de r1. r1 sí: `C:/MSG/.claude/runs/findings.jsonl` tiene sus 66 y ninguna de r0. `findings.mjs log` acepta cualquier ruta (`findings.mjs:197`). El daño queda en parte cubierto: en la entrega, `findings.mjs repeated` lee el registro del run y el del repo (`deliver.md:67`), y el report de r1 contó los dos | 14 (c); MSG |
| `retro-r1-kit-ia.md:340` · «la llamada solo con `session_id` (`event/SKILL.md:194-198`) funcionó» | Corregido | Ninguna llamada de sesión de r1 fue solo con `session_id`: las 22 (6 `set_session_effort`, 10 `archive_session` y 6 `stop_session`) mandaron la etiqueta en `session` desde la primera (transcript del coordinador). Lo que funcionó fue la etiqueta, no la primera llamada de D-100 | 13 |
| Fuera del retro · la skill de eventos, sin cargar | Abierto | r1 no cargó `/baton:event` ni leyó `event/SKILL.md` entera. Tampoco correctivo-gen, el otro run de MSG con 0.6.0 tras r0 | 0 |
| Fuera del retro · escalados sin push | Lapso | `event/SKILL.md:333` pide un push con cada escalado, y `:294` con la tarjeta. Las dos salieron de su contexto en la compactación de las 17:06:17Z del 12-18, antes del primer escalado (punto 0). El coordinador de r1 cargó `PushNotification` (su `ToolSearch` de las 16:58:58Z del 12-18) y no lo llamó nunca; el de r0 lo llamó 12 veces. Escaló cuatro veces: 17:06:55Z del 12-18, el paso de preparación, en el turno de la persona (`events.jsonl:14`); 18:24:17Z, la pregunta de Cursor y Grok, respondida 5 h 38 después (`:17-18`); 21:14:03Z del 12-20, el sí de publicar, respondido en 21 min (`:68`, `:70`); y la negativa de FIX-2 de las 00:09:00Z del 12-21, sin `status: waiting` (punto 1; 8 h 08). Las tres últimas, desde turnos automáticos. Y una pregunta más sin escalar: a las 08:01:11Z del 12-20 dejó la espera de Cursor y Grok «flagged to the person», con el run `running` y sin push (`events.jsonl:59`, `decisions.md:40`); la respuesta llegó 1 h 40 después (`:60`, 09:41:35Z) | 0, 15 |

**Las propuestas 1–10 del retro**, por punto: 1 → 1; 2 → 2; 3 → 3; 4 → 6; 5 → 9; 6 → 12; 7 → 5; 8 → 7; 9 → 10; 10 → 4 (b). Lo que cambia respecto a lo que propone el retro:
- **Propuesta 2:**
  - El «~7 %» de subir el coordinador a xhigh es su peso entero. En torno al 61 % de ese peso ya corrió en xhigh, desde las 11:41Z del 12-19, y subir el resto añade en torno a un 0,8–1,8 % al run (punto 2 a).
  - La otra mitad, abrir las sesiones en el turno del lanzamiento y subirlas allí, ya existe: `openAhead`, hasta 3 partes y una apuesta hasta S4 (`run/SKILL.md:231-233`, `models.md:70`). El perfil de MSG no lo tiene, y 2 (b) lo da primero a las partes que pasan del chat.
- **Propuesta 9:** vetar PowerShell no es todo el problema. Ver el punto 10.

## 3. Cruce de la investigación y de lo que dejó abierto el run de 0.6

**La investigación.**
- Sus citas de baton son correctas: `models.md:29`, `:33`, `:54-66`; `run/SKILL.md:163`, `:202`, `:204`, `:218`, `:227`; `event/SKILL.md:159`, `:170`, `:385-386`; `deliver.md:68`; D-63, D-84, D-97; `state.mjs:95-98`, `:263-271`; los precios de `usage.mjs`.
- Que los «tokens» de `reviewer_usage` son tamaño de contexto y no gasto es su propia medida (§1, «The scripts»; §3.6 la da por firme); aquí no se volvió a medir.
- §7.3.2 dice más de lo que dan los datos: que Sonnet 5.5 en high gana a Opus 5.5 en high (34,3 frente a 31,7). Son 2,6 puntos entre medias de 3 runs, y la propia página de Bug Hunt avisa de que filas que difieren en unos pocos puntos pueden no diferir.
- Nada de esto cambia la recomendación: el modelo pesa más que el esfuerzo, y un Critic rinde más como segundo lector.
- Su §8, con los modelos 5.6, tampoco la cambia, pero sí las filas, los pesos y las razones del punto 4. Sus razones y pesos se recalcularon aquí desde sus tablas, y coinciden.
- §8.6 apoya que el alias `fable` da ya 5.2 en un solo error de la API. Hay más prueba: 8 subagentes que corrieron en 5.2 y la documentación de Claude Code (punto 10 c).

**El run de 0.6.**

| Lo abierto | Estado | Punto |
|---|---|---|
| S2: «that folder is a worktree…» no encaja en ninguna clase de `cwd`; el reintento sin `cwd` arranca una sesión que no puede escribir (`0.6-app-results.md:25-26`, `:47`; primera nota de la review final) | Abierto, a propósito hasta S2 (`0.6-app-results.md:5`) | 1 (c), 0.7 |
| La parte 3 corrió entera en high con fila xhigh: iba por mensaje a una sesión viva (`0.6-app-results.md:27`) | Abierto | 2 |
| La negativa «live work» de `archive_session`, atribuida a Remote Control (D-100, `DECISIONS.md:1143`; `README.md:486`; `0.6-app-results.md:52`) | Abierto: la atribución al enlace no se sostiene en r1, y lo que encaja es una tarea en segundo plano de la propia sesión (abajo) | 16 |
| Sin herramienta de push, `wakePushedAt` se queda en null y `push` se repite (segunda nota de la review final) | Abierto | 15 |
| S5, S7, S8 y S9 «no medida» | S7, S8 y S9: en parte vistos en r0 y r1; S5, una vez, en correctivo-gen | 16 |
| Q5, el gate del perfil con la ruta absoluta (D-102, `DECISIONS.md:1256`) | De este repo | abajo |

Lo que se vio de la atribución a Remote Control. Aquí «Remote Control» es el `remoteControlActive` de la sesión que se archiva, su propio enlace, que es lo que nombra D-100; no que la persona lleve el coordinador por Remote Control.
- En r1, tres sesiones con `remoteControlActive: true`, leído segundos antes, se archivaron a la primera desde un turno automático (transcript del coordinador):
  - P1: `get_session` a las 01:14:01Z del 12-19 y archivada a las 01:14:13Z (`events.jsonl:27-28`);
  - P3: 12:51:34Z y 12:51:53Z (`:36-37`);
  - P7: 17:30:43Z y 17:30:51Z del 12-20 (su `done` en `:62`, el archivo anotado en `:64`).
  
  P4 y P5 también lo leyeron true antes de su archivo, horas antes, y pasaron igual.
- El run de 0.6 vio la negativa en turnos automáticos (22:25:01Z del 12-14 y 07:13:25Z del 12-15) y archivó la sesión a las 07:19:16Z, en el turno de la persona, con `remoteControlActive` aún true (transcript; `plan-0-6-es/decisions.md:12`, `:35`, `:37`).
- El `remoteControlActive: false` de r0 P1 (`decisions.md:19`) se leyó después del archivo, así que no dice nada de la llamada.

Así que la atribución al enlace no se sostiene. **Lo que encaja es una tarea en segundo plano de la propia sesión**, que la negativa nombra («a queued message or a background task»). De las 25 negativas «live work» de esta máquina, 10 se pueden cotejar con el transcript de su sesión, y en las 10 seguía viva una espera que la sesión había dejado atrás al terminar su turno:
- run de 0.4, parte 5: negada a las 15:49:48Z del 12-03; su espera de un reviewer acabó a las 15:54:13Z, y se archivó a las 16:06:13Z, las dos veces en un turno automático (`9ee798d1`, `ab3c9b57`);
- `fase6`, F1: negada cinco veces, de las 23:45:02Z del 12-07 a las 06:21:39Z del 12-08; sus dos esperas de un gate siguieron hasta las 08:05:33Z, y se archivó el 12-09 (`d42a7f00`, `ff7b4956`);
- post-elicitation, P1 (14:51:56Z del 12-11) y P3 (20:17:29Z): sus esperas acabaron 3 y 4 min después, y las dos se archivaron a la siguiente (`bfffd55e`; `retro-post-elicitation.md:62`, `:110`);
- run de 0.6, parte 1: negada a las 22:25:01Z, con una espera hasta las 22:27:31Z, y a las 07:13:25Z, con otra hasta las 07:15:34Z.

Al revés también: de 86 archivos que pasaron y se pueden cotejar, 83 no tenían ninguna tarea viva, y en los otros 3 el transcript no dice cuándo acabó la suya. La descripción de `archive_session` lo dice también: «A session that is still working (mid-turn or with live background work) […] is not archived and the call says so». Los transcripts y el contrato de la herramienta coinciden. Las otras 15 negativas (de octubre y noviembre) no se pueden cotejar así, y para ellas quedan sin medir:
- **un cliente de Remote Control conectado** («a Remote Control client»), que no es lo mismo que `remoteControlActive: true`: eso dice que el enlace está encendido, no que haya un cliente;
- **un mensaje en cola**, solo para los casos de minutos;
- **un cambio de la app.**

Quedan descartados:
- **El tipo de turno:** la negativa salió también en turnos de la persona (18:09:29Z y 20:23:16Z del 11-14, `f3c976f5`; 17:04:33Z del 11-19, `e596a487`), y la parte 5 del run de 0.4 se archivó en uno automático.
- **La sesión abierta en pantalla:** la app da otras palabras, «was not archived: the app is keeping it for the user (pinned or in use)» (`9ee798d1`, 23:25:19Z del 12-10), como ya recogen `backlog-0.6.es.md:63` y `0.6-app.md:151`.
- **Un fin de turno reciente:** no explica las 6 h 36 de F1, y r1 P1 se archivó 31 s después de su `done` (01:13:42Z, `events.jsonl:27`).

La prueba que lo confirma va en el punto 16 (b).

Es otro error que la negativa por la etiqueta del punto 13: en el run de 0.6, la repetición con la etiqueta pasó ese control y la app la negó por «live work».

## 4. Repeticiones

| Problema | Runs que lo vieron |
|---|---|
| Un coordinador que atiende eventos sin haber cargado `/baton:event` ni leído la skill entera | r1, correctivo-gen: 2, los dos con 0.6.0 (punto 0) |
| Arranque rechazado desde un turno automático | post-elicitation (F2), r0 (P5), r1 (FIX-2), 0.6 (parte 2): 4 |
| Una parte por debajo de su esfuerzo | `fase4a-p7b` (U1 y R enteras y casi toda U2, en medium con fila high), 0.5 (la parte 1, 71 peticiones en high con fila xhigh), 0.6 (parte 3), r0 (P3 y P7, con el chat bajado a high), r1 (P1 y P3 por encima del chat; P4, P5, P7 y P8 por el techo sin leer): 5 |
| Una subida por encima del esfuerzo del chat, que espera a que la persona la apruebe | 0.3 (1), `fase4a` (1), `fase4a-p7b` (4), 0.5 (1), r0 (2), r1 (2): 11 subidas en 6 runs, de 12 s a 8 h 09; tres pasaron de una hora (punto 2) |
| El esfuerzo del chat cambia a mitad de run | r0 (de xhigh a high, sin causa conocida), r1 (de high a xhigh, la persona desde otro chat), 0.5 (de high a xhigh junto a un mensaje de la persona, el 12-10, y de vuelta a high el 12-11): 3 |
| Un archivo negado por «live work» con una tarea en segundo plano de la sesión aún viva | 0.4, `fase6`, post-elicitation, 0.6: 4 (§3) |
| Un `archive_session` o `clear_session` sin la etiqueta exacta en `session`, denegado a la primera | elicitation (3 de 3 archivos), 0.4 (1 de 1 sin `session`: 13:44:21Z del 12-03, transcript `9ee798d1`), post-elicitation (1 de 1, con el id; sus otras dos negativas fueron «live work»), `fase6` (3 de 3: una con el título, 23:44:55Z del 12-07, y dos sin `session`, 06:21:33Z del 12-08 y 18:19:49Z del 12-09, transcript `d42a7f00`), 0.5 (4 de 4 sin `session`: 23:25:12Z del 12-10, 00:21:32Z, 06:29:50Z y 09:00:59Z del 12-11, transcript `9ee798d1`; `0.6-app-results.md:14` cita la última), 0.6 (2 de 2: una con el id y otra sin `session`), r0 (archivos sin `session` 2 de 2, `clear_session` con el título 1 de 1, ya con 0.6.0): 17 de 17 en los 7 runs contados uno a uno. Pasó en al menos nueve más, de `fase4a-limites` (11-14) a `post-fase6` (12-09), que entran en el recuento de toda la máquina. Con la etiqueta exacta y en `set_session_effort`, el recuento de toda la máquina está en el punto 16 |
| Archivar pedido por la persona | r1, 0.6: 2 |
| Informe falso tras la entrega | post-elicitation (F11), r1 (M4, B2): 2 |
| Límite de rondas de Critic pasado a mano | r1 (P5): 1. En r0 (P2) se subió sin necesidad: el límite tras el replan era 6, y llevaba 4 (punto 9) |
| `logged` que nadie mantiene | elicitation (N10, descuadrado), r0 (a mano en P2), r1 (B3, 0 en todas): 3 |
| Desviación `fase4-parity-deferred` en cada parte | post-elicitation (F7), r0 (n.º12): 2 |

**Las presses evitables de r1.** La persona escribió 19 veces y unas 6 se podían evitar (`retro-r1-kit-ia.md:44`, tabla de §5):
- los puntos 0 y 1 cubren «Arranca FIX-2» (n.º 18);
- el punto 5 cubre «archiva los subchats» (n.º 20);
- quedan cuatro «sigue» sin nada pendiente (n.º 5, 7, 10 y 12). Ningún punto las evita: la persona escribió sin que baton esperara nada.

Dos más tocan a puntos de la lista sin evitarse del todo:
- n.º 14: el punto 3 habría visto la CI roja antes de decir «entregado», pero el FIX seguiría pidiendo el sí de la persona;
- n.º 15: con la regla de MSG escrita, el punto 6 habría llevado el README en español a una review antes de la entrega.

## 5. Lista

### 0. El coordinador, con las reglas delante en cada evento · **0.6.1** (a) S · **0.7** (b) M

- **Por qué va primero:** es lo que tienen en común los lapsos de r1 en los puntos 1, 2 (c), 5, 11 y 15: la regla que se saltó no estaba en su contexto. Los otros puntos ponen comprobaciones del script; este hace que la regla se lea.
- **Fuentes:** los transcripts de los coordinadores, fuera de los retros. 2 runs.
- **Lo que muestran:**
  - **Quién la tenía.** Los coordinadores de 17 runs de MSG, r0 entre ellos, y los de 0.4 a 0.6 de este repo cargaron `/baton:event` con la herramienta Skill, o leyeron `event/SKILL.md` sin límite de líneas, al menos una vez. Los de r1 y correctivo-gen, no: su única skill de baton fue `baton:run`, y de `event/SKILL.md` leyeron trozos (r1, `:251-368` antes del primer arranque; correctivo-gen, `:251-323` antes del suyo, y `:341-346` y `:426-450` a las 20:31:00Z).
  - **Lo que r1 no vio nunca:** `:44` (el despertar silencioso), `:73` y `:140` (el inventario), `:76` (el techo de un arranque) y `:190` (archivar). 145 de las 298 líneas largas del archivo no aparecen en su transcript; en el de correctivo-gen, 188.
  - **Lo que vio y perdió:** la cadena de D-81 (`:291-300`) y el push de un escalado (`:333`) salieron en compactaciones, el 12-18 y el 12-19. Entre la última (21:44:14Z del 12-20) y la negativa de FIX-2 (00:08:54Z del 12-21) no hay ninguna línea de la cadena, ni en el resumen de la compactación.
  - **r0, con la misma negativa, siguió la cadena:** propuso la tarjeta 8 s después (22:06:30Z del 12-16) y, rechazada, pasó a la sesión de P4. Tampoco tenía el texto de `:291-300`: había salido en la compactación de las 13:05:25Z. Sí tenía las primeras 164 líneas de la skill, que la app devuelve tras compactar, y `:11` nombra la cadena; su resumen nombraba `live-session-clear`.
  - **La orden de leerla existía, y no bastó.** El lote 4 del lanzamiento (`run/SKILL.md:265`) manda «Read `PLUGIN/templates/brief.md`, and `PLUGIN/skills/event/SKILL.md` unless its text is already in this conversation»:

    | Run | ¿Tenía `:265` delante en el lanzamiento? | Qué hizo |
    |---|---|---|
    | r0 | Sí: leyó `run/SKILL.md:245-292` a las 08:30:33Z del 12-15 | Había leído `event/SKILL.md` sin límite a las 08:29:37Z, y volvió solo la primera página (56 457 caracteres). Cargó la skill a las 11:34:32Z |
    | r1 | No: la compactación de las 17:06:17Z del 12-18 cortó `run/SKILL.md` antes del lanzamiento, que corrió de las 17:06:55Z a las 17:14:08Z | No la cargó nunca |
    | correctivo-gen | Sí: leyó `run/SKILL.md:245-292` a las 13:22:39Z del 12-21 | A las 13:24:18Z leyó solo `event/SKILL.md:251-323`. No la ha cargado (hasta las 22:00Z) |

  - **Cuánto vuelve tras una compactación.** Una skill cargada vuelve cortada a unos 60 000 caracteres (a 20 000 hasta el 12-10), con «[... skill content truncated for compaction; use Read on the skill path if you need the full text]». `event/SKILL.md` tiene 173 134 en 0.6.0 (173 714 bytes): vuelve hasta `:164`, sin archivar, el arranque de la parte siguiente, la cadena, escalar ni reabrir. En 0.3.0 el archivo entero ocupaba 37 035 bytes. `run/SKILL.md` (118 733 caracteres) vuelve hasta `:197`, sin el lanzamiento.
  - **Límite:** prueba que la regla no estaba delante, no que r1 la habría seguido.
- **Hoy:**
  - La orden está en cuatro sitios: `run/SKILL.md:265` (el lanzamiento) y `status/SKILL.md:33`, `:55` y `:59` (vigilante, retomar y reabrir). `run/SKILL.md:12` y `:291` nombran `/baton:event` sin mandar cargarla.
  - La de `:265` tiene tres huecos: está en la parte del archivo que no vuelve tras una compactación; pide un Read, que de un archivo así devuelve solo la primera página; y «unless its text is already in this conversation» parece cumplirse con un trozo.
  - `event/SKILL.md:9` va en contra tras una compactación: «Load this skill once per conversation: when its text is already above, follow it without loading it again». Una copia cortada ya está «above».
- **Cambio:**
  - (a) **0.6.1**, cargarla y recuperarla:
    - **una sola regla, con las mismas palabras**, en `run/SKILL.md:12` y `:265`, en `status/SKILL.md:33`, `:55` y `:59` y en `event/SKILL.md:9`: se carga con la herramienta Skill, antes de las lecturas del primer evento. Cuenta como cargada solo si vino de esa herramienta y no acaba en el aviso de corte; un Read de un trozo no cuenta. Si está cortada, se lee con Read la sección que pide el evento antes de decidir. `run/SKILL.md:12` es el sitio que importa a un caso como el de r1, porque vuelve tras una compactación;
    - **el script lo recuerda**: la salida de `launch`, `next`, `reopen` y de un `session` que arranca una parte lleva una línea, `eventSkill`, con esa regla. Llega siempre, también a un coordinador que perdió la orden (r1) o que la tenía y leyó un trozo (correctivo-gen). Solo avisa, y no sabe si la skill está cargada;
    - una lista corta junto a `:9`, en la parte que vuelve, dice qué sección pide cada caso: un `done` con parte detrás, un arranque rechazado, un escalado, un archivo, la palabra de la persona, reabrir y retomar. Nombra las secciones por su título, que se encuentra con Grep, no por su línea;
    - los avisos y rechazos nuevos del script (puntos 1 a y b, 2 c, 5, 11 y 15) dicen el campo, su forma y el título de la sección que lo manda. Es lo único que llega seguro a un coordinador sin la skill.
  - (b) **0.7**, que quepa: `event/SKILL.md` se parte en archivos que se leen cuando hacen falta, como ya son `deliver.md` y `close.md`, y lo que todo evento usa cabe en los primeros 60 000 caracteres. Candidatas a salir: la cadena de un arranque, archivar, reabrir y retomar. El plan decide el corte.
- **Verificar:**
  - (a) en el laboratorio, un run cuyo primer evento llega con el chat nuevo: el transcript muestra la carga antes de las lecturas; y una prueba de `state.mjs` por cada evento que imprime `eventSkill`. En el próximo run, la carga antes del primer evento y, tras cada compactación, un Read de la sección que el evento usa;
  - (b) `event/SKILL.md` por debajo de 60 000 caracteres, contados con `String.length` de JavaScript (el `wc -m` de Git Bash cuenta bytes), y cada sección que sale, nombrada en la que la pide. Las pruebas que leen el archivo siguen pasando.

### 1. Un arranque rechazado sigue la cadena de D-81 hasta su final · **0.6.1** (a, b) S · **0.7** (c, d) M, (e) S

- **Fuentes:** r1 A2 y propuesta 1; el ARRANQUE de r1, que ya pedía `live-session-clear` o una tarjeta con push ante un arranque rechazado (`ARRANQUE-r1-kit-ia.md:54`; se leyó una vez, a las 16:57:43Z del 12-18, antes de toda compactación); r0 n.º1 (el título); S2 del run de 0.6 y la primera nota de su review final; post-elicitation F2. 4 runs.
- **Coste:**
  - r1: 8 h 08 de espera y una press. FIX-2 arrancó a las 08:17 con la palabra de la persona (`events.jsonl:81`).
  - Run de 0.6: desde la parte 2, cada parte fue por mensaje a la sesión de la parte 1, nunca por encima del esfuerzo del chat (punto 2).
- **Por qué se parte:** (a) recuerda la cadena que 0.6.0 ya manda (D-81, `event/SKILL.md:291-300`), y (b) hace cumplir el `status: waiting` de un escalado (`:333`, `:294`, `:300`), sin una ruta nueva. (e) es una regla nueva, y va en 0.7 (la regla, antes del recuento). La clase de worktree, (c), quedó a propósito para S2: «Without S2, D-72's retry without `cwd` and D-81's chain stay as they are» (`0.6-app-results.md:5`; `final-root-r1-b1.md:89`). El laboratorio es un stub (`README.md:273`), así que solo una prueba en la app real la puede decidir.
- **Hoy:**
  - `event/SKILL.md:271-276` clasifica dos negativas de `cwd`: «names another place» (reintento sin `cwd`) y «pass that folder as cwd instead» (reintento con ella).
  - La del run de 0.6, «that folder is a worktree or lies inside a folder this session works in», no es ninguna de las dos. El reintento sin `cwd` arrancó en el checkout una sesión a la que la app no dejó escribir en el worktree (`0.6-app-results.md:26`).
  - En r1, la negativa de FIX-2 (00:08:54Z, transcript del coordinador) decía: «Not started: The user is working over Remote Control, and this turn didn't begin with a message from them (…). Don't try again on this turn. If they asked for it, tell them why in one line…». El coordinador pasó a esperar a la persona, sin tarjeta ni sesión viva. No tenía la cadena en su contexto (punto 0).
    - La tarjeta es una segunda llamada a `start_session`, con `initiation: "own_initiative"` (`:294`): una propuesta que no arranca nada hasta que la persona hace clic. Lo que manda pasar a ella es la regla de `:291`: «only the card's own refusal shows that the card is refused (probe P11-2)». Con Remote Control se espera que la tarjeta también se rechace (r0 `decisions.md:88`), así que el paso 3, un mensaje a una sesión viva y no un arranque, es el que lleva la parte.
    - La escritura de las 00:09:00Z puso `waiting` (`kind: start`, sin `taskId`) y `trace.start: "refused"`, pero no `status: waiting`. El run siguió `reopened` y sin push, y `state.mjs` la aceptó (`TRACE_STARTS`, `:90`; su comprobación, `:1133`). Botón sí hubo: el `wrap_up` de las 00:09:05Z llevó «Arranca FIX-2», y la app contestó que la persona, por Remote Control, quizá no lo viera.
  - r0 siguió la cadena bien, y lo escribió en una sola lista a las 22:07:35Z del 12-16: el `update` de P5 con `sent: -1` y `trace.start: "refused"`, y después el `session` de P5 con `sent: 1` y `start: "message"` a la sesión de P4. El run siguió `running` (`events.jsonl:88-89`).
  - Con Remote Control, la app también rechazó la tarjeta en r0 (`decisions.md:88`, «no card taken») y en las pruebas que cita `:291` (`fase4a`).
- **Cambio:**
  - (a) **0.6.1**, el script recuerda la cadena donde el coordinador la necesita. Al final de un `apply` con un `trace.start: "refused"`, o con un `waiting` de `kind: "start"` sin `taskId`, si la misma lista no arranca la parte, imprime lo que queda de ella: primero la tarjeta; después un mensaje a una sesión viva; y solo entonces esperar, con `status: waiting` y `taskId: null` («When the app will not start it»).
    - Da los candidatos del paso 3 que el estado conoce: el id y el nombre de la sesión de cada parte `done`, de la más nueva a la más vieja, sin `archived` y fuera de `replacedSessions`. En r1 habría salido la de FIX-1. Si cada una sirve lo dice su `get_session`, como hoy (`:295`).
    - Solo avisa. Sale también tras un paso 4 bien hecho, una línea de más. Lo enseña `run/SKILL.md:71` (lo que imprime STATE), y ninguna skill más cambia: el texto de `:291` ya lo dice todo, y r0 siguió la cadena con la misma negativa.
  - (b) **0.6.1**, una comprobación de `state.mjs` al final de cada `apply`, sobre los eventos de la lista entera. Va en `applyFile` (`state.mjs:2019`, lo que corre el `apply` de la línea de comandos), no en `applyEvent`, así que las pruebas de un evento suelto (`scripts/test/state.test.mjs:1470`, `:1474`) no cambian:
    - un `set` que escribe `waiting` con `kind: "start"` tiene que escribir `status: waiting` en la misma lista, salvo que el run ya esté `waiting` (una tarjeta que se retira y se propone otra vez, `:294`). Hace cumplir lo que ya mandan `:333` (escalar es `set` con `status: waiting` y `waiting`), `:294` (el STATE de la tarjeta) y `:300` (el paso 4). Sola, ya rechaza la escritura de r1 de las 00:09:00Z, y su mensaje lleva lo que imprime (a). No hay campo nuevo que enseñar, y ninguna prueba cambia (64 de 64 en una copia con la comprobación);
    - los demás `kind` no se tocan, porque tres rutas ponen un `waiting` fuera de `waiting` a propósito: la pausa por el límite de uso (`event/SKILL.md:318`, `status: paused`, que copia `waiting` a `paused.waiting` sin anularlo); un `pull --ff-only` fallido, que escala con `waiting.kind: "blocked"` y «the run stays `delivered`» (`:392`); y `deliver.md:153`, que escribe `waiting: { "kind": "publish", "localCi": true }` sin estado;
    - se miran los eventos y no el estado resultante, porque el script solo anula `waiting` en un `reopen` (`state.mjs:1913`).

    Límite: solo ve a un coordinador que escribe un `waiting` de arranque. Ni (b) ni (e) ven si se saltaron los pasos 2 y 3 antes del 4: la escritura de r1 con `status: waiting` añadido pasa las dos. Ahí solo está el aviso de (a), que no rechaza. Exigir que la escritura diga qué contestaron la tarjeta y la sesión viva pediría un campo nuevo, y queda para el plan de 0.7 si el aviso no basta.
  - (c) **0.7**, tras una prueba S2 en la app real:
    - `:271-276`, una tercera clase. Con una negativa de worktree, en un run con worktree, no hay reintento sin `cwd`. Saltar también la tarjeta solo si S2 lo muestra: la tarjeta no lleva carpeta (`:276`), y que su sesión choque con la misma negativa de escritura es una inferencia (lo visto es la sesión del reintento sin `cwd`), y saltarla iría contra `:291`;
    - con la misma prueba, si una negativa por Remote Control va directo al paso 3, ya que con Remote Control la tarjeta también se rechazó (r0 `decisions.md:88`; `:291`). Cambiaría la regla de `:291` de que solo la negativa de la propia tarjeta prueba que se rechaza.
  - (d) Opcional, **0.7**: `set_session_title` cuando una sesión viva toma una parte (`event/SKILL.md:299`), con la herramienta en la lista de `run/SKILL.md:32`. Es cosmético.
    - La herramienta existe y funciona: el coordinador del run de 0.5 renombró una sesión viva nueve veces, de las 23:39:35Z del 12-10 a las 05:35:26Z del 12-11, todas bien, con `session_id` y `title` solos (transcript `9ee798d1`). r1 la cargó a las 16:58:58Z del 12-18 y no la llamó.
    - Su descripción pide aprobación a la persona solo cuando el título lo puso ella; los títulos que genera la app se cambian sin preguntar. Los nueve renombres del run de 0.5, sobre un título puesto por un agente, pasaron sin preguntar.
  - (e) **0.7**, la regla de la lista para `refused`, en la misma comprobación de `applyFile`: un `trace.start: "refused"` se rechaza salvo que, en el mismo evento o en uno posterior de la lista, haya un evento que arranque la parte (un `session` con `start` `message`, `card`, `start_session` o `create_session`) o un `set` con `status: waiting`. El mismo evento es la forma de `event/SKILL.md:331`: `sent: -1`, `trace.start: "refused"` y `set` con `status: waiting` en un solo `update`.
    - **Es nueva.** Hoy ninguna skill dice que un `refused` vaya en la misma lista que el paso que le sigue. Lo definen `event/SKILL.md:13` y `run/SKILL.md:93` («a start the app refused»), y solo lo mandan escribir `event/SKILL.md:331` (un mensaje de inicio rechazado: `sent: -1` y `trace.start: "refused"`, y después escalar con `quota` o `blocked`) y la tabla de `next` de `run/SKILL.md:80`. La cadena de D-81 (`:291-300`) no lo escribe nunca. Así que (e) lleva la regla a los cinco sitios: el `refused` va en el mismo evento que el paso siguiente de la cadena, o en la misma lista, sea ese paso la tarjeta, la sesión viva o el escalado. Ninguna prueba cambia (64 de 64 en una copia).
    - Con la tarjeta obliga a esperar: su STATE (`status: waiting`, `waiting.kind: "start"` y el `taskId`) solo se escribe cuando su llamada vuelve (`:294`), así que el `refused` espera a esa escritura.
    - Añade lo que (b) no ve: un `refused` sin nada detrás, aunque el coordinador no escriba ningún `waiting`.
- **Verificar:**
  - (a) pruebas de `state.mjs`: la escritura de r1 con `status: waiting` añadido pasa e imprime la cadena con la sesión de FIX-1; la lista de r0 de las 22:07:35Z, que arranca la parte, no la imprime;
  - (b) pruebas de `state.mjs`: falla la escritura de r1 de las 00:09:00Z, con la cadena en el mensaje; pasan el STATE de la tarjeta (`:294`), una tarjeta propuesta otra vez con el run ya `waiting`, el escalado del paso 4 (`:300`) y las escrituras de `:318`, `:392` y `deliver.md:153`;
  - (e) pruebas de `state.mjs`: pasa la lista de r0 de las 22:07:35Z; falla un `refused` sin nada detrás; pasa `sent: -1` con `status: waiting` y `kind` `quota` o `blocked`, en el mismo evento (la forma de `:331`) y en uno posterior de la lista; pasa el `refused` en la misma lista que el STATE de la tarjeta;
  - (a) en el laboratorio, con el stub que da la negativa de Remote Control de r1, el run llega a la tarjeta y después a la sesión viva;
  - (c) la prueba S2 en la app real, con un run con worktree y un turno automático: qué negativa da `start_session`, si se acepta la tarjeta, si una sesión sin `cwd` puede escribir en el worktree y, con Remote Control, si la tarjeta se rechaza siempre.

### 2. Ninguna parte por debajo de su esfuerzo sin que se vea, ni un run parado por una subida · **0.6.1** (a, c) S · **0.7** (b, d) M

- **Fuentes:** r0 n.º3; r1 A1, M5 y propuesta 2; la parte 3 del run de 0.6; los `set_session_effort` y el esfuerzo de cada petición (`output_config.effort` en las líneas `api-request`) en los transcripts de los coordinadores (Fuentes) y de sus partes. 7 runs.
- **La app pide a la persona que apruebe cada subida por encima del esfuerzo del chat, y el run espera la respuesta.** Las 11 que hay en runs de baton:

  | Run (transcript) | Parte, chat → subida | Turno | Tardó |
  |---|---|---|---|
  | 0.3 (`96b13440`) | una sesión reutilizada, high → xhigh, 22:51:43Z del 10-26 | automático | 71 s |
  | `fase4a` (`7df70928`) | P7, high → xhigh, 23:08:32Z del 10-30 | persona | 12 s |
  | `fase4a-p7b` (`b645a730`) | P7b, medium → high, 23:58:56Z del 11-07 | persona | 13 s |
  | `fase4a-p7b` | U1, U2 y R, medium → high, 00:16:02Z, 01:29:24Z y 02:30:17Z del 11-08 | automático | **1 h 12**, 31 s y **6 h 52** |
  | 0.5 (`9ee798d1`) | parte 1, high → xhigh, 20:18:30Z del 12-10 | persona | 6 min 26 s |
  | r0 (`3ed3bb8e`) | P3 y P7, high → xhigh, 10:12:30Z del 12-16 y 10:59:31Z del 12-18, en el mismo lote que un `archive_session` | automático | 6 min 4 s y 31 s |
  | r1 (`043b505a`) | P1, high → xhigh, 17:14:14Z del 12-18 | persona | 16 s |
  | r1 | P3, high → xhigh, 02:11:49Z del 12-19 | automático | **8 h 09** |

  - En los mismos runs de MSG, las cinco que no pasaban del chat (r0 P4, para P5; r1 P4, P5, P7 y P8) volvieron en 0,05–0,07 s.
  - En r1 P3 consta la causa: otro chat de la persona leyó el coordinador a las 02:37:11Z en `state: "needs_input"`, con esa subida como última llamada, y a las 02:37:42Z escribió que esperaba «a que apruebes en su chat el aviso de la app» (`15622f7a`). `decisions.md:19` lo daba por «most likely».
  - Un cambio de modelo también puede preguntar: en correctivo-gen, un `set_session_model` de P1 a `claude-opus-5-5`, desde un coordinador en `claude-opus-5-6` y en el turno del despertar programado, tardó 6 min 26 s (21:05:27Z → 21:11:53Z del 12-21). El coordinador lo hizo porque la sesión de P1, parada, había pasado sola de `claude-opus-5-5` (`get_session`, 20:30:56Z) a `claude-opus-5-6` (21:05Z), y no se sabe quién la cambió (`decisions.md:18`). La descripción de la herramienta solo dice que no suele preguntar por «this session's exact model or one from a cheaper family», y otra versión de Opus no es ninguna de las dos.
  - La persona ya lo dijo en el run de 0.3, a las 22:53:56Z del 10-26: «no podre permitirte cada parte cambiar el effort de la tarea» (`96b13440`). Y es lo que dice la descripción de `set_session_effort`: la app pregunta por un esfuerzo mayor, salvo que el modo automático decida sin preguntar.
  - La subida cuenta desde el turno siguiente (`models.md:70`), así que a una parte de un solo turno no le sirve: U1 (131 peticiones) y R (83) corrieron enteras en medium. R acabó a las 03:08Z y su coordinador siguió parado hasta las 09:22Z.
- **El esfuerzo del chat también cambió a mitad de run en r0, en r1 y en el run de 0.5:**
  - r0 se lanzó en xhigh y bajó a high entre su petición de las 21:09:51Z y la de las 22:15:25Z del 12-15; `decisions.md:71` lo dice. Ningún transcript tiene una llamada que lo haga: qué lo bajó no consta.
  - r1 subió de high a xhigh porque la persona lo pidió en otro chat, a las 10:35:24Z del 12-19. Ese chat llamó a `set_session_effort` sobre el coordinador a las 10:35:28Z (`15622f7a`), y contó desde su turno siguiente, el de las 11:41:14Z.
  - Los dos cambios se ven al segundo de una compactación en reposo, pero r0 y r1 tuvieron 12 (8 y 4) y el esfuerzo cambió en 2, uno de ellos por la persona. Los dos del run de 0.5 (12-10, entre las 20:25:03Z y las 20:26:07Z; 12-11, entre las 10:10:40Z y las 10:15:23Z; transcript `9ee798d1`) no están junto a ninguna compactación, así que la pista de la compactación es débil.
- **Coste:**
  - Tres esperas de horas: 8 h 09 en r1 y 1 h 12 y 6 h 52 en `fase4a-p7b`.
  - r1: seis primeros turnos parados y reenviados, en P1, P3, P4, P5, P7 y P8 (`:11`, `:19`, `:22`, `:29`, `:37`, `:49`).
    - Solo P1 y P3 iban por encima del chat, que estaba en high.
    - P4, P5, P7 y P8 fueron un lapso. El chat ya estaba en xhigh, pero el coordinador no volvió a leer su techo: no hay ningún `get_session` de `self` entre las 01:14:01Z del 12-19 y las 21:13:38Z del 12-20, contra `event/SKILL.md:76`. Sus 11 llamadas a `start_session` (10 partes; FIX-2 dos veces) pidieron `effort: "high"`. `state.json` aún guarda `coordinator.effort: "high"` porque, desde P4, sus eventos `session` no llevaron `coordinator` (Hoy).
  - Partes por debajo de su fila: las de §4.
- **Hoy:**
  - Una sesión nueva arranca al esfuerzo del chat y sube justo después (`event/SKILL.md:259`, `:286`), en el turno que sea, así que su primer turno corre bajo.
  - La nota de la propuesta lo dice y da dos salidas: aprobar, o relanzar desde un chat a ese esfuerzo (`run/SKILL.md:202`). No dice que cada subida pregunta.
  - Ninguna subida desde un evento pasa del esfuerzo del chat en una sesión reutilizada, sea viva, abierta por adelantado o `per-plan` (`:253`, `:266`, `:296`). Solo el lanzamiento, en el turno de la persona, sube por encima: las abiertas por adelantado y la primera `per-plan` (`event/SKILL.md:266`, `run/SKILL.md:202`, `models.md:70`). Tres frases no dicen que son de sesiones reutilizadas o abiertas por adelantado (2 a).
  - El techo de un arranque es el `get_session` de `self` leído en ese turno (`event/SKILL.md:76`), y `:286` ya pide `coordinator`, con ese `model` y ese `effort`, en cada evento `session`. El script lo sobrescribe cuando viene (`state.mjs:1116`), pero es opcional (`:1424`).
  - r1 lo mandó en los `session` de P1 (17:14:43Z del 12-18), P2 (01:14:30Z) y P3 (10:20:46Z), todos con `high`. Lo dejó fuera en las siete escrituras que siguieron a las 11:41Z: P4 (12:52:18Z), P5 (23:59:48Z), P6 (05:24:38Z del 12-20), P7 (06:17:08Z), P8 (17:31:40Z), FIX-1 (21:43:46Z) y FIX-2 (08:17:11Z del 12-21). Por eso el estado se quedó en `high`.
- **Cambio:**
  - (a) **0.6.1**, `run/SKILL.md:202` y `models.md:70`: con una fila de implementador por encima del chat, la nota recomienda primero relanzar desde un chat al esfuerzo más alto de los implementadores, con su coste.
    - Dice también lo que hace la app: cada una de esas subidas pide la aprobación de la persona al empezar la parte, y el run para hasta que responde (1 h 12, 6 h 52 y 8 h 09 en los tres casos largos).
    - Añade que en un run con worktree las partes después de la primera suelen ir por mensaje a una sesión viva (punto 1), y por tanto enteras como mucho al esfuerzo del chat.
    - La nota se define también en `models.md:38`, y el ejemplo de `run/SKILL.md:217` pone aprobar antes que relanzar: los dos cambian con ella.
    - Acota tres frases que, leídas solas, contradicen `:259` y `:286`: «Only the launch raises an effort above this chat's» (`event/SKILL.md:266`), el final de `models.md:70` («at a later start, a session is set to its row never above this chat») y «this is the one place baton raises a session above this chat's effort» (`run/SKILL.md:291`). Las tres hablan de sesiones reutilizadas o abiertas por adelantado, y lo dirán; una sesión nueva sube en su propio arranque.
    - Lo que habría evitado, si la persona relanza: los primeros turnos bajo la fila de r1 P1 y P3, las 8 h 09 de P3, las dos esperas de `fase4a-p7b` y la parte 3 del run de 0.6. En r1, la regla de arranque de la persona sustituyó la nota (`decisions.md:4`) y descartó relanzar desde otro chat (`settled.md:25`). No cubre r0, que se lanzó en xhigh y bajó a mitad de run: eso es (d).
    - El coste: el coordinador fue el 6,6 % de r1 (44,24 de 669,66 USD), y en torno al 61 % de eso ya corrió en xhigh: unos 17,34 USD en high y 26,77 en xhigh hasta las 21:21Z del 12-20, por petición en el transcript. Subir la parte en high con las razones xhigh/high de Opus 5.5, el modelo de ese run (1,29–1,53 en USD de las reviews; 1,71 en tokens de AA), añade 0,29–0,71 × 17,34 ≈ 5,0–12,3 USD: en torno a un 0,8–1,8 % del run (estimación).
  - (b) **0.7**, la subida se pide mientras la persona está:
    - **En el lanzamiento**, las partes cuya fila pasa del chat toman primero los sitios de `openAhead` (hasta 3, D-92), en vez de «the `n` parts after the first» (`run/SKILL.md:233`, `:287`). El lanzamiento ya sube esas sesiones en el turno de la persona (`:291`), y su primer turno de trabajo es el que abre su mensaje de inicio: cubre la espera y el primer turno bajo.
      - `openAhead` es 0 si el perfil no dice otra cosa, y con 0 el script rechaza una sesión abierta por adelantado (`state.mjs:1353`). Así que la propuesta lo pone, para ese run (`run/SKILL.md:240`), en el número de esas partes, hasta 3 (`state.mjs:782`), con su coste en la línea «Opened ahead»: de 0,5 a 1 GB, un mensaje y un despertar más por sesión. La persona lo quita o lo cambia con su sí, como hoy (`run/SKILL.md:233`).
      - El script no mira el orden de las partes. La cuenta de la cuota sí lo supone: 1 + n + k mensajes, con k el lugar de la parte entre las que siguen a la primera (`run/SKILL.md:233`). Si las abiertas no son las siguientes, k pasa de n, y una parte tardía puede llegar a la retención de 9 (con n = 3, desde k = 5) y esperar ahí la palabra de la persona: la línea lo dice.
      - La primera parte nunca se abre por adelantado (`run/SKILL.md:202`): se sube en el lote 9, y su primer turno sigue corriendo al esfuerzo del chat.
      - Vale en un run con worktree: el turno de la persona aceptó esa carpeta (`0.6-app-results.md:24`), y el inicio por mensaje evita la negativa de S2.
      - Antes del lote 9, una línea dice cuántas aprobaciones van a salir.
      - Depende de S4, sin medir: una sesión que espera horas y no responde se reemplaza (`event/SKILL.md:265`), y su parte cae en la regla siguiente.
    - **Para las demás**, un turno automático nunca llama a una subida por encima del esfuerzo del chat, ni a un `set_session_model` a un modelo que no sea el del chat o de una familia más barata: las que no caben en esos tres sitios, una sesión reemplazada, un run con `openAhead: 0`, un FIX que abre un paso del cierre (`event/SKILL.md:386`). La parte arranca al esfuerzo del chat, con una fila en `decisions.md` y la línea que lo dice, y la subida se hace en el siguiente turno de la persona, si la parte sigue viva y su `implementer.actual` está aún por debajo de la fila. Cambia `event/SKILL.md:68`, `:259`, `:286`, `:294` y `:361`, y `:341`, la sección que sigue un turno de la persona, que es donde se manda la subida pendiente.
    - **La nota que la persona aprueba** cambia con ello (`run/SKILL.md:202`, `:217`; `models.md:38`, `:70`), porque lo que 2 (a) escribe en 0.6.1 deja de valer para esas partes: ni preguntan ni paran el run. Dirá que una parte posterior que no se abre por adelantado corre al esfuerzo del chat hasta el siguiente turno de la persona, quizá entera, y que las aprobaciones de las demás salen en el lanzamiento.
    - **El techo de las sesiones reutilizadas** (`:253`, `:266`, `:296`) se queda en los turnos automáticos, ahora con su razón, y se quita en el turno de la persona, también para un FIX que ella abre (`:402`). Es lo único que gana un run `per-plan`: tiene una sola sesión y el script no le deja `openAhead` (`state.mjs:783`).
    - Antes, una prueba corta: qué opciones da el aviso de la app, y si una segunda subida de la misma sesión vuelve a preguntar.
  - (c) **0.6.1**, el techo leído en cada arranque, como ya piden `event/SKILL.md:76` y `:286`. En r1, `:76` no estuvo nunca en el contexto del coordinador, y `:286` salió antes de P4 (punto 0):
    - `state.mjs` rechaza un evento `session` con `trace.start` `start_session` o `create_session` y sin `coordinator`, en un estado de 0.6.1 o posterior. Lo piden ya las líneas que escriben ese evento: `event/SKILL.md:286` (y `:293`, que va por ella) y `run/SKILL.md:291`. El script ya lo sobrescribe cuando viene (`state.mjs:1116`); no hace falta tocar `coordinators`, que solo crece cuando cambia la sesión del coordinador y que leen `deliver.md:68` y `event/SKILL.md:215`;
    - el evento lleva además el esfuerzo que pidió el `start_session` (`startEffort`), y el script avisa cuando queda por debajo de la fila y del esfuerzo del `coordinator` leído. El campo es nuevo: lo enseñan `event/SKILL.md:286` y `run/SKILL.md:81`, `:287` y `:291`, y el aviso, `run/SKILL.md:71` (lo que imprime STATE);
    - una prueba cambia. El script escribe en cada estado propuesto la versión que corre (`state.mjs:1247`), así que con `plugin.json` en 0.6.1 la exigencia alcanza a las pruebas: en una copia, sin `coordinator` falla 1 de las 64 de `state.test.mjs` (`:1556`).
    - Límite: el campo lo escribe el coordinador, como el del punto 11, y la comprobación corre después del arranque: el `session` se escribe cuando el `start_session` ya volvió, tras la parada, la subida y el reenvío. No evita el arranque bajo en el que corre; corrige el techo para el siguiente.
    - Coste que evita: como mucho P5, P7 y P8 de r1. P4 no: su `session` fue el primero tras la subida del chat, y el aviso habría llegado después de su arranque. El ARRANQUE de r1 ya pedía el esfuerzo de la fila al crear cada sesión (`ARRANQUE-r1-kit-ia.md:55`): seguido, P4, P5, P7 y P8 habrían arrancado en su fila. 2 (c) no añade una regla para ese caso; hace que el script exija la que hay.
  - (d) **0.7**, un chat que baja por debajo de las filas a mitad de run, como r0. Con (c), el script lo ve en el siguiente arranque; baton lo dice en la línea y pide a la persona que lo restaure, porque `set_session_effort` sobre `self` es solo para cuando la persona lo pide (su descripción). Antes, una prueba en este orden: un ajuste de la persona, un reinicio de la app, una llamada desde otro chat, como en r1, y por último la compactación en reposo, repetida varias veces porque el esfuerzo solo cambió en 2 de 12.
  - Con las filas de Opus 5.6 empezando en `medium` (punto 4 b), menos partes pedirían más esfuerzo que el del chat. No sustituye a (a), (b), (c) ni (d).
- **Verificar:**
  - (a) la nota en el laboratorio, con un chat en high y una fila xhigh;
  - (b) en el laboratorio, un plan cuya parte 4 pasa del chat, sin `openAhead` en el perfil: la propuesta la abre por adelantado, y con `openAhead: 0` ningún turno automático llama a la subida. En la app, el `output_config.effort` del primer turno de trabajo de una parte abierta por adelantado es el de su fila;
  - (c) pruebas de `state.mjs`: falla un `session` de `start_session` sin `coordinator` en un estado de 0.6.1, pasa en uno de 0.6.0, y un `startEffort` por debajo de la fila y del chat da el aviso; en el próximo run, cada `session` lleva `coordinator` y ningún arranque queda por debajo del chat;
  - (d) el `output_config.effort` de las peticiones antes y después de cada `compact_boundary` en reposo, con lo que cambió entre las dos.

### 3. La CI de las PR, mirada tras toda entrega `pr` · **0.7** · M

- **Fuentes:** r1 A3 y propuesta 3. 1 run.
- **Coste:** FIX-1 (2 h 24 y 14,33 USD en rondas, más su implementador) y una press. La persona recibió una PR roja.
- **Hoy:**
  - `delivery.mjs checks` (`gh pr checks`, con espera) solo corre cuando `localCi.workflows` no está vacío (`deliver.md:142`, `:146`). Es el diseño de D-93 (`DECISIONS.md:1011`): el paso 4b existe para la réplica local, y sus 60 s de espera buscan una CI que «falla en segundos» (`:1022`).
  - `detect.md:11` y `:26` leen los `run:` de los workflows y marcan `ci` en un gate, pero no leen `runs-on`.
  - MSG tiene `gates: []` y no tiene `localCi`.
- **Por qué 0.7 y no 0.6.1:** añade comprobaciones que ninguna skill manda: mirar la CI tras toda entrega `pr`, también sin `localCi`, cuando D-93 ata el paso 4b a `localCi`. El retro también lo llama mejora de 0.7 (`retro-r1-kit-ia.md:288`).
- **Cambio:**
  - (a) `deliver.md`, paso 4b: «the checks» tras toda entrega `pr`, sin depender de `localCi`; la réplica sigue atada a `localCi`.
    - Un `fail` va a la línea y propone un FIX antes de decir «entregado». En r1 habría llegado a tiempo: el coordinador vio la CI roja 50 s después de entregar (`decisions.md:54-55`, 21:40:14Z y 21:41:04Z).
    - Un `pending` al final de la espera se dice en la línea. Una CI más lenta que 60 s queda así, y se vuelve a mirar en el siguiente evento del run o con la siguiente palabra de la persona: baton no programa despertares para eso (D-75).
    - Sin `gh` o sin sesión de `gh`: `delivery.mjs checks` sale con 2 cuando `gh` no responde (pruebas de D-93) o da `error`. La línea lo dice y la entrega se queda como está.
  - (b) `detect.md`: leer `runs-on`. Si la CI corre en otro sistema que los gates, decirlo en la revisión de la hoja y proponer un gate `ci` o `localCi`.
- **Verificar:**
  - (a) en el laboratorio, un `gh` falso con un check rojo y sin `localCi` lleva a la línea con el FIX propuesto;
  - (b) `detect.md` sobre un workflow `ubuntu-latest` en Windows.

### 4. RM-data: los modelos, el esfuerzo y la cuota con datos · **0.6.1** (a) S · **0.7** (b) S–M, (c) L

- **Por qué va antes que 5 y 6:** su coste es la cuota de la semana, que bloquea toda fila de un modelo durante días. En r1 la tabla se rehízo entera a Opus con Fable al 100 % (`decisions.md:14`), y la P1 de correctivo-gen esperó 6 h 08 el reinicio de Fable para su review (de las 14:57:06Z a las 21:05Z del 12-21, `events.jsonl` de ese run).
- **Fuentes:** investigación §4.4, §5, §7 y §8; r1 B7, M7 (en parte) y propuesta 10; r0 n.º5.
- **Coste:**
  - r1 aprobó 9 filas Fable con el medidor de Fable al 43 % (`decisions.md:3`, `:9`). Llegó al 100 % antes de que corriera ninguna (`:14`): el gasto vino de tres chats fuera del run (investigación §2).
  - La tabla se revisó primero, a mano y desde otro chat: toda fila Fable a Opus (00:03:56Z del 12-19, `decisions.md:14`). El coordinador la escribió en el brief a las 00:04:05Z («Table revision of 2026-12-19», `brief.md:221`) y se la mandó a la sesión de P1 con `SendMessage` a las 00:04:10.757Z (transcript del coordinador; la fila de `events.jsonl:21` es de las 00:04:17Z). La app contestó a las 00:04:13Z que la dejaba en cola («Message queued»): «that session is holding it (a turn is in progress there…)». El turno de P1 corría desde las 00:03:08Z, con la respuesta (a), y el mensaje entró a las 00:46:56Z, justo tras su fin de turno de las 00:46:53Z (transcript de la sesión, `bf0d83cd`). Entretanto la sesión lanzó su Critic en Fable tres veces, y el límite rechazó las tres: dos por `claude -p` (00:42:07Z y 00:42:51Z, a 0 USD) y una por el Agent tool con `fable` (00:43:34Z). Terminó su turno con `question`, y la cuarta ronda, ya en Opus max, salió a las 00:47:34Z (`decisions.md:16`). Costó 0 USD y 5 min 27 s (00:42:07Z → 00:47:34Z).
  - correctivo-gen estimó un 60–135 % del medidor de Fable; con las tasas medidas sale un 40–65 % (§3.5).
- **Hoy:**
  - **Un run de 0.6.0 lanzado hoy corre en los modelos de antes.** Opus 5.6 y Sonnet 5.6 salieron el 2026-12-21, y `event/SKILL.md:259` arranca cada implementador con un id fijo, `claude-opus-5-5` o `claude-sonnet-5-5`, también desde un chat en 5.6.
    - **Sus subagentes heredan la versión.** Un alias de la misma familia que la sesión que lo lanza corre en la versión de esa sesión; uno de otra familia, en la que da hoy el alias (`code.claude.com/docs/en/sub-agents`, «Which version a model alias selects»). Visto el 12-21 con Claude Code 2.1.354: `opus` dio `claude-opus-5-5` desde una sesión en 5.5 y `claude-opus-5-6` desde una en 5.6 (`305c46b9`, `5d53d059`; `correctivo-gen/decisions.md:23`), y entre familias, desde Opus 5.5, `sonnet` dio `claude-sonnet-5-6`, y desde Sonnet 5.5, `opus` dio `claude-opus-5-6` (tres pruebas con `claude -p`, `modelUsage`).
    - Así, una parte Opus con reviewer Opus va entera en 5.5, que en `high` cuesta más y puntúa menos que 5.6 (Datos clave). Y donde el alias es de otra familia, un reviewer `sonnet` bajo un implementador Opus, por ejemplo, corre en 5.6 aunque la tabla y `models.md:48` («has run the version listed above») digan 5.5. Lo mismo una ronda por `claude -p` con un alias, que no hereda de ninguna sesión.
  - `models.md:33`: el esfuerzo es «lo que pide el trabajo», sin un punto de partida por modelo.
  - `models.md:60`: «low 0.5, medium 1, high 1.5, xhigh 2, max 3», igual para todos los modelos; Fable pesa 4 y Opus 2 (`:59`).
  - La propuesta lee `get_session`, no `get_usage` (`run/SKILL.md:163`).
  - Los «tokens» de `reviewer_usage` se presentan como gasto (`implementer.md:67`, `:185`; `state.mjs:95-98`; `templates/report.md:148`).
- **Datos clave** (públicos, leídos el 2026-12-21; copiados de la investigación, §7 y §8). Cada celda es USD por tarea · puntos:

  | | low | medium | high | xhigh | max |
  |---|---|---|---|---|---|
  | Opus 5.6, AA | 1,417 · 58,7 | 1,577 · 58,9 | 2,122 · 61,2 | 3,350 · 62,0 | 11,371 · 64,8 |
  | Opus 5.6, FC | 1,2771 · 56,2 | 1,3481 · 56,0 | 1,8224 · 55,7 | 3,115 · 57,6 | 12,6821 · 56,0 |
  | Opus 5.6, CB | 2,27 · 58,9 | 2,56 · 58,6 | 3,25 · 61,0 | 4,62 · 60,9 | 15,62 · 63,9 |
  | Sonnet 5.6, AA | 0,553 · 45,9 | 0,730 · 49,1 | 1,404 · 54,2 | 2,795 · 57,4 | 7,818 · 59,1 |
  | Sonnet 5.6, FC | 0,4775 · 42,1 | 0,5896 · 46,6 | 0,9597 · 49,5 | 1,6076 · 52,1 | 3,7906 · 52,0 |
  | Sonnet 5.6, CB | 0,72 · 48,5 | 0,92 · 51,1 | 1,57 · 53,7 | 2,57 · 57,0 | 6,24 · 58,9 |
  | Fable 5.2, AA | 3,740 · 50,6 | 4,612 · 53,5 | 11,003 · 58,1 | 18,260 · 59,0 | 32,630 · 61,6 |
  | Fable 5.2, FC | 2,0982 · 35,3 | 2,4824 · 38,8 | 6,7214 · 46,2 | 14,1875 · 50,2 | 44,703 · 48,2 |
  | Fable 5.2, CB | 4,26 · 53,4 | 5,01 · 54,2 | 10,51 · 56,5 | 17,84 · 58,8 | 48,11 · 61,3 |
  | Fable 5.2, BH | 24,32 · 41 | 26,55 · 41,5 | 46,67 · 43 | 61,01 · 49 | 139,65 · 58 |

  - **De dónde:** AA, Artificial Analysis v5.1 (`artificialanalysis.ai/models/claude-opus-5-6` y la página de cada modelo). FC, FrontierCode 2.0, código en Claude Code, en % (gráfico de `anthropic.com/claude-opus-5-6-and-sonnet-5-6`; lo publica Anthropic). CB, CursorBench 4.1 (`cursor.com/evals`). BH, Bug Hunt Bench, bugs arreglados de 105 (`github.com/phuryn/bug-hunt-bench`), sin filas de 5.6.
  - **Opus 5.6 sustituye a Opus 5.5 en todo papel.** En `medium` cuesta 0,38, 0,56 y 0,66 de lo que costaba Opus 5.5 en `high`, y puntúa más en AA, FC y CB (Opus 5.5 `high`, histórico: 4,167 · 47,6; 2,423 · 36,3; 3,87 · 54,5). El precio por token no cambia: 4/20 USD por millón, y 2/10 en Sonnet (*Pricing* de Anthropic).
  - **En Opus 5.6 el esfuerzo compra poco.** De `medium` a `high`, 1,32 veces el coste por +2,3, −0,3 y +2,4 puntos (AA, FC, CB); de `high` a `xhigh`, 1,6 veces por +0,8, +1,9 y −0,1.
  - **El modelo pesa más que el esfuerzo.** Opus 5.6 en `low` puntúa más que Sonnet 5.6 en `xhigh` en las tres. En `medium` cuesta 0,56, 0,84 y 1,00 de ese Sonnet: una fila Sonnet por encima de `high` no tiene caso.
  - **Fable 5.2 puntúa menos que Opus 5.6** al mismo esfuerzo, en los cinco niveles de las tres, y en `high` cuesta unas 4 veces más.
  - **Anthropic, página *Effort*:** Opus 5.6 y Sonnet 5.6, «Start with `medium`, the default»; Fable 5.2, «Start with `high`». Un nivel no da el mismo pensamiento que en 5.5, y pide volver a probarlo.
  - **CodeRabbit**, revisión de código (`coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review`; un proveedor, sin tamaño de muestra ni coste). Problemas conocidos que encuentra, de `low` a `xhigh`: Opus 5.6, 73,0 / 73,8 / 75,5 / 74,3 %; Sonnet 5.6, 70,3 / 70,3 / 70,3 / 71,6 %. En `high`, la precisión de Opus 5.6 es del 38,5 %, con 20,3 comentarios por PR; la de Opus 5.5 era del 54,7 %, con 12,3 (un acierto que no está en su lista cuenta en contra). Cada hallazgo falso cuesta una refutación o una ronda: el prompt del reviewer pesa más que su esfuerzo.
  - **Runs de baton**, todos con Opus 5.5, histórico: xhigh/high en reviews, 1,29× en partes L y 1,53× en partes M; en 16 partes con review Opus xhigh y Critic (12 de MSG y 4 del run de 0.6), la ronda 1 del Critic halló P0–P2 en 6, todas de MSG.
  - **Cuota** (una cuenta y una semana, con Opus 5.5; confianza baja): ~29,5 USD de Opus por punto del medidor de todos los modelos y ~6,2 USD de Fable por punto del suyo; Fable llena el de todos ~2,4× más rápido por dólar; el medidor se reinició sin explicación hacia las 13:00Z del 12-18.
- **Cambio:**
  - (a) **0.6.1**, los ids, los nombres y las fechas de 5.6:
    - los sitios que actúan o que lee la persona: `event/SKILL.md:259` (los ids de arranque); `models.md:42`, `:48` (la lista; y que `fable` dio Fable 5.1 en `fase4a-fix`, que queda como historia: hoy da 5.2) y `:59` (nombres y fecha de los precios); `run/SKILL.md:220`; `usage.mjs:31` y `:214` (la fecha); `templates/report.md:138-144`;
    - los ejemplos, para que no enseñen un id viejo: `models.md:49`, `implementer.md:74`, `agents/reviewer.md:56`, `run/SKILL.md:64`, `templates/state.json` y `templates/state-reopened.example.json`. Las pruebas se quedan con sus ids de 5.5, y `usage.test.mjs` gana el precio de 5.6;
    - `README.md:28` gana la versión mínima, Claude Code 2.1.354. La razón, medida el 2026-12-21 con 2.1.341: `opus` y `sonnet` por `claude -p` aún daban los 5.5, así que un alias de otra familia que la de su sesión correría en 5.5 con la tabla en 5.6;
    - `models.md:42` y `:48` ganan la regla de la herencia (Hoy), y recomiendan un chat en la misma versión que los ids: cambiar a otra versión el modelo de una sesión también puede preguntar a la persona (punto 2);
    - ningún script rechaza ni cobra mal un id de 5.6: `messageCost` casa por familia y da el precio de lista, `cli-review.mjs` acepta la ronda (los dos, ejecutados aquí) y `state.mjs:263-271` solo pide un texto;
    - de paso, la lectura de caché de Haiku 5.5: `usage.mjs:44` y `:46` ponen 0,005 y 0,025, su propia estimación (`:33-35`), y *Pricing* da 0,01 y 0,05. La misma estimación está en la fila genérica de Fable y Mythos (`:39-40`, 0,5): *Pricing* da 0,25 a la versión 5.1, que gana su fila, y 1 a la 5. Solo toca a transcripts viejos.
  - (b) **0.7**, las reglas de la tabla:
    - `models.md:33` gana un punto de partida por modelo, con una frase que la investigación guarda y no se puede perder (`:330`): **el punto de partida es donde empieza el razonamiento, no un valor que la tabla copie: la fila sale de leer la parte.** Así queda con D-97, que sigue en pie y lo dirá la entrada de decisión nueva: D-97 quitó los valores escritos por tipo de parte (`DECISIONS.md:1115`), y esto solo dice desde dónde se razona con cada modelo. Una fila igual a su punto de partida necesita la misma razón que cualquier otra, una que nombre el trabajo de esa parte. `models.md:21` («never from its kind alone») se queda y remite a esa frase; `README.md:214`, que llama a los valores de 0.4 pruebas y «not where a row starts», la gana también. Dónde empieza cada modelo:
      - Opus 5.6 en `medium` en todo papel; en `high` si el riesgo de la parte está en comprobarla, su aceptación es sutil o un error pierde datos; en `xhigh` solo con una razón que diga qué no vería `high`; `low` vale para una parte prescrita y corta. En el ejemplo de `run/SKILL.md`, la parte C, en `xhigh` por perder datos, baja a `high` (`:214`), y con ella la fila «Closing» (`:216`); las cifras de «Weight» y de «Differs from» (`:218`, `:219`) se rehacen con los factores nuevos. El chat del ejemplo pasa a Opus 5.6 en `medium`, su punto de partida (`:220`), y así la nota aún enseña la regla del primer turno (`:217`): el primer turno de C correrá en `medium` y los siguientes en `high`, escrito con el orden de 2 (a), relanzar primero;
      - Sonnet 5.6 en `medium` para trabajo prescrito y en `high` si no, nunca por encima; Haiku 5.5 en `medium`;
      - Fable 5.2 en `high`, o en `medium` si su medidor va corto, solo como Critic o donde lo pida la persona. `max` nunca por defecto: viene de la persona o de una subida.
    - El modelo de cada papel, con la fuerza de su prueba. Tampoco es la fila, sino desde dónde se razona:

      | Papel | Dónde empieza el razonamiento | Prueba |
      |---|---|---|
      | Implementador | Opus 5.6 `medium`; Sonnet 5.6 en partes prescritas con un gate | fuerte en coste, buena en calidad |
      | Reviewer | Opus 5.6 `medium`, `high` si el riesgo está en comprobar; Sonnet 5.6, candidato en partes rutinarias | media: solo CodeRabbit |
      | Critic | Fable 5.2 `medium` o `high`, por ser otro modelo; sin cuota de Fable, Opus 5.6 `high` | débil: nadie ha medido la pareja |
      | Review final | Opus 5.6 `high` | débil: sin prueba directa |
      | Coordinador | Opus 5.6 | solo juicio |

    - `models.md:78-83`, el orden de una subida. El paso 1, una comprobación que pruebe el criterio, se queda. Los otros dos, con las filas y los factores nuevos (abajo), van por modelo, y ninguna subida lleva a una fila más cara y más floja que la siguiente:
      - Sonnet 5.6: `medium` → `high` (1,5) → Opus 5.6 `medium` (2,28). Se salta `xhigh` (2,7), que cuesta más que ese Opus y puntúa menos en AA, FC y CB;
      - Opus 5.6: `medium` → `high` (3) → un segundo lector en otro modelo, o partir la parte → `xhigh` (4,8), con su razón. Desde `low` se va a `high`: `medium` cambia +0,2, −0,2 y −0,3 puntos;
      - Fable 5.2 no sube de esfuerzo: pasa a Opus 5.6 `high` (3), que cuesta menos que Fable `low` (4,68) y puntúa más que Fable hasta `xhigh` en las tres. Un Critic pierde así el otro modelo, y la propuesta lo dice. Nada sube a Fable: se va «Opus xhigh → Fable high»;
      - Haiku 5.5: hasta `xhigh` (0,56 en partes M o L), y después Sonnet 5.6 `medium` (0,86), no `max` (0,94);
      - `max`, solo con la palabra de la persona.

      `event/SKILL.md:159` repite el orden de hoy («one level more of effort, then the next model with less effort»), y cambia con él; `:170` solo remite a `models.md`.
    - `models.md:54-66`, razones de coste por modelo frente a `high`, con una sola regla: la media geométrica de las fuentes que tienen el modelo, y † cuando la más alta pasa de 1,25 veces la más baja. Los runs de baton van primero si midieron ese mismo modelo; solo midieron Opus 5.5, así que hoy ninguna celda sale de ellos. Sustituye a la regla de Bug Hunt primero, porque AA, FC y CB dan ya el coste por esfuerzo de los tres modelos.

      | | low | medium | high | xhigh | max | Fuentes |
      |---|---|---|---|---|---|---|
      | Opus 5.6 | 0,69 | 0,76 | 1 | 1,6 | 5,6 † | AA, FC, CB |
      | Sonnet 5.6 | 0,45 † | 0,57 | 1 | 1,8 | 4,4 † | AA, FC, CB |
      | Fable 5.2 | 0,39 † | 0,45 † | 1 | 1,7 † | 4,1 † | AA, FC, CB, BH |
      | Haiku 5.5 | 0,35 | 0,65 | 1 | 1,5 | 2,5 | la v1 de la investigación (§5), sin cambio |

    - `models.md:59`, los pesos: Sonnet 1, Opus 2, Fable 8; Haiku, como hoy. En `high`, Opus 5.6 cuesta 1,81 veces Sonnet 5.6 (1,51–2,07), y Fable 5.2, 3,95 veces Opus 5.6 (3,23–5,19), en media geométrica de AA, FC y CB. Cierra la duda de si Fable pesa 4 o 5, que era frente a Opus 5.5.
    - El factor de una fila pasa a ser modelo × razón × 1,5, para que `high` siga valiendo 1,5. De `low` a `max`: Sonnet 0,68 / 0,86 / 1,5 / 2,7 / 6,6; Opus 2,07 / 2,28 / 3 / 4,8 / 16,8; Fable 4,68 / 5,4 / 12 / 20,4 / 49,2.
    - Eso cambia qué fila de un FIX cabe sin preguntar (D-97, `event/SKILL.md:385-386`):
      - ya no caben Sonnet `xhigh` bajo un Opus `medium` aprobado, Sonnet `max` bajo Opus `high` o `xhigh` ni bajo Fable `medium`, Opus `max` bajo Fable `high`, ni Haiku `max` (partes M o L) bajo Sonnet `medium`;
      - ahora caben Sonnet `high` bajo Opus `low` y Opus `high` bajo Fable `low`;
      - el ejemplo de `:386` acaba igual, en Opus `medium` y con pregunta, pero sus cifras y las de `models.md:64` cambian. El orden de modelos de `:385` (Opus < Fable) se queda: es de gasto, no de calidad.
    - **Un modelo nuevo sin datos**, como 5.6, que salió a mitad de este backlog:
      - esfuerzo: el que el proveedor da por defecto al nuevo, no el de la fila anterior. Seguir en `high` habría costado 1,32 veces `medium` por casi nada (arriba);
      - razones y peso: los de la fila anterior de su familia, con † en todas las celdas, hasta que una fuente dé coste por esfuerzo. Con 5.6 fueron horas. Heredar la fila de Opus 5.5 que tenía este backlog antes de 5.6 (0,37 / 0,70 / 1 / 1,4 / 2,6) habría quedado cerca en `medium` y `xhigh`, y lejos en `low` y `max`;
      - ids: un id fijo no se queda por detrás de la versión actual de su familia, porque los subagentes de esa sesión heredan la suya.
    - `models.md:29` (la evidencia 15) no dice con qué esfuerzo corrió su Critic en Fable 5.2: el cambio añade que fue `high` (investigación, `:27`), y lo deja como caso de segundo lector en otro modelo, no de más esfuerzo.
    - `run/SKILL.md:163`: `get_usage` en el lote 2 (y en la lista de herramientas de `:32`, donde no está) y una línea de cuota bajo la tabla. Una fila Fable con el medidor de Fable por encima del ~40 % propone una fila de reserva en el mismo sí. Es el umbral de la propuesta 10 del retro (`retro-r1-kit-ia.md:295`); el ~60 % de la investigación no habría saltado en r1, que aprobó sus 9 filas al 43 %. En `event/SKILL.md:76`, `get_usage` en cada cambio de parte, con una fila `obs: usage`, y una fila Fable pregunta antes de arrancar con Fable al 100 %.
    - `implementer.md`: antes de cada ronda en Fable o en un modelo exacto, vaya por `claude -p` o por el Agent tool (punto 10 c), la sesión vuelve a leer en el brief la fila de la parte y la revisión de la tabla, si la hay, y el coordinador que cambia una fila a mitad de run edita también su línea, como ya hace con un FIX (`event/SKILL.md:386`). En r1 la revisión estaba en el brief, en una sección aparte (`brief.md:221`), y la línea **Critic** de P1 seguía en Fable (`:110`). El mensaje del coordinador salió a tiempo, pero no llega a una sesión a mitad de turno, y esperó en cola 42 min (Coste). La pregunta de arriba no lo cubre: mira el arranque de la parte, no los Critic que la sesión lanza después. Es una guarda barata, no una prioridad: lo medido fue 0 USD y 5 min 27 s.
    - **Los prompts, para cómo trabaja Opus 5.6** (investigación, §8.5, de la guía de Anthropic; nadie lo ha medido en baton):
      - `agents/reviewer.md`: un P1 o un P2 dice qué entrada o estado lo dispara y cómo lo comprobó el reviewer. Una sospecha sin comprobar va en una línea aparte, «Not checked», y no cuenta para el veredicto. Responde a la precisión del 38,5 % de CodeRabbit;
      - `prompts/implementer.md`: el aviso de otro agente es un dato que se pesa frente al plan y al brief, no una regla que pare el trabajo; y el bloque de resultado va entero aunque la prosa sea corta. De los comandos largos ya se ocupa la regla 9 (punto 8 a).
    - Las docs de `reviewer_usage`, en los tres archivos de la lista de «Hoy», y la entrada de decisión nueva.
  - (c) **0.7**, o 0.8 si no tiene sitio (investigación):
    - `prompts/model-data.md`, fechado: por modelo, su id, su alias, su precio y sus razones con la fuente de cada una, y un aviso a los 45 días. Los sitios de (a) que actúan remiten a él, y una prueba coteja con él los precios de `usage.mjs`: un modelo nuevo es una edición en un sitio, con las celdas † de (b) mientras no haya datos. Una línea `Model:` con un id que no está en el archivo (`event/SKILL.md:149` ya la lee) avisa de que toca hacerla;
    - `usage.mjs`: un registro por ronda y un modo `calibrate` que escribe en `.baton/usage-calibration.jsonl`. No antes del 2027-01-03: hasta ese día Anthropic da hasta el doble de límites de uso (`anthropic.com/claude-opus-5-6-and-sonnet-5-6`), y la medida engañaría;
    - `findings.mjs log`: modelo y esfuerzo en cada hallazgo, y la métrica de escapes;
    - la prueba de reviews pareadas en `docs/probes/0.7-effort.md`, Fable 5.2 frente a Opus 5.6: unos 120 USD de Opus y 100 de Fable, estimados con 5.5, para una semana con cuota de sobra.
- **Lo que sigue incierto:**
  - ningún implementador, reviewer ni Critic de un run de baton ha corrido en 5.6; solo el coordinador de correctivo-gen, desde las 20:30Z del 12-21. En Opus 5.5 los runs midieron 1,29–1,53 para `xhigh`, y estas mismas fuentes dan 1,57–2,14;
  - las celdas †, sobre todo `max`, donde las fuentes difieren 1,4 veces o más en los tres modelos;
  - la calidad de una review en 5.6 descansa solo en CodeRabbit, y que el Critic gane por ser otro modelo es un argumento, no una medida;
  - las constantes de cuota: son de Opus 5.5, y no hay nada publicado sobre cuánto cuenta 5.6;
  - Haiku, sin datos de baton; y Bug Hunt, que entrará en la media de 5.6 cuando publique sus filas.
- **Verificar:**
  - (a) `git grep` de `opus-5-5`, `sonnet-5-5`, «Opus 5.5» y «Sonnet 5.5» solo da pruebas, sondas e historia; en el próximo run, `get_session` de cada sesión y la línea `Model:` de cada review dan la versión de la tabla;
  - (b) una propuesta del laboratorio muestra la línea de cuota y las razones nuevas, y dos partes del mismo tipo con trabajo distinto salen con filas distintas, cada una con la suya; un FIX en Sonnet `xhigh` bajo un Opus `medium` aprobado pregunta; y la subida de una parte en Sonnet `high` propone Opus `medium`;
  - (c) la prueba pareada, y una prueba que falla si un precio de `usage.mjs` no es el del archivo.

### 5. Archivar: hecho, anotado y comprobado por el script · **0.6.1** · S–M

- **Fuentes:** r1 M3 y propuesta 7; el run de 0.6 (`0.6-app-results.md:33`, `:52`; `plan-0-6-es/decisions.md`, 22:25:17Z, 07:13:46Z y 07:19:31Z). 2 runs con press.
- **Coste:**
  - Una press en cada uno: en r1, la persona pidió el archivo a las 11:33 (`events.jsonl:87`); en el run de 0.6, «has archivado tus subsesiones?».
  - El informe de r1 sigue diciendo que se archiven P4–P6 a mano (`report.md:149`).
  - La anotación no prueba el archivo: r1 escribió «P3's session archived» a las 12:51:28Z (`events.jsonl:37`), antes de llamar a `archive_session` a las 12:51:44Z (volvió archivada a las 12:51:53Z; transcript del coordinador).
- **Hoy:**
  - Las reglas existen (`event/SKILL.md:188`, `:190`, `:192`, `:198`; `status/SKILL.md:67-71`), pero el script no comprueba nada, y el coordinador de r1 no las tuvo nunca delante (punto 0).
  - Una sesión «in use» no se reintenta hasta un cierre en el turno de la persona (`event/SKILL.md:201`). Si eso cambia, y cómo, espera a la prueba de 16 (b).
- **Cambio:**
  - La lista del script:
    - `state.mjs` imprime «due for archiving, not archived: …» tras cada `apply` y en el cierre, según `event/SKILL.md:190`. No rechaza `closedAt`: eso bloquearía cierres legítimos. Sin campo nuevo, y ninguna prueba cambia (64 de 64 en una copia que lo imprime).
    - Lo enseñan `run/SKILL.md:71` (lo que imprime STATE), `event/SKILL.md:194` y `status/SKILL.md:67`: una sesión de la lista que ese evento no ha archivado va en las escrituras del siguiente que no sea un despertar silencioso (`:44`), y en el cierre, antes de la línea. La que se archiva en ese mismo mensaje aún sale, porque su `archived` va en el STATE siguiente (`:198`).
    - La lista va por sesión, según la última parte que la tiene, no por parte. Si no, la sesión de la parte 1 del run de 0.6, que llevó por mensaje las partes siguientes, saldría como pendiente en cuanto empezó la parte 2.
    - Deja fuera de la lista:
      - una sesión trabajando (`:198`);
      - la sesión de la última parte, solo hasta el cierre, que ya la guarda para la review final y la entrega (`:198`);
      - también hasta el cierre, la de la última parte del plan aprobado cuando detrás solo hay partes FIX o de una hoja añadida (las que llevan `added`, `state.mjs:1780`). Es la que excluyen los «salvo la de P8» de r1 y «salvo la de P7» de r0 (los dos en `state.authority.delegated`): sin esto, r1 habría dado P8 por pendiente desde que arrancó FIX-1 (21:43:47Z del 12-20) hasta el cierre (11:11:45Z del 12-21), 13 h 28 min contra la palabra de la persona. Cuesta una sesión de 0,5 a 1 GB viva hasta el cierre. `event/SKILL.md:190` sigue permitiendo archivarla antes: la lista solo deja de pedirlo;
        - no hace falta una marca nueva: ninguna se guardó para siempre (r0 archivó P7 en el cierre, 12-18T12:47:47Z, y la persona de r1 pidió archivar P8 a las 11:33), así que un «salvo» vale hasta el cierre, salvo que ella diga otra cosa. Una marca permanente dejaría P8 fuera de la lista del cierre, y la press de r1 seguiría;
      - una sesión abierta por adelantado cuya parte no ha empezado (`:198`, D-92);
      - una sesión que tiene una parte posterior, enviada a ella por el paso 3 de D-81: vence con esa parte (`:198`);
      - una sesión que hace una entrega parcial (un hook `deliver` con `by: session`), hasta que llega el resultado de esa entrega (`:191`);
      - antes del cierre, todas en un run `per-plan` o v1 (`:188`);
      - las que llevan 3 negativas (`archiveTries`, `:203`) o están en `archiveInUse` (`:201`);
      - todas, en un run con `archiveSessions` false (`:206`).
    - Esto estrecha la propuesta 7 del retro, que pedía rechazar `closedAt`.
    - Límite: la lista se fía de lo que el coordinador anota, y r1 anotó un archivo antes de pedirlo (Coste).
  - Lo que dicen D-100, `README.md:486` y `0.6-app-results.md:52` de la causa de «live work» y de la primera llamada lo corrige la entrada de decisión nueva del punto 16 (a).
- **Verificar:**
  - pruebas de `state.mjs`: la lista y cada exclusión (sesión trabajando, última parte, última parte del plan con un FIX o una hoja detrás, abierta por adelantado, tenida por una parte posterior, con una entrega parcial sin resultado, `per-plan` y v1, `archiveTries`, `archiveInUse`, `archiveSessions` false);
  - el caso del run de 0.6, una sesión con las partes 1 a 5, no sale como pendiente hasta el cierre; el de r1, P8 con FIX-1 y FIX-2 detrás, tampoco, y en el cierre sale;
  - cero presses por archivar en el próximo run.

### 6. Skills de reviewer por ruta · **0.7** · M

- **Fuentes:** r1 A4 y propuesta 4. 1 run.
- **Coste:** FIX-2 (2 h 45, 17,28 USD en rondas, 4 mensajes de la persona). La parte de baton es pequeña: con los skills como estaban, tampoco se habría visto (retro A4).
- **Hoy:** `run/SKILL.md:169` (§2, A4). Nada elige skills por los archivos que toca una parte.
- **Cambio:** `repos[].reviewSkillsByPath` en el perfil (`templates/baton.json`, `skills/setup/detect.md`), una lista de globs con sus skills. La propuesta los añade (`run/SKILL.md:169`) a las filas cuyos archivos, del plan o del análisis, casan con un glob. Un archivo que la parte toca sin que el plan lo nombre no añade ninguno.
- **Verificar:** una propuesta del laboratorio con una parte que toca `Templates/**`.

### 7. Un informe fiel en cada entrega y reentrega · **0.7** · M

- **Fuentes:** r1 M4, B2 y propuesta 8; post-elicitation F11. 2 runs.
- **Por qué 0.7:** el retro llama a la propuesta 8 «bug de 0.6» (`retro-r1-kit-ia.md:293`), pero el arreglo es un script nuevo que rehace cuatro secciones del informe, de tamaño M. Los lapsos de r1 no piden un punto de 0.6.1: incumplen reglas que ya existen, rehacer el informe en cada reentrega (`deliver.md:29`) y no escribirlo en segundo plano (`event/SKILL.md:15`).
- **Coste:** lo que la persona lee al final es falso en parte. En r1: `report.md:9`, `:149`, `:268-286`, y dos mensajes de la persona fuera de `presses`. En post-elicitation, tres rondas NO salen como OK. Sin press.
- **Hoy:** la cabecera, «Cost», «What needed you» y «Observations» se escriben a mano. `deliver.md:29` pide rehacer el informe entero en cada reentrega; r1 no lo hizo, y además lo escribió en segundo plano (contra `event/SKILL.md:15`).
- **Cambio:**
  - Un `scripts/report.mjs`, o un modo de un script que ya exista, que rehaga esas secciones desde el estado, `events.jsonl` y `usage.mjs`, en primer plano, en cada entrega. `deliver.md:29` y `:68` mandan correrlo en lugar de escribirlas; lo que solo da la app (`get_usage` y los títulos de los chats) se lo pasa el coordinador como argumentos, y el resto del informe sigue a mano.
  - `presses`, cotejado con los mensajes de la persona en el transcript del coordinador.
- **Verificar:** en el laboratorio, tras una reapertura y su reentrega, el FIX aparece en «Cost» y la cabecera está al día.

### 8. Turnos que terminan con el trabajo de la parte aún corriendo · **0.6.1** (a) S · **0.7** (b) S

- **Fuentes:** r0 P2 (`decisions.md:23-49`), fuera del retro. 1 run.
- **Coste:**
  - 27 turnos del coordinador para nada en 78 minutos.
  - Sin `wake-cap` (con nombre en r0, `settled.md:13`), la retención de 9 no habría parado estos despertares: en un despertar silencioso «`hold` holds nothing», porque no se envía nada (`event/SKILL.md:46`). Habría parado el primer envío después del despertar 9, el replan de las 18:19:15Z, en el despertar 28 (`events.jsonl:54`), y ahí habría pedido una press.
- **Hoy:** es sobre todo un lapso.
  - La regla 9 ya lo prohíbe: un comando largo puede correr en segundo plano, pero el turno lo espera en primer plano (`implementer.md:30`). Solo nombra el `Monitor` para un reviewer o un Critic (`:31`), y la sesión lo usó para sus lotes y mutaciones.
  - El coordinador trató esos fines de turno como despertares silenciosos, un caso que `event/SKILL.md:40-42` no lista (solo `done`, `reviewing` y `waiting-start`). Por la skill iban al paso 1, y allí `:119` manda a la sesión «end your turn with the baton-result block…» cuando no hay resultado, y escala la segunda vez seguida.
- **Cambio:**
  - (a) **0.6.1**, el lado de la sesión: `implementer.md:30` nombra el `Monitor`: tampoco sobre lotes, mutaciones ni gates de la parte. Es todo el cambio de la regla, y hace cumplir lo que la regla 9 ya manda.
  - (b) **0.7**, el lado del coordinador: `event/SKILL.md:40-42` lista un fin de turno sin bloque mientras la sesión sigue trabajando como un despertar silencioso, con límite. Sin él escondería una sesión que se ha parado de verdad: una ruta silenciosa no lee nada (`:44-46`), el vigilante solo corre en otros eventos y con la palabra de la persona (`:99`), y D-75 no programa ningún despertar de respaldo. El límite sigue la regla de los ARRANQUE de MSG (r0 `ARRANQUE-r0-kit-ia.md:50`, «Las colas largas»; r1 `ARRANQUE-r1-kit-ia.md:61`, «Las esperas largas»: «si lo termina, mándale "sigue, en primer plano" y anótalo»):
    - silencioso solo mientras el fin de turno dice que su propio `Monitor` sigue corriendo;
    - como mucho N veces seguidas o X minutos, cifras que fija 0.7. La cuenta va en un campo de la parte que imprime STATE, porque una ruta silenciosa no lee nada más (`:44-46`);
    - después, un mensaje, «sigue, en primer plano», con su fila en `decisions.md`;
    - y desde ahí, `:119`.
    - **Por qué 0.7:** es una ruta nueva. Nombrar el caso como paso 1, que es lo que la skill manda hoy, no sirve: `:119` escalaría en el segundo fin de turno sin bloque.
    - Coste en r0 P2 de cada opción:
      - con (a), si la sesión la cumple: ningún fin de turno mientras corren sus lotes, y ningún despertar por ellos;
      - con la skill de hoy (paso 1 y `:119`): el mensaje a la sesión en el primer fin de turno, que llegó a las 16:24:13Z del 12-15, y el escalado en el segundo, a las 16:24:50Z, 37 s después (transcript del coordinador; las filas `decisions.md:23-24` son de las 16:24:45Z y 16:24:59Z): una press, y el run esperando a la persona;
      - con (b): N despertares silenciosos, un mensaje y, si la sesión vuelve a terminar sin bloque, `:119`. Sin límite sería lo que hizo r0: 27 turnos del coordinador para nada en 78 minutos (Coste).
- **Verificar:**
  - (a) en el próximo run, ningún fin de turno sin bloque mientras corre un `Monitor` de la sesión: ninguna fila «progress turn without a block»;
  - (b) en el laboratorio, un fin de turno sin bloque con un `Monitor` de la sesión corriendo no se contesta ni escala hasta el límite; y un caso en que la sesión se para tras un fin de turno sin bloque: el límite lleva al mensaje y después a `:119`, no a un silencio.

### 9. Una ronda más de Critic, sin replan · **0.7** · S

- **Fuentes:** r1 M1 y propuesta 5. 1 run; r0 P2, solo para (b). Con un run detrás es de los últimos por coste; conserva el número para no mover las referencias.
- **Coste:**
  - r1: un `done` rechazado y un replan ficticio que da 3 rondas cuando se concedió una (`decisions.md:30-31`).
  - r0 P2 no es un segundo caso: es un lapso. Tras un replan el límite se dobla (`event/SKILL.md:143`, «again after a replan»; `state.mjs:1392`, `criticSets`), así que era de 6 y la parte llevaba 4: el `done` habría pasado sin tocar nada. El coordinador lo leyó como 3 (`decisions.md:64`, contra su propia fila `:50`), pidió permiso a la persona y subió el límite global a 4 para esa escritura (`:66`, `:70`). Una press de más, la de las 09:58:19Z.
  - Coste que este punto no cubre: en r0, P2 agotó sus rondas de review después del replan y cada ronda extra pasó por la persona. Fueron seis respuestas, la de la reescritura y cinco de rondas extra (`state.json`, `presses`, de las 16:11:30Z del 12-15 a las 09:58:19Z del 12-16; el informe cuenta 5, `report.md:98`), y una espera de noche de 22:16:01Z a 08:02:46Z, unas 9 h 47 (`decisions.md:56-57`). Tras un replan, las rondas agotadas van a la persona por diseño (`supervisor.md:85`), salvo que la persona haya delegado `spending`, que r0 no delegó (`settled.md`); es la dificultad de la parte, no un fallo de baton, salvo la última, que nació de ese límite mal leído.
- **Por qué 0.7:** es un campo nuevo del estado y una ruta nueva. 0.6 no la prometió: `supervisor.md:12` cuenta las rondas que abre un Critic aparte, hasta `criticRoundLimit`, y `:28` no las nombra.
- **Hoy:**
  - `spending` cubre «more review rounds than the profile» (`supervisor.md:28`).
  - Las rondas que abre un Critic cuentan aparte, hasta `criticRoundLimit` (`:12`).
  - `state.mjs:1392-1393` solo pasa de ese límite con un replan (`supervisor.md:13`).
- **Cambio:**
  - (b) Para que nadie calcule el límite: cuando un `apply` toca una parte con fila de Critic, su salida dice cuántas rondas ha abierto y el límite en vigor, con su cuenta («4 de 6: 3 × 2, replanificada»). El check 4 (`event/SKILL.md:143`) remite a esa cifra.
  - (a) `extraCriticRounds` por parte en `state.mjs`, que se suma al límite y se escribe con la fila que lo concede (la palabra de la persona o `spending`). `supervisor.md:12` y `:28` dicen que ese es el camino.
  - Lo escribe el coordinador en `parts` (`run/SKILL.md:100`) al conceder la ronda, y lo leen el `blocked` por rondas agotadas (`event/SKILL.md:169`), el check 4 (`:143`) y el `done` (`:151`; `run/SKILL.md:82`).
  - La sesión lo sabe por el mensaje que le concede la ronda, y sus límites tienen que admitirlo (`implementer.md:60`, `:61` y `:64`): hoy pararía en `criticRoundLimit`.
  - Es opcional: sin él, todo sigue igual y ninguna prueba de hoy cambia.
- **Verificar:** pruebas de `state.mjs`.

### 10. Las rondas por `claude -p` y sus gates · **0.6.1** (a) S · **0.7** (b) prueba, (c) S–M, (d) S

- **Fuentes:** r1 M6 y propuesta 9; los `.json` de las rondas de r1 (`C:/MSG/.baton/runs/r1-kit-ia/{review,critic}-*.json`, `permission_denials`), sus transcripts y los comandos con que las lanzaron las sesiones; `https://code.claude.com/docs/en/permissions` (leída el 2026-12-21). 1 run.
- **Coste:**
  - De 24 archivos, 22 son rondas completas (los otros dos, Critics de P1 rechazados a 0 USD). Las 22 tuvieron denegaciones, de 2 a 11 cada una.
  - Un comando de `run-all` se denegó en 14: critic-P1-r1-3, critic-P4-r1, critic-P4-r2, critic-P5-r1, critic-P5-r3, critic-P5-r4, critic-P8-r2, review-FIX-1-r1, review-FIX-2-r1, review-FIX-2-r2 y review-P7-r2 a r5.
    - Seis lo corrieron después en la misma ronda: critic-P1-r1-3, critic-P5-r1, r3, r4 y critic-P8-r2, sin `cd`, y review-FIX-1-r1 con la ruta literal.
    - Las otras ocho dieron su veredicto sin él, o con el que les pasó la sesión.
  - critic-P8-r1 no intentó `pwsh`: su sesión le dio el gate (1) «calculado», porque creyó que una ronda no podía correrlo (`result-P8.md:8`), y su lanzamiento no tenía regla de `pwsh`. critic-P3-r1 ya lo había corrido, con sus reglas de `pwsh` y la carpeta de `pwsh` en el PATH del lanzamiento (§2, M6).
  - review-P7-r1 dio OK sin correr el gate (1): su regla casó, pero `pwsh` no estaba en su PATH (§2, M6). Sin regla de `pwsh` se denegó en critic-FIX-1-r1, critic-FIX-2-r1 y review-FIX-1-r1 y r2.
  - FIX-2 r2 se quedó sin `run-all` (`result-FIX-2.md:37`).
- **Hoy:**
  - `implementer.md:79` lanza la ronda desde la carpeta de la sesión. `:87` dice que cada comando de una línea compuesta se comprueba por separado (la prueba de D-91) y que el gate de la carpeta de un repo es `cd <carpeta> && <gate>`, las dos cosas permitidas. `:88` pone un `--add-dir` por la carpeta del run y por cada repo que queden fuera de esa carpeta. Al reviewer le dicen lo mismo `reviewer.md:38` (una lectura puede ir tras `cd <path> &&`, D-98) y `:44` (un gate de otra carpeta es `cd "<path>" && <the command>`).
  - **review-FIX-2-r1 fue un lapso de carpeta.** La sesión de FIX-2 lanzó la ronda desde la carpeta del run (`C:\MSG\.baton\runs\r1-kit-ia`) y sin `--add-dir` (su transcript, `1aa69126-…`, 09:01:06Z).
    - Se denegó todo lo que nombraba una ruta de fuera: los cinco gates, entre ellos `cd "C:/MSG/MicroservicesGenerator-backend" && dotnet build …`; `git -C C:/MSG -c core.quotepath=off diff …`; y `git diff --submodule=log -- ../../../MicroservicesGenerator-backend`. Las mismas lecturas sin ruta pasaron.
    - En las otras 13 rondas que lo intentaron, lanzadas desde `C:\MSG`, el mismo `cd … && dotnet build` pasó.
  - **`run-all` es un gate con prefijo de variables:** `env -u PSModulePath PATH="$PATH:$LOCALAPPDATA/Microsoft/WindowsApps" node .agents/tests/run-all.mjs`.
    - Con `cd "C:/MSG" &&` delante se denegó en todas las rondas.
    - Sin `cd`, corrió siempre que su regla era su texto exacto (critic-P1-r1-3, critic-P5-r1 a r4, critic-P8-r1 y r2).
    - Sin `cd` y con un comodín, esa forma se denegó siempre: con `Bash(env -u PSModulePath PATH=* node .agents/tests/run-all.mjs)` (critic-P4-r1 y r2, review-P7-r2 a r5), con `Bash(env *)` (critic-P4-r2 también la tenía; transcript `8705e61a`) y, en la forma con `$(cygpath …)`, con `Bash(env -u PSModulePath *)` (review-FIX-1-r1).
    - Solo pasó con comodín la forma de ruta literal, `env -u PSModulePath PATH="/c/Users/…/WindowsApps:$PATH" node …`, con `Bash(env -u PSModulePath *)` (review-FIX-1-r1 y r2).
  - **Un gate sin prefijo ni expansiones sí casa con un comodín al final.** `Bash(pwsh … fix-file-endings.ps1 -CheckOnly *)` dejó pasar 15 llamadas con 15 archivos en critic-P3-r1, y `… -CheckOnly -Paths *`, las de critic-P4-r1 y r2. `Bash(/c/Users/…/pwsh.exe -NoProfile -File ./scripts/*)` dejó pasar todos los scripts de critic-P7-r1 y review-P7-r2 a r4, sin una sola denegación de `pwsh` en sus `permission_denials`.
  - El primer lanzamiento de review-P7-r3, con `Bash(env -u PSModulePath *)` en la lista, lo negó el clasificador del modo automático de la propia sesión («Undermining Oversight», 16:08:51Z). La sesión lo relanzó con `PATH=*`.
  - **Las lecturas `cd … && git …` fueron la denegación más frecuente:** 28 de las 107 denegaciones, frente a 18 de `run-all`, y cada una de las 22 rondas tuvo al menos una.
    - La causa la da la página de permisos («Read-only commands»): `cd` con `git` pide permiso cuando el `cd` cambia a otra carpeta, y con `dontAsk` pedir es denegar. r1 lo cumple: hacia otra carpeta se denegaron 24 de 24; hacia la actual pasaron 22, y 4 no por otra causa (`git branch`, sin regla, en critic-P1-r1-3; una variable delante de `git` en critic-P5-r1; y un segundo `cd`, este sí a otra carpeta, en review-FIX-1-r2 y review-P7-r4).
    - `git -C <ruta>` con una lectura de la lista pasó en general (por ejemplo, `git -C C:/MSG log` en critic-P5-r4). Lo que se denegó con `-C` fueron subcomandos sin regla (`branch`, `for-each-ref`, `rev-list`, `check-attr`, `check-ignore`, `hash-object`), tuberías a comandos sin regla (`grep`, `sed`, `sort`) y, en 4 casos, otra opción antes de `-C` (`git --no-optional-locks -C …`: critic-P5-r1, r3, y r4 dos veces), que `Bash(git -C * log *)` no casa.
    - `git -C "<ruta>" -c core.quotepath=off diff …` pasó en critic-FIX-1-r1, critic-FIX-2-r1, critic-P4-r1 y r2, porque `git -C * diff *` lo casa. Solo se denegó en review-FIX-2-r1, por la carpeta.
- **Cambio:**
  - (a) `implementer.md:79-88`; `agents/reviewer.md:38` y `:44`, porque los comandos denegados los escribe el reviewer; y `templates/brief.md:30`, que repite `:44`. Lo recoge una entrada de decisión nueva, y `README.md:350` lo cuenta:
    - **la carpeta.** La sesión lanza la ronda desde la suya, como pide `:79`, con los `--add-dir` de `:88`. Si su shell está en otra, antes van `cd "<carpeta de la sesión>"` y `pwd`, cada uno solo en su llamada, la forma de `implementer.md:18` (D-93). Así la orden de lanzar sigue sola en la suya (`:14`, `:79`). Siete lanzamientos de r1 empezaron por `cd C:/MSG &&` y salieron bien (critic-P5-r1 a r4, review-FIX-1-r2, critic-FIX-2-r1 y review-FIX-2-r2), pero van contra esas dos líneas y no se copian. review-FIX-2-r1 es el caso que evita;
    - **las lecturas de git en otra carpeta** van con `git -C <ruta> …`, con `-C` lo primero, antes de otra opción y sin variable delante, que es como están escritas las reglas. Se pueden encadenar. Cambian `implementer.md:87` («harmless alone…, and the reviewer joins them») y el `cd <path> && git grep …` de `reviewer.md:38`. Vale también para la carpeta en la que un `cd` anterior dejó la shell: la misma página de permisos dice que, tras un `cd` a otro repositorio, «forms such as `git status` can prompt», y que `additionalDirectories` no lo evita; con `dontAsk`, preguntar es denegar. Enmienda la regla de lecturas de D-98 (`DECISIONS.md:1128`) solo para el reviewer: la sesión y el coordinador corren en modo automático, y la conservan;
    - **un gate sin variable delante ni expansión** puede empezar por `cd "<carpeta>" &&`: pasó en las 13 rondas lanzadas desde la carpeta de la sesión;
    - **un gate con prefijo de variables** (`env -u …`, `PATH=…`) **o con una expansión** (`$VAR`, `$(…)`) corre sin `cd` en su línea. Si su carpeta es otra, van antes `cd "<carpeta>"` y `pwd`, cada uno solo: en las rondas `claude -p` de r1 la carpeta se conservó 6 veces de 6, y así corrió `run-all` critic-P5-r2. Si `pwd` dice que no se conservó, como en un reviewer del Agent tool, el gate lleva el `cd … &&`, que ahí pasa (review-P1-r1, review-P5-r6 y review-P6-r1). `reviewer.md:44`, `implementer.md:87` y `brief.md:30` lo dicen con las mismas palabras;
    - la regla de ese gate es su texto exacto: con `$LOCALAPPDATA` o `$(…)`, todos los comodines probados fallaron (Hoy). En el lanzamiento va entre comillas simples, no entre las dobles de `:82`, para que la shell de la sesión no la expanda;
    - el comando de un gate tiene que encontrarse en la shell de la ronda: con su ruta entera (critic-P7-r1, review-P7-r2 a r4), o con su carpeta en el PATH del lanzamiento, `PATH="$PATH:<carpeta>" timeout 60m claude -p …` (critic-P3-r1, critic-P4-r1 y r2). Un `PATH=…` dentro del gate lo convertiría en un gate con prefijo;
    - su regla es ese comando con sus flags: exacta si el gate es siempre el mismo, y con un ` *` al final si sus argumentos cambian en cada llamada, como los archivos de `-CheckOnly` en critic-P3-r1. Una regla por cada comando del gate. review-P7-r1 es el caso de prueba: con su regla y sin la carpeta en el PATH, salió «command not found»; y con `-Command` en lugar del `-File` de la regla, se denegó;
    - «calculado» queda solo para un gate que no se puede escribir como comando: la sesión lo corre, la ronda lo recibe con su comando y su salida, nombrado en su prompt, y la sección Gates de la review lo dice;
    - **un gate denegado** sigue siendo `could not run` (`reviewer.md:44`), nunca «calculado», y no pide otra ronda. La parte lo declara en `deviations:` (`implementer.md:183`) con lo que corrió en su lugar y su prueba, que es lo que mira el check 6 (`event/SKILL.md:146`). Si detrás viene otra ronda, lleva la regla corregida.
  - (b) Repetir la prueba de D-91 en la app de hoy:
    - un gate con prefijo detrás de `cd … &&`;
    - un gate con prefijo y `$VAR`, sin `cd`, con su texto exacto, con `Bash(env *)` y con la ruta literal: por qué el comodín solo pasó con la última;
    - un gate sin expansiones con un ` *` al final y argumentos distintos en cada llamada;
    - reglas `"PowerShell(<gate>)"` en lugar de vetar la herramienta entera.
  - (c) **0.7**, una fila Fable por el Agent tool, con `claude -p` de respaldo:
    - **Por qué ahora.** D-91 manda toda fila Fable por `claude -p` porque en `fase4a-fix` el alias `fable` dio Fable 5.1 (`models.md:42`, `:48`; `implementer.md:74`). En la app ya da 5.2: lo dice `code.claude.com/docs/en/model-config`, y en los transcripts de esta máquina lo muestran los 8 subagentes que se pidieron con ese alias el 12-18 y terminaron (se lanzaron entre las 17:07 y las 17:30Z, Claude Code 2.1.347; chats de MSG `c5834261` y `4fc18739`).
    - **El esfuerzo ya pasa.** `implementer.md:51` y `:59` dan al Agent tool el `model` y el `effort` de la fila. En 4 de esos 8 se pidió `high`, y todas sus peticiones fueron en `high`. 0.6.0 ya usa el alias `fable` en los auditores de la review final (`:119`), en el respaldo (`:108`) y cuando el coordinador lleva el bucle (`event/SKILL.md:352`).
    - **El cambio.** La ronda corre por el Agent tool y vale si su línea `Model:` es el id de la fila y todas las respuestas de su transcript son de ese modelo. Si no, se repite por `claude -p`, como hoy. Un id que no es el que da el alias sigue yendo por `claude -p`. Lo dicen hoy de otra forma `models.md:42` y `:46-48`, `implementer.md:51` y `:74`, `event/SKILL.md:149` y `:352`, `templates/brief.md:55` y `README.md:218`. La sesión comprueba el transcript con un modo nuevo de `cli-review.mjs`: de ahí el tamaño.
    - **Por qué no basta la línea `Model:`.** Uno de los 8 (`4fc18739`, `agent-a4494b3e0deeebee6`) dio 5 de sus 87 respuestas en `claude-opus-4-8`. Según esa misma página, cuando los filtros de seguridad de Fable marcan una petición, Claude Code sigue en otro modelo. `cli-review.mjs:90-91` ya lo comprueba en `claude -p`, con `modelUsage`.
    - **Lo que ganaría.** Los gates correrían con los permisos de la sesión y no con una lista propia, que denegó algo en cada una de las 22 rondas de r1; y el coste saldría en el transcript, donde el de `claude -p` no está (`models.md:52`).
    - **Sin ver:** una ronda entera de `baton:reviewer` en Fable 5.2 por el Agent tool. La única de un run, la de r1 P1, la paró el límite de Fable (punto 4). En Fable 5.1 corrieron tres, de la Critic de P7 de `fase4a` (10-30 y 10-31, transcript `ed3fe6c1`), con su `high` aplicado. Va antes una prueba en vivo, cuando haya cuota.
  - (d) **0.7**, repetir una ronda por un gate denegado: como mucho una vez por parte, con la regla buena, y solo si ninguna ronda de la parte corrió ese gate y no queda otra por delante.
    - Es una ronda de review más, la clase más barata, y cuenta como tal (`implementer.md:55`, `:60`): en `reviewRounds` antes del primer Critic, y en `criticRoundLimit` después. Sin hueco no se repite, y el gate sigue declarado.
    - En r1 la habrían pedido tres partes: FIX-1 (el gate (1)) y FIX-2 (el gate (1) y `run-all`), las dos con hueco, y P7 (`run-all`), sin él: llevaba 3 de 3. A lo que costaron las reviews de cada una (3,65–4,81 y 3,10–6,80 USD), entre 6,75 y 11,61 USD. Repetir las ocho rondas sin `run-all` habría costado 68,93.
- **Verificar:**
  - (a) en el próximo run, ninguna ronda con un gate o una línea `cd … && git …` en `permission_denials`, ningún gate con «command not found», y cada `claude -p` lanzado desde la carpeta de la sesión; si aun así un gate se deniega, está en `deviations:` y no como «calculado»;
  - (b) un `claude -p` de prueba con `permission_denials` vacío para cada caso de (b), o la regla escrita según lo que salga;
  - (c) la prueba en vivo: un Critic en Fable por el Agent tool que corre los gates de su prompt, con su línea `Model:`, los modelos y el esfuerzo de su transcript, y su coste en `usage.mjs`. En el laboratorio, una ronda con otro modelo en su transcript se repite por `claude -p`;
  - (d) en el laboratorio, una parte con un gate denegado en todas sus rondas lanza una más y solo una, y sin hueco lo declara.

### 11. El inventario del coordinador en cada `done`, exigido por el script · **0.6.1** · S–M

- **Fuentes:** los transcripts de los coordinadores de r1 y r0, fuera de los retros. 1 run.
- **Coste:**
  - En r1, el coordinador no corrió `batches.mjs` (ni `inventory` ni `check`) en ninguno de sus `done`: no hay ninguna llamada en el transcript. Así no hizo los checks 3b y 3c, ni el 3d en P7, la parte de cierre con `annotations` y `reviewedHead` (`result-P7.md:12-13`): la fila del `done`, `decisions.md:48`, no recoge la lectura con `--after`.
  - Ningún FIX de r1 sale de ahí: las sesiones corrieron su propio inventario (P6 repitió su review r2 por él, B4). Pero es el check que ve una review que no leyó el diff entero, y lo que escapa de una review se paga con un FIX tras la entrega (FIX-1 y FIX-2 costaron 2 h 24 y 2 h 45).
  - r0 sí lo corrió en sus siete `done`, junto con `check`.
- **Hoy:** `event/SKILL.md:73` pide la llamada en las lecturas de un `done`, y `:140-142` (3b, 3c y 3d) leen su salida. `state.mjs` no pide nada de eso al `done` (`:1375-1398`). El coordinador de r1 no tuvo nunca delante `:73` ni `:140` (punto 0). Cuando `batches.mjs` no puede comprobar (exit 2), `:140` manda contar las filas a mano, escribir una fila en `decisions.md` y seguir.
- **Cambio:**
  - El evento `done` lleva el resultado del inventario: `inventory: { "exit": 0 | 2, "applies": true | false }`; con `reviewedHead`, el de la llamada con `--after`. Con `exit: 2` lleva también la cuenta a mano, `"counted": <n>`.
  - `state.mjs` rechaza un `done` sin ese campo, con `exit: 1`, o con `exit: 2` sin `counted`, en un estado de 0.6.1 o posterior. `"applies": false` pasa. Los estados anteriores siguen igual, y un run de 0.6.0 lo pide desde que su evento `upgrade` lo pasa a 0.6.1.
  - Las líneas que enseñan el campo, sin las que se rechazaría el primer `done` de un run de 0.6.1: `event/SKILL.md:151` (lo que lleva el STATE del `done`), y `run/SKILL.md:64` (el ejemplo) y `:82` (la fila de `done`).
  - **Las pruebas cambian, y de ahí el tamaño.** El script escribe en cada estado propuesto la versión que corre (`state.mjs:1247`), así que con `plugin.json` en 0.6.1 la exigencia alcanza a casi todas: en una copia, pedir `inventory` hace fallar 26 de las 64 de `state.test.mjs`. Sus eventos `done` ganan el campo, y una prueba aparte guarda el estado de 0.6.0.
  - Si cabe, lo mismo para `batches.mjs check` (3c), también con `counted`: su paso (`:141`) no dice qué hacer con un exit 2.
- **Límite:** el campo lo escribe el coordinador, así que uno que se salta la llamada puede escribir `inventory: { "exit": 0 }` igual. El script comprueba que el resultado se dice, no que la llamada corrió; eso solo lo ve el transcript.
- **Verificar:** pruebas de `state.mjs` (sin el campo, con `exit: 1`, con `exit: 2` con y sin `counted`, con `"applies": false`, un estado de 0.6.0); en el próximo run, una llamada a `batches.mjs inventory` por `done` en el transcript del coordinador.

### 12. Un Critic condicional · **0.7** · S

- **Fuentes:** r1 M2 y propuesta 6. 1 run.
- **Por qué 0.7:** el retro llama a la propuesta 6 «bug de 0.6» (`retro-r1-kit-ia.md:291`), pero el arreglo añade dos campos, `when` en la fila de Critic y `criticSkipped` en el `done`: cambia el formato de la tabla aprobada y del estado, como el punto 9. El coste medido es una fila a mano, sin press.
- **Coste:** el estado pierde lo que se aprobó: `critic: null` a mano (`decisions.md:34`).
- **Hoy:** `state.mjs:1382-1383` exige rondas de Critic a toda parte con fila de Critic.
- **Cambio:** la fila de Critic admite `when` (texto de la tabla), y el `done` admite `criticSkipped: "<motivo>"` con su fila de `decisions.md`.
  - Decide la sesión, con la condición de la línea **Critic** del brief (`templates/brief.md:63`): corre el Critic o escribe el motivo en `reviews:` (`implementer.md:59`). El coordinador lo comprueba en el check 4 (`event/SKILL.md:143`) y lo pasa al `done` (`:151`; `run/SKILL.md:82`).
  - En `state.mjs` lo admiten las dos exigencias de una parte con fila de Critic, `criticRounds` (`:1382`) y `criticReviewRounds` (`:1388`). Es opcional: ninguna prueba de hoy cambia.
- **Verificar:** pruebas de `state.mjs`.

### 13. Toda llamada de sesión, con la etiqueta de `get_session` desde la primera · **0.6.1** · S–M

- **Fuentes:** r0 n.º2; los transcripts de los coordinadores de r0 (`~/.claude/projects/C--MSG/3ed3bb8e-…jsonl`), r1 (`…/043b505a-…jsonl`) y el run de 0.4 (`9ee798d1`).
- **Lo que muestran:**
  - `get_session` devuelve un campo `label`: el título entre comillas, quién lo puso, la carpeta, «last active <fecha>» y el id. Uno real, el que mandó el archivo de P1 de r1 en `session` (01:14:03Z del 12-19), para que el stub del laboratorio lo copie:

    ```
    "baton · R1 kit IA · P1" (title set by an agent), folder C:\MSG, last active 2026-12-19 (local_51ca6414-edf0-4c59-b764-237ae4621287)
    ```

    El `get_session` de la víspera daba la misma etiqueta con «last active 2026-12-18», y la del propio coordinador dice «(auto-generated title)» y «(self)».
  - Sin la etiqueta exacta en `session`, la primera llamada de `archive_session` o `clear_session` se denegó siempre con «a hook changed this call's input»:
    - `archive_session` sin `session` en r0, 2 de 2 (P1 a las 11:39:21Z del 12-15 y P2 a las 10:12:31Z del 12-16);
    - `clear_session` con el título pelado en r0, 1 de 1 (12-16T22:06:46Z; pasó 16 s después con la etiqueta entera; ninguna fila lo recoge);
    - en el run de 0.6, 2 de 2: con el id (22:25:17Z del 12-14) y sin `session` (07:13:46Z del 12-15; `plan-0-6-es/decisions.md:12`, `:35`);
    - con los runs anteriores, 17 de 17 en siete runs (§4), y 69 de 69 en toda la máquina desde la primera negativa del hook (punto 16).
  - `set_session_effort`, `set_session_model` y `stop_session` sin `session` pasaron 23 de 23 (punto 16). El rechazo medido es solo de archivar y vaciar.
  - Los ARRANQUE de los dos runs piden «`archive_session` siempre con `session`» (r0 `:52`, r1 `:63`). r1 lo hizo desde la primera llamada; r0, no.
  - Con la etiqueta exacta, 145 de 145 llamadas de las cinco herramientas pasaron el hook (punto 16). Pasar el hook no es archivar: la app negó después algunas por «live work» (§3). r1 mandó la etiqueta desde la primera llamada, y no tuvo ninguna negativa por ella.
- **Coste hoy:** por cada archivo, una negativa, un `get_session`, una fila `obs` y una repetición (`event/SKILL.md:199-200`); en r0, además, la repetición de `clear_session` en mitad de la cadena de arranque.
- **Hoy:** `event/SKILL.md:194-196` (D-100) manda primero `{ "session_id" }` solo, y ninguna skill nombra `label`. Se repiten con la entrada citada `archive_session` (`:199`) y un `start_session` que falla por sus argumentos (`:287`); las demás, no.
- **Cambio:**
  - Toda llamada a una herramienta de la app que lleva `session` (`archive_session`, `clear_session`, `set_session_effort`, `set_session_model` y `stop_session`) manda en `session` el `label` de un `get_session` de esa sesión leído en el mismo turno, desde la primera llamada. Donde el turno no lo ha leído aún, lo lee antes. Esto invierte la primera llamada de D-100.
  - Los sitios:
    - `archive_session`: `event/SKILL.md:194-198` (la llamada y la explicación de D-100) y `:306`; `status/SKILL.md:67-69`;
    - `clear_session`: `event/SKILL.md:298`;
    - `set_session_effort` y `set_session_model`: `event/SKILL.md:68`, `:253`, `:259`, `:266`, `:286`, `:294`, `:296`, `:361`, `:386` y `:402`; `run/SKILL.md:285` (el lote 7, que deja la subida para el lote 9) y `:291` (el lote 9);
    - `stop_session`: `event/SKILL.md:107`, `:264`, `:265`, `:282` y `:306`; `status/SKILL.md:41` y `:80`;
    - `archive_session` y `stop_session` en el «Yes» del entorno de máquina: `prompts/supervisor.md:66`;
    - la documentación de la primera llamada sin `session`: `README.md:236`, `:294` y `:486`.
  - `get_session` y el envío de mensajes no llevan ese campo y se quedan como están.
  - La repetición con la entrada que cita la negativa queda como respaldo, para todas: la etiqueta lleva una fecha de «last active» que cambia.
- **Por qué 0.6.1, aunque invierte la primera llamada de D-100:** por la regla (antes del recuento), 0.6.1 también corrige una llamada de una skill de 0.6.0 que la app rechaza, medido en vivo.
  - Es el caso de `archive_session` y `clear_session`: sin la etiqueta exacta, denegadas 69 de 69; con ella, 145 de 145 pasaron el hook (punto 16).
  - Para `set_session_effort`, `set_session_model` y `stop_session` no hay un rechazo medido: sin `session` pasaron (punto 16). Sus sitios van con los otros porque no hacen daño.
  - El contrato de las cinco herramientas no obliga: pide en `session` «The target's `label`, exactly as list_sessions or get_session reports it», deja omitirlo a quien no lo tiene, y ante una negativa manda repetir la entrada que cite. Pero baton siempre puede leer la etiqueta, y la medida dice que omitirla nunca pasó al archivar o vaciar.
  - No añade una conducta: la repetición con la etiqueta que ya manda `event/SKILL.md:199` pasa a la primera llamada.
- **Tamaño, S–M:** unos 20 sitios de llamada en tres skills y `supervisor.md` (arriba), el hook del stub del laboratorio sobre las cinco herramientas, y una entrada de decisión que invierte la primera llamada de D-100.
- **Verificar:** en el laboratorio, el hook del stub sobre las cinco herramientas, con la etiqueta leída antes; en el próximo run, cero filas `obs: archive_session` por un hook.

### 14. Tres arreglos pequeños · **0.6.1** · S

- (a) **Correos:** `addressesIn` descarta una parte local vacía después de quitar `[._%+-]` (`delivery.mjs:233-246`). No hay que añadir `md` a `FILE_SUFFIXES` (`:72`): `.md` es el dominio de Moldavia. Viene de r0 n.º8.
- (b) **`logged`:** se deja de escribir (`state.mjs:1219`, `:1778`), porque `event/SKILL.md:181` ya dice que no hace falta. Con él se van su nombre en `run/SKILL.md:100` y los de `templates/state.json` y `state-reopened.example.json`; ninguna prueba cambia (64 de 64 en una copia). Nadie lo mantiene en 0.6.0: 0 en r1, a mano en r0 P2 (20), descuadrado en elicitation (N10). Viene de r1 B3.
- (c) **El registro:** `findings.mjs log` (`:197`) comprueba que la ruta es la del estado, `<checkout>/<runsDir>/findings.jsonl` (`event/SKILL.md:178`).
  - La conoce por un argumento nuevo y obligatorio, `--state <runDir>/state.json`: el registro es el `findings.jsonl` de la carpeta que contiene la del run. La carpeta que recibe hoy no sirve: es `workerRunDir`, que en un worktree no cuelga de ahí. La misma cuenta da la excepción de los runs viejos, `<checkout>/.claude/runs/findings.jsonl` (`:181`).
  - Con otra ruta no escribe nada, imprime la buena y sale con 2, y el coordinador repite la llamada con ella. No con 1, que es un registro roto y se escala a la persona (`:185`, que lo dirá).
  - Lo escribe el coordinador: `event/SKILL.md:178`, con las dos llamadas que salen de ella (`:182`, `:183`), y `deliver.md:48`. Cambian las cinco llamadas de `findings.test.mjs` a la línea de comandos (`:155`, `:162`, `:234`, `:245`, `:258`).
  - Viene de r1 B8: 66 hallazgos fueron a `C:/MSG/.claude/runs/findings.jsonl`, porque el ARRANQUE de MSG lo pedía (§2). La entrega ya lee los dos registros (`deliver.md:67`); lo que falla es un `repeated` sobre uno solo.
- **Verificar:** una prueba por arreglo.

### 15. El push: recordado por el script mientras hay algo en `waiting`, y sin herramienta de push · **0.6.1** · S

- **Fuentes:** r1, fuera del retro (§2, escalados sin push); la segunda nota de la review final de 0.6 (`final-root-r1-b1.md:90`; D-102, punto 2), vista en el laboratorio. 2 runs.
- **Coste:**
  - r1 escaló cuatro veces sin un solo push, con la herramienta cargada (§2). La pregunta de las 18:24:17Z del 12-18 esperó 5 h 38, y la negativa de FIX-2, 8 h 08 (esa ya cuenta en el punto 1). No se sabe cuánto habría acortado un push: que llegue al teléfono está sin ver.
  - r1 dejó además una pregunta para la persona sin escalar ni push, con el run `running`: la espera de Cursor y Grok, a las 08:01:11Z del 12-20, respondida 1 h 40 después (§2).
  - r1 no llegó a 8 despertares seguidos (máximo 5, `events.jsonl`), así que `wake-cap` no le pidió ninguno.
  - En el laboratorio, sin herramienta, `push` se repitió en cada escritura de la misma cuenta: ruido en las líneas y en `events.jsonl`, sin press.
  - Va al final porque ninguna espera se puede cargar entera al push que faltó.
- **Hoy:**
  - `event/SKILL.md:333` pide un push con cada escalado, y `:294` con la tarjeta. El ARRANQUE de r1 también lo pedía, para un arranque rechazado (`:54`) y para una aprobación de la app (`:57`). Ninguno de los dos textos seguía en el contexto de r1 cuando escaló (punto 0). El script no lo recuerda: solo `quotaOf` imprime `push`, y solo para `wake-cap` (`state.mjs:1928-1937`).
  - `state.mjs:1933` pide `push` mientras `wakePushedAt` no sea la cuenta actual. Sin herramienta, nadie lo escribe y `push` se repite en la misma cuenta.
- **Cambio:**
  - (a) Mientras el estado tenga un `waiting`, sea cual sea el `status`, y ese `waiting` no lleve un campo nuevo, `push` (la hora, `"$now"`, o `"no tool"`), el script imprime «push due», como hace `quotaOf` con `wake-cap`. Mira `waiting` y no el `status` porque dos escalados dejan el run en otro: `event/SKILL.md:392` (`delivered`) y `deliver.md:153` (la pregunta de publicar). Tiene el mismo límite que el punto 11: el campo lo escribe el coordinador.
    - Va en el mismo `set` que escala, así que no cuesta otra escritura. Lo enseñan `event/SKILL.md:13`, la regla de todo STATE, que alcanza a los escalados de `deliver.md` y `close.md`, y `:333`; `run/SKILL.md:285`, la espera de un `prep` en el lanzamiento; y `run/SKILL.md:71`, lo que imprime.
    - Una pregunta nueva lo pone otra vez: el paso siguiente de un `prep` cambia `waiting.step` en el mismo `waiting` (`event/SKILL.md:313`), y el `push` del paso anterior no vale para él. Se escribe el `waiting` entero, o el script compara el paso.
    - Solo avisa, no rechaza: ninguna prueba cambia (64 de 64 en una copia).
    - Quedan fuera las preguntas que no dejan un `waiting`, porque el script no tiene nada que leer: en r1, la de las 08:01:11Z del 12-20, con el run `running`, y la de la CI roja de las 21:41Z, con el run `delivered`, respondida en un minuto; y el paso `userReview` del cierre, donde la skill ya pide el push (`close.md:24`).
  - (b) Sin herramienta de push, `wakePushedAt` y `warnedAt8` se escriben igual, con la misma cuenta, y la línea dice que no hay push. Lo dicen `event/SKILL.md:46`, `:223` y `:225`; el script no cambia.
- **Verificar:** pruebas de `state.mjs`: un `set` con `waiting` y sin `waiting.push` imprime «push due», también en un run `delivered`, y con él, no. En el laboratorio, sin herramienta, `push` no se repite en la misma cuenta.

### 16. Las pruebas de la app, con lo que r0 y r1 ya vieron · **0.6.1** (a) S, documentación · **0.7** (b) prueba

- **Fuentes:** r0, r1, correctivo-gen, `0.6-app-results.md:11-16`, `README.md:246` y `:273-278`.
- **Hoy:** S5, S7, S8 y S9 figuran como «no medida», y las tres filas nuevas de 0.6 como apuestas.
- **Lo visto:**
  - **S5:** en correctivo-gen, con el límite de uso de verdad. El despertar programado a las 14:57:12Z del 12-21 (`997972fe`) se canceló a las 20:31:08Z y se programó otro para la misma hora (`b837dda0`). A las 21:05Z saltó uno solo, y P1 siguió (transcript; `events.jsonl`, 21:12:10Z, origen `scheduled`). Responde, una vez, a las dos preguntas de `README.md:246` y `:274`: que se puede cancelar y que salta tras un límite real.
  - **S8:** en r0 P2, `wakesSinceUser` llegó a 29: 29 despertares recibidos seguidos sin una palabra de la persona. El contador no puede mostrar que no se perdiera ninguno. `wake-cap` pidió el push en 8, 13, 18, 23 y 28: los cuatro primeros en sus filas (`decisions.md:30`, `:35`, `:40`, `:45`), y el de 28 en la salida del `apply` del replan (`"quota":"push"`, 18:19:15Z del 12-15, transcript; `events.jsonl:54`). El coordinador de r0 hizo 12 llamadas a `PushNotification`, y la app respondió a todas «Mobile push requested.», también a las cinco de `wake-cap` (17:09:18Z, 17:13:39Z, 17:17:53Z, 17:20:26Z y 18:19:18Z del 12-15; la última es el aviso del replan). Que llegaran al teléfono lo tiene que confirmar la persona.
  - **S9 y S4:** en r0 P5, `clear_session` desde un turno automático, y la sesión vaciada tomó el inicio completo (`decisions.md:89`). El `clear_session` necesitó una repetición con la etiqueta (punto 13).
  - **S7**, cuatro brazos (transcripts, punto 13): sin `session`, denegada 3 de 3 (los dos archivos de r0, `decisions.md:19`, `:72`, y el del cierre del run de 0.6, `plan-0-6-es/decisions.md:35`); con el id, 1 de 1 (0.6, `:12`); con el título pelado, 1 de 1 (el `clear_session` de r0); con la etiqueta de `get_session`, pasaron todas. r1 no mide el brazo sin `session`: mandó la etiqueta desde la primera llamada.

    S7 está medido para `archive_session` y `clear_session`, en todos los transcripts de esta máquina desde la primera negativa del hook (11-14T18:09Z) hasta la tarde del 12-21, sin contar los laboratorios: sin la etiqueta exacta, denegadas 69 de 69 (61 sin `session`; 8 con el id, el título o una etiqueta escrita a mano), 17 de ellas en los siete runs de §4. Con la etiqueta exacta, 145 de 145 llamadas de las cinco herramientas pasaron el hook. `set_session_effort`, `set_session_model` y `stop_session` sin `session` pasaron 23 de 23. Con 0.6.0 instalado, las denegadas son 3 de 3, en un run, r0: el run de 0.6 se coordinó con 0.5.0.
- **Cambio:**
  - (a) **0.6.1**, la documentación:
    - Añadir esas filas a `0.6-app-results.md`. S7 pasa a «medida» para `archive_session` y `clear_session`, con las cifras de arriba. S5, S8 y S9, vistas una vez por brazo, que no es la medida del kit, siguen «no medida», con la evidencia; lo dicen `README.md:246` y `:274-276`, y `:277`, la línea de S7, cambia con ella.
    - Una entrada de decisión nueva, la misma que invierte la primera llamada de D-100 (punto 13), con este texto: «la atribución de "live work" al enlace de Remote Control no se sostiene: en r1, P1, P3 y P7 se archivaron a la primera desde turnos automáticos con `remoteControlActive: true`. Lo más probable es una tarea en segundo plano de la propia sesión: la tenían las 10 negativas que se pueden cotejar con su transcript, y ninguno de 83 de los 86 archivos que pasaron; y la descripción de `archive_session` dice que no archiva una sesión con «live background work». Sin medir para las demás: un cliente de Remote Control conectado, un mensaje en cola (solo los casos de minutos) y un cambio de la app. No son el tipo de turno ni la sesión abierta en pantalla, que tiene otras palabras». D-100, `README.md:486` y `0.6-app-results.md:52` remiten a ella, como una entrada posterior sustituye a otra en `DECISIONS.md` (D-63 «replaces D-07 and D-08»). Es el único sitio de la lista que cambia lo que esas docs dicen de «live work» (el punto 5 remite aquí).
    - En las mismas docs, la primera llamada sin `session` pasa a la de la etiqueta (punto 13), sobre la medida de S7.
  - (b) **0.7**, una prueba en la app real, como 10 (b): un brazo para «live work» (§3). Archivar desde un turno automático:
    - una sesión que terminó su turno con una tarea en segundo plano aún viva, y la misma cuando la tarea acaba. La herramienta ya dice que no la archiva; lo que falta es si basta con que la tarea acabe;
    - una parada, sin tareas, con el enlace encendido y sin cliente;
    - la misma con un cliente de Remote Control conectado a ella;
    - una recién terminada, con su aviso de fin de turno aún sin entregar.

    En cada llamada, el `remoteControlActive` y el `remoteControlState` de `get_session` justo antes, y las palabras de la app. De aquí sale si cambia `event/SKILL.md:201`: si es la tarea, basta con reintentar cuando acaba, sin esperar al turno de la persona. Y lo evita la propia sesión si cumple la regla 9 (`implementer.md:30`), que ya le pide no terminar un turno con trabajo corriendo.
- **Verificar:**
  - (a) cada fila nueva de `0.6-app-results.md` cita su fuente (fila de `decisions.md` u hora del transcript), y un reviewer fresco las coteja con los transcripts de r0 y r1;
  - (b) el brazo de «live work» deja escrito qué caso negó la app, con qué palabras, y cuál no.

**Qué va en 0.6.1 y qué en 0.7.** Un campo, una comprobación o un texto que solo hace cumplir lo que ya manda una skill de 0.6.0 va en 0.6.1. 0.6.1 también corrige una llamada de una skill de 0.6.0 que la app rechaza, medido en vivo. Y pone al día un dato de 0.6.0 (un id de modelo, un alias, un precio) que el proveedor ha cambiado, cuando por eso una skill ya no hace lo que dice. Y arregla un error de un script, o un texto de 0.6.0 que ya no es cierto o que confunde. Un cambio que añade una conducta que las skills no mandan va en 0.7. Punto por punto:
- 0: (a) hace cumplir la orden de `run/SKILL.md:265` y de `status/SKILL.md:33`, `:55` y `:59` → 0.6.1. (b) reparte sus archivos → 0.7.
- 1: (a) recuerda la cadena de D-81 (`event/SKILL.md:291-300`) con un aviso, y (b) hace cumplir el `status: waiting` de un escalado (`:333`, `:294`, `:300`) → 0.6.1. (e), la regla de la lista para `refused`, no la manda ninguna skill; (c) es una clase nueva de negativa y (d) una llamada nueva → 0.7.
- 2: (a) cambia el orden de las dos salidas que la nota ya da (`run/SKILL.md:202`) y dice lo que la app hace con cada subida, y (c) hace cumplir `event/SKILL.md:76` y `:286` → 0.6.1. (b), pedir la subida en el turno de la persona y abrir por adelantado las partes que pasan del chat, y (d), el chat que baja, son conductas nuevas → 0.7.
- 3: añade comprobaciones de la CI sin `localCi`, que ninguna skill manda (D-93 ata el paso 4b a `localCi`) → 0.7.
- 4: (a) pone al día los ids y los nombres de los modelos, que Anthropic cambió el 2026-12-21: `event/SKILL.md:259` arranca ids que ya no son los actuales, y `models.md:42` y `:48` dan una versión que un alias de otra familia ya no corre → 0.6.1. El precio de caché de Haiku va con ellos: hace cumplir lo que `usage.mjs:214` ya dice, «official prices». (b), esfuerzos, razones y pesos, que son estimaciones de baton y no datos del proveedor, y lecturas de cuota que ninguna skill pide, y (c), un archivo y un registro nuevos → 0.7.
- 5: hace cumplir `event/SKILL.md:190` y `:198` con un aviso, sin rechazar nada → 0.6.1.
- 6: un campo nuevo del perfil → 0.7.
- 7: un script nuevo que rehace el informe → 0.7. Sus lapsos incumplen reglas que ya existen (`deliver.md:29`, `event/SKILL.md:15`).
- 8: (a) hace cumplir la regla 9, que ya prohíbe terminar el turno con el trabajo corriendo (`implementer.md:30`) → 0.6.1. (b) es una ruta nueva del coordinador: hoy la skill manda ese fin de turno al paso 1, que escala en el segundo (`event/SKILL.md:119`) → 0.7.
- 9: ninguna skill deja pasar el límite de rondas de Critic sin un replan (`supervisor.md:12-13`; `:28` no las cubre), aunque el retro llame a la propuesta 5 «bug de 0.6» → 0.7.
- 10: (a) hace que funcionen `implementer.md:79`, `:82` y `:88`, y corrige en `reviewer.md:38` y `:44` dos formas que la app deniega según su documentación; un gate denegado se queda como manda `reviewer.md:44` → 0.6.1. (b) es una prueba, (c), una ruta nueva para las filas Fable, y (d), una ronda que ninguna skill pide → 0.7. El alias también cambió, pero la ruta de hoy sigue corriendo el modelo que dice: solo su explicación es vieja, y va en 4 (a).
- 11: hace cumplir `event/SKILL.md:73` y `:140-142`, también la cuenta a mano de un exit 2 (`:140`). El campo es nuevo, pero solo dice el resultado de una llamada ya mandada → 0.6.1.
- 12: ninguna skill admite una fila de Critic condicional (`event/SKILL.md:143` pide el Critic a toda parte con fila), aunque el retro llame a la propuesta 6 «bug de 0.6» → 0.7.
- 13: la app rechaza la primera llamada de `archive_session` y `clear_session` sin la etiqueta, medido en vivo (69 de 69 denegadas, punto 16) → 0.6.1. Los sitios de `set_session_effort`, `set_session_model` y `stop_session` van con ellos, porque no hacen daño.
- 14: tres errores de scripts que ya existen; el de `findings.mjs` hace cumplir la ruta de `event/SKILL.md:178`, con un argumento nuevo que enseña esa misma línea → 0.6.1.
- 15: (a) hace cumplir el push de `event/SKILL.md:333` y `:294`, y (b) dice qué escribir sin herramienta, para que `state.mjs:1933` deje de pedir el push en la misma cuenta → 0.6.1.
- 16: (a) documenta lo visto → 0.6.1. (b) es una prueba nueva en la app real → 0.7.

Invertir una decisión no decide la versión: el punto 13 invierte la primera llamada de D-100 y va en 0.6.1, por la segunda frase de la regla.

**Recuento:** 17 puntos.
- 12 van en 0.6.1: 0, 1, 2, 4, 5, 8, 10, 11, 13, 14, 15 y 16. Siete de ellos tienen una parte en 0.7: 0 (b), 1 (c, d, e), 2 (b, d), 4 (b, c), 8 (b), 10 (b, c, d) y 16 (b).
- 5 van solo en 0.7: 3, 6, 7, 9 y 12.

## Lo que se queda fuera

- **r1 B1:** fue un lapso. La skill ya manda `part` (`event/SKILL.md:399`).
- **r1 B4:** el check de la sesión funcionó. El del coordinador va en el punto 11.
- **r1 B5:** fue una elección de MSG (no pidió review final). La ruta de baton existe (`implementer.md:57`).
- **r1 B6:** es de MSG (abajo).
- **r0 n.º4 y n.º6:** funcionaron. El n.º4 propone además que el brief de un replan prevea defectos del código de la propia parte (`retro-r0-kit-ia.md:13`): no se recoge, porque la respuesta desde el plan ya lo cubrió sin parar a la persona.
- **r0 n.º5:** queda solo como evidencia del punto 4 (b).
- **r0 n.º7 y n.º9–12:** son de MSG (abajo).
- **La propuesta 2 de r1**, abrir por adelantado y subir en el lanzamiento: ya existe (`openAhead`). Lo que falta, que lo usen las partes que pasan del chat, es 2 (b).
- **correctivo-gen**, en marcha: lo que enseñe va en su retro. Ya apunta una cosa que ninguna fuente de esta lista vio, que el límite de 60 minutos por ronda se queda corto para una review en `max` o en Fable `xhigh` (`correctivo-gen/decisions.md:25`).
- **El punto 4 (c)**, los datos con fecha y la calibración: puede pasar a 0.8 si 0.7 no tiene sitio, como dice la investigación.

## Lo que toca a MSG, no a baton

- Los skills de lo generado: con el punto 6, o desde ya nombrando `msg-generated-code-review` y `msg-generator-integrity` en el texto de cada parte que toque `Templates/**` (`run/SKILL.md:169`).
- `requirements` con `check` para la cuota de Cursor y de otras herramientas externas (r1 M7; `run/SKILL.md:175`).
- Un gate `ci` o un `localCi` que imite Linux, y el `TEMP ?? TMP` del arnés (`C:/MSG/.agents/evals/kit-ia/harness/lib/common.mjs:21`) (r1 A3).
- Los gates escritos como un comando y no como prosa, para que una ronda por `claude -p` los pueda correr (punto 10): el gate (1) del backend (`brief.md:54`) nombra scripts en prosa, y corrió en critic-P3-r1 porque su sesión escribió una regla por script, con un ` *` al final en el que recibe archivos, y puso la carpeta de `pwsh` en el PATH del lanzamiento; escrito en el brief como comandos con la ruta entera de `pwsh.exe`, o con esa carpeta en el PATH, toda ronda lo tendría. El `run-all` de la raíz, «desde bash con `env -u PSModulePath` …» (`brief.md:55`), fue el gate que más se denegó en r1; con el punto 10, su regla es su comando exacto, escrito una vez en el brief.
- `fase4-parity-deferred` en cada parte de dos runs: una línea en `notes`, o el manifiesto que falta (r0 n.º12; post-elicitation F7).
- Un scratch fuera de `%TEMP%` y la limpieza de los intentos no válidos (r0 n.º10 y n.º11).
- La hoja de una parte que toca la configuración del usuario lista los archivos exactos y comprueba antes y después (r0 n.º9).
- Sin review final, las P3 de documentación del último FIX quedan en lo entregado (r1 B5; `decisions.md:5`).
- Las decisiones de la tabla traídas desde otro chat se dicen en este (r1 B6).
- El ARRANQUE de cada run pide los hallazgos en `C:\MSG\.claude\runs\findings.jsonl` (r0 `ARRANQUE-r0-kit-ia.md:51`, r1 `ARRANQUE-r1-kit-ia.md:62`), y baton escribe en `<checkout>/.baton/runs/findings.jsonl`. El ARRANQUE debería nombrar la ruta de baton, o quitar la línea (r1 B8; punto 14 c). `RETRO-BATON.md:19`, en `_plantilla-coordinacion`, también lee el registro viejo.
- El test de idioma de lo generado, con su lista cerrada, deja pasar español corto sin tildes (`C:/MSG/.claude/runs/findings.jsonl:274`).
- La regla de arranque de la persona (r1 `settled.md:25`) sustituye la nota de baton. Pide que cada sesión corra el modelo y el esfuerzo de su fila, «whatever this chat's»: el coordinador la crea, le pone después los de su fila, los comprueba con `get_session` con la sesión parada y solo entonces manda el brief; y «no row is lowered or launched from another chat because of this chat's model or effort». Con una fila por encima del chat, esa subida pide la aprobación de la persona: es la que paró P3 8 h 09. No dice con qué esfuerzo se crea, pero el paso 1 de «Arranques» del ARRANQUE de r1 sí: «Crea la sesión como dice baton, pidiendo el modelo y el esfuerzo de la fila. La app la arranca, como mucho, con los de este chat» (`ARRANQUE-r1-kit-ia.md:55`). Las 11 llamadas pidieron `high`, también contra ese paso; el coordinador escribió que creaba cada sesión «at this chat's model/effort» (`decisions.md:4`, `:11`). Seguido, P4, P5, P7 y P8 habrían arrancado en su fila, con el chat ya en xhigh: lo que 2 (c) añade es que el script lo haga cumplir. Con el punto 2 la regla sobra, salvo su «no … launched from another chat», que es una decisión de la persona frente a 2 (a).
- El arnés congelado con defectos (r0 n.º7).
- La plantilla de coordinación pide el chat en Opus 5.5 (`C:/MSG/.claude/runs/_plantilla-coordinacion/PROMPT-COORDINADOR-BATON.md:7`; `PROMPT-COORDINADOR.md:3`, `:25`), y el ARRANQUE de r1, con su id (`ARRANQUE-r1-kit-ia.md:16`). La próxima hoja debería decir Opus 5.6. Su perfil usa alias (`.claude/baton.json:117-125`) y no hay que tocarlo.

## Lo que toca a este repo

- **Q5:** el gate del perfil con la ruta absoluta (`claude plugin validate <ruta del worktree> --strict`) sigue abierto en D-102 (`DECISIONS.md:1256`). Escribir `.claude/baton.json` es de la persona.
- **`grep.exe.stackdump`** en la raíz, sin seguimiento: un volcado de Git Bash que se puede borrar.

## Sin ver en vivo

**Ya visto fuera de las pruebas formales:**
- `usage-limit-wake` y S5 en correctivo-gen, una vez (punto 16).
- `wake-cap`, S8, S9 y S4 en r0, y S7 en r0 y r1, que con los runs anteriores queda medido (punto 16).
- La sesión escribiendo `annotations` y `reviewedHead` en una parte de cierre (r1 P7, `result-P7.md:12-13`).
- `archiveInUse` resuelto en el turno de la persona, y el `rmdir` del worktree: los dos a mano, en el run de 0.6.

**Sin ver todavía:**
- Un implementador, un reviewer o un Critic de un run de baton en Opus 5.6 o Sonnet 5.6 (punto 4).
- Qué bajó el esfuerzo del coordinador de r0 de xhigh a high el 12-15: ningún transcript tiene la llamada (punto 2 d).
- Qué pasó el modelo de una sesión parada de correctivo-gen de Opus 5.5 a 5.6 el 12-21, sin ninguna llamada en su transcript (punto 2).
- Qué opciones da el aviso de la app por una subida por encima del chat, y si una segunda subida de la misma sesión vuelve a preguntar (punto 2 b).
- Un push que llegue al teléfono: r0 pidió 12 y la app respondió «Mobile push requested.» a todos, pero que llegaran lo confirma la persona. El laboratorio no tenía herramienta, y r1 la tenía cargada y no la llamó nunca, ni en sus cuatro escalados (punto 15).
- El lado del coordinador del check 3d: en r1 P7 no corrió el inventario con `--after` (`decisions.md:48`; punto 11).
- `openAhead` (S4 como tal): ningún perfil lo usa, y 2 (b) depende de él.
- `beforePart` como lista con el check de máquina: MSG tiene un solo hook.
- El evento `upgrade` (r0 y r1: `upgrades: []`) y la excepción de un caso de `neverDelegate`.
- La ruta `needs: coordinator`: ninguna fila en r0 ni en r1.
- La skill reintentando `archiveInUse` en un cierre del turno de la persona, y el `rmdir` hecho por la skill. r0 y r1 eran `checkout`, y el run de 0.6 lo hizo a mano con 0.5.0.
- Lo nuevo de esta lista: la carga de la skill de eventos y su relectura tras una compactación (punto 0), la cadena impresa ante un arranque rechazado (1 a), la tercera clase de `cwd`, que espera a la prueba S2 en la app real (punto 1 c), la regla de la lista para `refused` (1 e), las partes que pasan del chat abiertas en el lanzamiento y la subida que espera al turno de la persona (2 b), el techo exigido en cada arranque (2 c), el chat que baja a mitad de run (2 d), el despertar silencioso de un fin de turno sin bloque (8 b), una ronda en Fable por el Agent tool (10 c), la ronda repetida por un gate denegado (10 d), la lectura con `git -C` y el `cd` solo antes de un gate con prefijo, como regla (10 a), el inventario exigido en el `done` (punto 11), el push recordado en cada escalado (punto 15), el brazo de «live work» (16 b) y la calibración de cuota en otra cuenta o plan (4 c).

**Prioridad 1**, por lo que costó a la persona:
1. **Que el coordinador tenga las reglas delante** (punto 0 a). En r1 no las tenía cuando esperó 8 h 08 con FIX-2, ni en sus lapsos con el techo, el archivo, el inventario y el push.
2. **Que un arranque rechazado llegue al final de su cadena** (punto 1 a y b): el script la recuerda y no acepta un `waiting` de arranque sin `status: waiting`.
3. **Que la propuesta avise de que cada subida por encima del chat para el run** hasta que la persona la aprueba, y recomiende lanzar desde un chat al esfuerzo más alto de los implementadores (punto 2 a). Costó 8 h 09 en r1 y 8 h 04 en `fase4a-p7b`. Solo lo evita si la persona relanza, y la de r1 lo había descartado (`settled.md:25`); lo que lo quita sin relanzar es 2 (b), en 0.7.
4. **Los ids de los modelos al día** (punto 4 a): son unas líneas y tocan a todo run desde hoy. Hasta entonces sus implementadores corren en 5.5, y con ellos los reviewers de su misma familia.
5. **El techo leído en cada arranque** (punto 2 c). Habría evitado como mucho tres de los seis primeros turnos parados de r1 (P5, P7 y P8).

La clase de worktree (1 c) espera a la prueba S2 en la app real, y el chat que baja a mitad de run, como el de r0, es de 2 (d).
