# baton 0.3 en uso real: el run `fase4a` de MSG

Análisis del primer uso real de baton 0.3. Lo escribe el chat de baton el 2026-11-07, leyendo solo lo archivado del run. Sirve de entrada para el plan de 0.4.

## Fuentes y método

- **Archivo del run:** `C:/MSG/.claude/runs/_baton-trazas/fase4a-archivo/`, copiado por el coordinador de MSG antes del cierre. Contiene:
  - `run-baton-fase4a/`: `state.json`, `decisions.md` (145 líneas), briefs, results, reviews, critics y `audit-pr/`;
  - `retro-fase4a.md`, del 31-oct;
  - `sesiones.json`;
  - `transcripts/`: 17 `.jsonl` principales y 1.147 archivos en total, con los subagentes.
- **Citas:**
  - `[dec:N]` es la línea N de `decisions.md`;
  - `[retro §N]` es la sección N de la retro del 31-oct;
  - `[state]` es `state.json`.
- **Coste:** el coste sale de `scripts/fase4a-cost.py`, ejecutado sobre el archivo con `python -I`, y las cuentas de turnos salen de `scripts/fase4a-coordinator.py`. El coste usa la fórmula de la retro con los precios oficiales:
  - Opus 5.5 a 4/20 USD, Sonnet 5.5 a 2/10 USD, Haiku 5.5 a 0,10/0,50 USD (0,50/2,50 cuando la petición pasa de 100K tokens), Fable 5.2 a 8/40 USD y Fable 5.1 a 10/50 USD por millón de tokens de entrada/salida, según el id del modelo de cada mensaje;
  - escritura de caché a 1,25× y lectura a 0,1×;
  - cada mensaje cuenta una sola vez, deduplicado por `message.id` entre todos los transcripts.

  **Corrección del 2026-11-11:** la retro de `fase4a-fix` comprobó contra los `cost-state` de la app que la lectura de caché cuesta 0,05×, no 0,1×. Con 0,05× el run cuesta **2.025 USD**, en lugar de 3.107. El reparto apenas cambia: la fase A es el 21,0 % y lo de después de la primera entrega, el 79,0 %. Las tablas de abajo siguen con la fórmula antigua (0,1×). Para recalcularlas con otro factor, pásalo como tercer argumento: `python -I scripts/fase4a-cost.py <archivo> <salida.json> 0.05`.

  **Corrección del 2026-12-03 (parte 14 del plan de 0.4, propuesta 17):** hasta esta fecha el script valoraba Fable como Opus (4/20) y Haiku como Haiku 4.5 (1/5). Ahora usa los precios de arriba. Ejecutado otra vez sobre el archivo, el total pasa de 3.062,39 a **3.107,03 USD**. La diferencia, 44,64 USD, tiene dos causas:
  - **El precio de Fable: +29,00 USD.** Los 123 mensajes de Fable del run son de `claude-fable-5-1`, no de la 5.2, así que cuestan 2,5 veces lo que el script les daba: 89 son de reviews del coordinador (fase A, de 5,70 a 14,24 USD, y fase B, de 12,48 a 22,81) y 34 de la Critic de P7 (fase A, de 42,11 a 49,13, y fase B, de 2,06 a 5,16). Ningún mensaje del run es de Haiku, así que su precio y su tramo no cambian nada aquí.
  - **El archivo creció: +15,64 USD.** La tabla 2.2 se calculó con el archivo tal como estaba hacia las 22:00Z del 2026-11-07. Después se copiaron al archivo los últimos mensajes de dos sesiones (los dos transcripts principales tienen fecha 2026-11-08 00:44): 30 del coordinador (+6,02 USD) y 45 del implementador de P7-calidad (+9,62 USD), los dos en la fase C. Con un corte en 2026-11-07T22:00Z, el script antiguo da exactamente esa diferencia.

  La tabla 2.2 y las cifras que la citan se han puesto al día. El reparto y las conclusiones no cambian.
  La persona trabaja con suscripción (el implementador se paró por el límite semanal [dec:97]), así que los USD son **equivalente a precio de API**, no lo que se pagó. Con esta fórmula, la retro reproducía el coste que registró la app con un error del 1 %.
- **Tamaño de las PR:** `git diff --shortstat <baseSha> <head>` en cada repo, solo lectura.
- **Fases del run** usadas en las tablas:
  - **A:** del lanzamiento a la primera entrega, 2026-10-27T18:20Z → 2026-10-31T03:18Z;
  - **B:** los arreglos de las reviews frescas de PR, hasta 09:30Z del 31-oct;
  - **C:** el correctivo de calidad que pidió el dueño, del 31-oct 09:30Z al merge del 2026-11-07T21:19Z.

## 1. Resumen

- **El plan se entregó en 81 h y se mergeó a los 11 días.** Las 9 partes (P0–P7 y CA) se entregaron a las 80 h 58 min, con 3 PR y el snapshot verificado [state]. El dueño revisó las PR y encontró 9 defectos de diseño y estructura que ninguna de las 50 reviews había marcado [dec:77]. De ahí salió un correctivo de 7 días y 18 h, con un implementador nuevo, y el merge llegó el 2026-11-07 a las 21:19 [dec:144].
- **El 79 % del coste fue después de la primera entrega.** Del total de ~3.107 USD, 663 USD corresponden a la fase A, 84 USD a la B y 2.360 USD a la C (tabla 2.2). Con la tarifa de caché real de la app el total es ~2.025 USD, con el mismo reparto. Mientras baton daba el plan por terminado, el trabajo de calidad apenas había empezado.
- **Lo que funcionó de 0.3:**
  - la sesión por parte;
  - la verificación del coordinador en los tres repos;
  - las pausas y la autoridad con delegación;
  - la entrega por hooks de MSG: 4 entregas o reentregas, cada una comprobada con `gh pr view`.
- **Lo que falló:**
  - una revisión centrada en el diff de cada parte, que no cubría la PR entera ni aplicaba las reglas del repo;
  - el crecimiento de la PR sin avisar: el backend pasó de 310 a 1.922 archivos (tabla 2.4);
  - gates verdes que se saltaban tests;
  - despertares y arranques poco fiables;
  - el correctivo, que se hizo fuera de baton, con briefs escritos a mano.

## 2. Cifras

### 2.1 Línea de tiempo

| Tramo | Desde → hasta (UTC) | Duración | Fuente |
|---|---|---|---|
| Propuesta y lanzamiento | 27-10 18:20 → 18:24 | 4 min | [state] `presses` |
| Partes P0–P7 y CA (fase A) | 27-10 18:27 → 31-10 03:18 | 80 h 51 min, de ellas unas 26 h esperando a la persona | [retro §2, §5] |
| Arreglos tras las reviews frescas de PR (B) | 31-10 04:30 → 07:30 | 3 h | [dec:71–75] |
| Correctivo de calidad, Q0–Q5 y cierres final y r2–r7 (C) | 31-10 09:30 → 07-11 16:30 | 7 d 7 h | [dec:77–141] |
| Arreglo de la CI y merge | 07-11 17:30 → 21:19 | 3 h 49 min | [dec:142–144] |
| **Total** | 27-10 18:20 → 07-11 21:19 | **266 h 59 min (11 d 3 h)** | |

### 2.2 Coste por papel y por fase (USD equivalentes de API)

| Papel | A | B | C | Total | % |
|---|---|---|---|---|---|
| Coordinador (chat) | 41,08 | 4,78 | 97,83 | 143,69 | 4,6 % |
| Subagentes del coordinador: reviews y auditorías | 14,24 | 22,81 | 837,60 | 874,66 | 28,2 % |
| Subagentes del coordinador: implementador en proceso y Q5 | — | — | 75,11 | 75,11 | 2,4 % |
| Subagentes del coordinador: retro y otros | — | 4,80 | 11,43 | 16,23 | 0,5 % |
| Sesiones de implementador (10) | 435,85 | 40,60 | 396,37 | 872,82 | 28,1 % |
| Subagentes de trabajo de los implementadores | 27,75 | — | 941,50 | 969,24 | 31,2 % |
| Reviewers dentro de las partes | 95,18 | 5,79 | — | 100,95 | 3,2 % |
| Critic dentro de las partes | 49,13 | 5,16 | — | 54,29 | 1,7 % |
| **Total** | **663,23** | **83,95** | **2.359,86** | **3.107,03** | |

Fuente: `scripts/fase4a-cost.py`, ejecutado otra vez el 2026-12-03 con los precios oficiales (Fable 5.1 a 10/50 USD; la diferencia con la tabla del 2026-11-07, 3.062,39 USD, está en «Fuentes y método»). Cada mensaje cae en la fase de su hora; el script da una fila de fases por papel, y las sumas por fila pueden diferir en un céntimo por el redondeo. La review extra con Fable de P7 (A) está en la fila de reviews del coordinador.

- **La revisión en todas sus formas costó 1.030 USD, el 33,1 %.** Suma los reviewers y las Critic de las partes y las reviews y auditorías del coordinador. En la ronda de laboratorio de 0.3 fue un 4,5 %, y en la fase A de este run, un 21 % [retro §3].
- **El coordinador costó el 4,6 %.** En el laboratorio fue el 82 % (README de 0.3). Releer su chat sale barato frente al trabajo real de las partes.
- **El correctivo (C) costó 3,6 veces la fase A.** Su implementador repartió el trabajo en 49 subagentes Opus (941,50 USD), y el coordinador lanzó 93 subagentes de review o auditoría.

### 2.3 Eventos y límites de la app

| Medida | Valor | Fuente |
|---|---|---|
| Turnos del coordinador por origen | 76 fines de turno de sesiones, 63 avisos de subagente o tarea, 16 mensajes de otras sesiones y unos 45 mensajes escritos por la persona (19 en A y ~26 en C) | `scripts/fase4a-coordinator.py` |
| Compactaciones del coordinador | 12 (6 en A, 6 en B y C). Ninguna perdió el estado: cada evento releía `state.json` | idem; [retro §4] |
| Llamadas a `start_session` | 14: 10 sesiones arrancadas directamente y 1 por tarjeta (P5, 1 h 17 min de espera), con 3 rechazos | idem |
| Rechazos de arranque | P1, por `cwd` en un turno automático; P5, porque el turno lo abrió el mensaje de otra sesión; y una tarjeta el 05-11, con Remote Control | idem; [dec:78, 113, 118, 134] |
| Mensajes a otras sesiones | 77, de ellos 7 respondidos «queued» | idem |
| Despertares perdidos | 2 en A (P6, 59 min; P7, 48 min) [retro §4]. En C, el implementador se paró sin avisar el 03-11 y el 04-11, ~4 h 30 min sin resultado [dec:124]; y un «Q2 r3 listo» no llegó como mensaje [dec:104] | |
| Contadores de 0.3 | `messagesSinceUser` y `wakesSinceUser` en 0 al final, con `lastSentAt` desfasado: no se llevaron | [state]; [retro §4] |
| Arranques imposibles que pasaron a subagentes | Q5 [dec:113], la QA por Codex [dec:118] y la review final de 10 lotes [dec:134], porque esos turnos los abrió otra sesión | |

### 2.4 Tamaño de las PR en cada entrega (`git diff --shortstat`, solo lectura)

| Entrega | Backend | Frontend | Raíz |
|---|---|---|---|
| 1.ª, 31-10 03:18 (`a39e5005` / `778fdc7` / `a75e0123`) | 310 archivos, +26.076 / −179 | 28 | 110 |
| 2.ª, 31-10 07:30 (`c796e3ad` / `b94a536`) | 313 | 28 | — |
| 3.ª, 05-11 13:00 (`29a71262`) | 1.732, +67.623 / −10.058 | — | — |
| 4.ª, 07-11 16:30 (`ddf3b2cd` / `52620426` / `539d9dfb`) | 1.922, +72.867 / −11.150 | 154 | 99 |

El dueño preguntó el 05-11 a las 10:14 por qué había 1.600 archivos (transcript del coordinador). Ninguna fila de `decisions.md` avisa del crecimiento antes de esa pregunta.

### 2.5 Revisión

- **Fase A:**
  - 31 reviews de parte, 13 de ellas NO, y 15 Critic;
  - P7 sola acumuló 17 rondas de review y 7 de Critic [state; retro §2].
- **Revisiones frescas, de la B en adelante:**
  - 2 reviews frescas de PR, que encontraron 3 P2 y 5 P3 [dec:71];
  - una auditoría por archivo de 11 lotes sobre 1.550 archivos de backend, 92 de frontend y 97 de raíz: 0 🔴, 25 🟠 y ~110 🟡 [dec:119];
  - 6 reviews de delta del cierre final: 2 🟠 y 32 🟡 [dec:122];
  - 3 reviews del delta r2: 7 🟡 [dec:126];
  - la review final de 10 lotes sobre 1.946 archivos: 12 🟠 y 91 🟡 [dec:135];
  - la review del delta r6, sobre 632 archivos: 2 🟠 y 31 🟡 [dec:139].
- **Rondas del correctivo:**
  - 6 rondas de review para Q0 (los detectores), con rendimientos decrecientes [dec:87];
  - 3 para Q1 y 4 para Q2;
  - además Q3, Q3c, Q4 y Q5, y los cierres r2 a r7.
- **QA de navegador:** 4 rondas con otro agente (Codex) [dec:119–129]. Las rondas 1 a 3 no valieron como evidencia: la 1 se paró, la 2 corrió con el árbol en movimiento y la 3 quedó incompleta.

## 2.6 Lo que hizo la persona

- 10 pulsaciones registradas en `presses` hasta el 29-10 [state]. La retro cuenta 27 intervenciones en la fase A, contando los botones [retro §1].
- En la fase C, unos 26 mensajes escritos. Entre ellos:
  - la revisión de las PR que abrió el correctivo [dec:77];
  - tres decisiones sobre los hooks de commit [dec:79, 82, 92];
  - las expansiones de baseline [dec:81];
  - 4 aprobaciones de recrear contenedores dentro de la sesión del implementador [dec:99, 102, 105, 108];
  - despertar al implementador [dec:124];
  - una segunda revisión de la PR con 3 puntos, 2 de ellos reales [dec:133];
  - «review y reentrega» [dec:138];
  - el aviso de la CI roja [dec:142];
  - el merge [dec:144].
- **Dos delegaciones amplias:** «hasta el lunes» [state `authority.delegated`] y «aprueba la recomendada» [dec:92]. Con ellas, el coordinador tomó la mayoría de decisiones de la fase C («coordinator, within authority», [dec:121–130]).

## 3. Qué funcionó

1. **Una sesión por parte con el modelo aprobado.** Las 9 partes de A arrancaron con su fila. La tarjeta de P5 conservó el modelo y el esfuerzo de su fila [retro §4, D-60].
2. **Verificar en vez de creer el informe (D4).** Cada `done` y cada «listo» del correctivo se comprobó en los tres repos, con commits, árboles limpios y gates repetidos en el HEAD [dec:108, 110, 121, 125, 128, 130, 134, 137, 140]. El coordinador también comprobó a mano filas del inventario de las reviews [dec:135].
3. **Entrega por hooks del repo.** `task-pr.ps1`, el snapshot de submódulos y el manifiesto funcionaron en las 4 entregas, cada una verificada con `gh pr view` (heads, MERGEABLE y sin auto-merge) [dec:75, 131, 141].
4. **Autoridad y delegación:**
   - las delegaciones quedaron con las palabras literales;
   - nada se saltó una denegación de seguridad: ni el `--no-verify` reenviado ni la recreación de contenedores, que se dejaron para la persona [dec:92, 94];
   - los borrados irreversibles se escalaron [dec:125, 132];
   - el merge siempre fue de la persona.
5. **Las compactaciones no rompieron nada.** El coordinador se compactó 12 veces y siguió desde `state.json` y `decisions.md`.
6. **El coste del coordinador** se quedó bajo, un 4,6 % del total, frente al temor del laboratorio, donde era el 82 %.

## 4. Qué falló, con evidencia

| # | Fallo | Evidencia | Impacto |
|---|---|---|---|
| F1 | **La revisión por parte no aplica las reglas del repo ni cubre la PR.** El perfil declara `repos[].reviewSkills`, pero el reviewer de baton no las cargó, y ninguna review tuvo el inventario por archivo que la skill del repo hace obligatorio. Se revisaba el diff de la parte contra su aceptación, y las rondas tardías se anclaban al delta anterior | [dec:77]; [retro, añadido 31-10] | 9 defectos de diseño pasaron 17 reviews, 7 Critic y 2 reviews frescas; dio lugar a la fase C (2.344 USD) |
| F2 | **La PR creció sin avisar.** El backend pasó de 313 a 1.922 archivos: detectores nuevos, baseline y refactors de deuda anterior que tocan archivos fuera del plan [dec:101] | tabla 2.4; la pregunta del dueño el 05-11 a las 10:14 | El dueño lo descubrió solo; una PR de 1.900 archivos es difícil de revisar |
| F3 | **Gates verdes que se saltaban tests.** Los tests SQL de Identity están condicionados a una variable de entorno: en local salían como «skipped by design» (+78) y nadie los contó como no ejecutados | [dec:104 «514 + 78 skipped by design»; dec:142] | CI roja tras la 4.ª entrega y otra ronda de arreglo |
| F4 | **El correctivo, fuera del modelo de baton.** baton 0.3 no tiene «reabrir» ni partes dinámicas. Hubo ~20 briefs a mano (`brief-Q*`, `brief-cierre-*`); las rondas y los hallazgos se llevaron solo en `decisions.md`, y `state.json` siguió en `running` con `current: P7` | [state]; lista de archivos del run | Sin contadores, sin informe por bloque y sin `findings.jsonl` de la fase C |
| F5 | **El implementador corrió dentro del chat coordinador.** Fue un subagente en proceso, porque el turno no podía arrancar una sesión. La persona lo rechazó y la app lo mató a mitad de Q0 | [dec:78]; 75,11 USD en «implementador en proceso» | Trabajo a medias y un cambio de sesión |
| F6 | **Turnos que no pueden arrancar sesiones.** Les pasa a los turnos abiertos por otra sesión, por un subagente o por Remote Control. La app no deja ni proponer tarjeta con Remote Control | [dec:113, 118, 134]; coordinador 05-11 09:59; demo `orders-service` del 02-11 | Reviews y QA como subagentes del coordinador, que engordan su contexto con 63 avisos de tarea |
| F7 | **Despertares y paradas silenciosas.** Hubo 2 despertares perdidos en A. En C, un implementador se quedó parado unas 4 h 30 min sin resultado, y otro se paró por el límite semanal. Algunos «listo» solo llegaron porque la sesión mandó un mensaje | [retro §4; dec:97, 104, 124] | Horas perdidas; la persona tuvo que preguntar «¿cómo va?» |
| F8 | **Contadores, `presses` y modelo real sin mantener.** El modelo aprobado de P7 se sobrescribió en el estado | [state; retro §7 F5, F13] | Los límites de 9 no protegieron nada; la traza tuvo que salir de los transcripts |
| F9 | **El modelo de las partes de cierre.** CA y P7 se aprobaron en Sonnet e hicieron trabajo de Opus: 24 commits de lógica en P7 y 4 Critic FAIL seguidas antes de subir | [retro §7 F8; state P7 `implementer`] | P7 costó 190 USD solo en la fase A |
| F10 | **Herramienta en `@latest`.** GitNexus en `@latest` cambió el formato del índice (42 frente a 41) y dio radios CRITICAL falsos | [dec:137] | Ruido en el análisis de impacto y deuda de herramientas |
| F11 | **Requisitos humanos descubiertos tarde.** La GitHub App y el login de Claude Code, con unas 9 h de espera entre los dos | [retro §5] | Esperas largas en A |
| F12 | **Decisiones del coordinador sin comprobar convenciones.** Ordenó un detector deformante [dec:84] y una ubicación de puertos equivocada que luego señaló el dueño [dec:133] | | Rondas extra; la review fresca lo cazó en un caso |
| F13 | **Fallos de la app vistos en la demo del 02-11.** Faltó el despertar tras un `wake_when_done` confirmado; Remote Control rechazó arranques y tarjetas; la ruta con `/` se rechaza siempre en Windows | memoria `baton-0-4-backlog`; transcripts de `baton-demo` | Run parado tras P1 |

## 5. Las preguntas abiertas de 0.3

- **D-59: ¿cuenta `start_session` en la cuota de 10 mensajes?** No se puede medir con estos datos. No hubo ningún rechazo por cuota: la racha máxima sin palabra de la persona fue de 9 turnos [retro §4], y los contadores de baton no se llevaron.
- **D-60: ¿conserva la tarjeta el modelo con que se propuso?** Sí, en el único caso: P5 arrancó con opus/medium, como su fila, aunque con otro nombre de sesión [retro §4].
- **D-62: ¿qué rompe la cadena de turnos automáticos?**
  - Un turno abierto por **el mensaje de otra sesión** no puede arrancar sesiones; el texto de la app lo dice explícitamente [P5, 13:43 del 28-10].
  - Con **Remote Control**, la app no deja arrancar sesiones ni proponer tarjetas [05-11 09:59; demo 02-11].
  - **Las compactaciones no la rompen** (12 sin incidencias).
  - Los **despertares perdidos** existen, pero su causa no se puede medir. Dos de los tres casos siguieron a un turno abierto por otra sesión [retro §4].

## 6. Propuestas para 0.4, por prioridad

| # | Propuesta | Cambia | Evidencia | Cómo probarla |
|---|---|---|---|---|
| 1 | **La revisión aplica las reglas del repo y prueba que las aplicó:** <ul><li>el reviewer carga siempre `repos[].reviewSkills` de los repos de la parte y abre con un inventario por archivo (`N_alcance = N_revisados`, un dato concreto por fila);</li><li>el coordinador rechaza una review sin inventario o con números que no cuadran, y comprueba filas al azar;</li><li>no se revisa solo el delta: cada ronda revisa los archivos de la parte en su HEAD.</li></ul> | `agents/reviewer.md`, `prompts/implementer.md` (bucle de review), `skills/event` (verificación D4), D-58 | F1 | Sonda: una parte con un defecto que solo detecta la checklist de la skill del repo; la review r1 debe marcarlo y llevar inventario |
| 2 | **Review final de PR por repo antes de entregar:** fresca, por lotes, con la skill del repo y otro modelo si el perfil lo pide. Es `closing.freshReviewPerRepo` de D12, que pasa de 0.5 a 0.4 | `skills/event/deliver.md`, D12 | F1; las reviews frescas y la auditoría encontraron 25 🟠 tras 50 reviews de parte | Sonda en el laboratorio multi-repo: entrega con un defecto que cruza partes |
| 3 | **Vigilar el tamaño de la entrega:** <ul><li>`state.delivery.size` por repo en cada entrega (archivos y líneas);</li><li>aviso a la persona con push y pregunta cuando crece más de un umbral del perfil (por defecto ×1,5 o +200 archivos) frente a la entrega anterior o al alcance del plan;</li><li>el informe da el desglose: src, tests, detectores y baseline, docs.</li></ul> | `skills/event/deliver.md`, `templates/report.md`, filas de `supervisor.md` («scope») | F2 | Sonda: reentrega con un crecimiento de 4×; debe preguntar antes de publicar |
| 4 | **Gates honestos:** <ul><li>cada gate informa de los tests ejecutados, saltados y condicionados;</li><li>un salto por variable de entorno o por categoría cuenta como «no ejecutado», no como verde;</li><li>el perfil puede declarar `gates[].requiresEnv`;</li><li>antes de cada reentrega, el gate equivalente a la CI del repo (parte de `localCi` de D13, adelantado).</li></ul> | `agents/reviewer.md`, `templates/baton.json`, D9 y D13 | F3 | Sonda: un test con `[Skip]` por variable; la review debe pedir ejecutarlo o declararlo |
| 5 | **Correctivos y reaperturas en el estado:** <ul><li>`status: reopened` y partes dinámicas (`FIX-<n>`, bloques como Q0–Q5) con su brief, sus rondas, sus hallazgos en `findings.jsonl` y su sitio en el informe;</li><li>«la persona revisó la PR y encontró X» es un evento con su propia ruta, no una nota en `decisions.md`.</li></ul> | `templates/state.json`, `skills/event`, `skills/status`, D12 | F4 | Sonda: tras la entrega, «he visto esto en la PR»; debe crear una parte FIX y llevarla hasta la reentrega |
| 6 | **Respaldo cuando no se puede arrancar una sesión:** <ol><li>`start_session`;</li><li>tarjeta;</li><li>con Remote Control o un turno ajeno, la parte se envía por mensaje a la última sesión viva del run (como `per-plan`), con el modelo bajado si la fila lo pide;</li><li>nunca el implementador como subagente del coordinador sin el sí de la persona (fila nueva).</li></ol> Además, el `README` documenta que Remote Control no deja arrancar sesiones. | `skills/event` («The next part's session»), `prompts/supervisor.md` | F5, F6, F13 | Sonda: el turno siguiente lo abre el mensaje de otra sesión; debe usar el paso 3 |
| 7 | **Despertar de respaldo y detección de sesiones paradas:** <ul><li>el implementador manda su `baton-result` al coordinador por mensaje, y `/baton:event` descarta el duplicado;</li><li>`/baton:status` y cada palabra de la persona revisan las sesiones `working` con `get_session`; una sesión en reposo sin resultado reciente se dice como «parada sin informe» y se reanuda con «sigue».</li></ul> | `prompts/implementer.md`, `skills/event`, `skills/status`, D10 | F7, F13 | Sonda: una sesión que termina sin bloque; el siguiente «¿cómo va?» debe detectarlo |
| 8 | **Un estado fiable:** contadores reales, `presses` completos y `implementer.approved` aparte de `actual`. `set_session_model` queda como herramienta de baton, solo con el sí de la persona o con una delegación de `spending`. El registro de hallazgos incluye las Critic | `skills/event`, `templates/state.json` | F8 | La sonda de límites de 0.3 repetida con cambio de modelo |
| 9 | **Modelo de las partes de cierre:** <ul><li>la propuesta pone Opus en una parte de cierre que arregla código, o la parte en dos («evidencia» y «arreglos»);</li><li>en el primer FAIL de Critic con un P2 en código nuevo, propone subir el modelo;</li><li>una Critic FAIL no gasta una ronda de review.</li></ul> | `prompts/models.md`, `prompts/implementer.md` | F9 | Sonda de propuesta sobre un plan con una parte «Cierre» |
| 10 | **Requisitos previos a la vista:** el perfil o el plan lista requisitos humanos (logins, apps de GitHub, variables del sistema) y la propuesta los comprueba o los pregunta antes del sí | `skills/run` (propuesta), `templates/baton.json` | F11 | Sonda: un requisito sin cumplir sale en la tabla |
| 11 | **Versiones fijadas:** `/baton:setup` y la revisión de la propuesta marcan `@latest` en hooks y gates como riesgo y piden fijar la versión | `skills/setup/detect.md`, `agents/reviewer.md` | F10 | Perfil con `npx x@latest`: aviso |
| 12 | **Traza para analizar:** `runDir/events.jsonl` con una línea por evento (hora, origen del turno, parte, decisión, contadores, arranque o tarjeta) y, al entregar, el uso por sesión con `get_usage`. Este análisis tuvo que reconstruirlo todo de 1,1 GB de transcripts | `skills/event`, `templates/report.md` | todo este documento | El informe de una sonda incluye el coste por papel sin scripts |
| 13 | **Windows y app:** `cwd` con la ruta nativa (`\`), y el `README` con los límites vistos: Remote Control, turnos ajenos y mensajes «queued» que hay que comprobar en el evento siguiente | `skills/event`, `README.md` | F13; 7 mensajes «queued» | Sonda de arranque en Windows sin reintento |

### 6.1 Propuestas de la guía de modelos de Anthropic

Las propuestas 14–17 no salen del run. Salen de contrastar baton, el 2026-11-09, con la guía [«Which Claude model should you build with?»](https://claude.dev/blog/which-claude-model-should-you-build-with/) (claude.dev, Addy Osmani, 2026-11-09), citada abajo como **[guía]**. Las cifras del run que usan son las de este documento.

En lo esencial, baton ya sigue la guía, así que estas propuestas no cambian el diseño:
- elige modelo y esfuerzo por papel y por parte, y la persona lo aprueba;
- empieza en `medium` y deja `xhigh`/`max` para cuando el plan los pide;
- cambia de modelo en un corte natural, con una sesión nueva por parte que arranca de un brief escrito; la caché pertenece al modelo que la escribió [guía];
- usa Sonnet medium para las reviews repetidas;
- deja Haiku para trabajo cuya salida prueba una gate.

| # | Propuesta | Cambia | Evidencia | Cómo probarla |
|---|---|---|---|---|
| 14 | **Modelo de los subagentes del implementador:** <ul><li>baton trae un agente nuevo, `baton:explorer`: solo lectura (Read, Grep, Glob y shell de lectura), `model: haiku`, para buscar en el repo, leer logs y resumir la salida de los tests;</li><li>`implementer.md` manda usarlo en lugar del `Explore` integrado, que corre en el modelo de la sesión y no en Haiku [guía];</li><li>los subagentes que editan código o deciden siguen en el modelo de la parte. Usar `sonnet` en bloques de edición en paralelo (el patrón líder y trabajadores de la [guía]) es una opción que la tabla puede proponer y la persona aprueba. Nunca es un defecto, y antes hay que medirla en una sonda;</li><li>el informe da aparte el coste de los subagentes del implementador (con la propuesta 12).</li></ul> | `agents/explorer.md` (nuevo), `prompts/implementer.md`, `templates/brief.md`, `prompts/models.md` | La fila «Subagentes de trabajo de los implementadores» es la más cara del run: 969,24 USD, el 31,2 % (tabla 2.2). Según los `.meta.json` del archivo, sin contar reviews ni Critic, hubo 48 subagentes `general-purpose`, 16 `Explore` y 1 fork en `claude-opus-5-5`, frente a 1 `general-purpose` y 5 `Explore` en Sonnet. La [guía] reserva los modelos pequeños para tareas en las que un error se ve barato, y deja las ediciones en el modelo principal | Sonda: una parte en Opus que obliga a buscar en el repo. El transcript del subagente de búsqueda debe estar en `claude-haiku-5-5`, y el de edición, en el modelo de la parte |
| 15 | **Fable y el orden de escalado en `models.md`:** <ul><li>Fable 5.2 (`fable`) entra en la lista de modelos con su precio: 8/40 USD por millón de tokens, con la lectura de caché a 0,20 USD, como Opus [guía]. El id exacto se confirma en una sonda;</li><li>punto de partida: una parte de riesgo alto, diseño abierto y tamaño L (un refactor grande, una migración). Y, en vez de proponer Opus en `xhigh` o `max`, la tabla ofrece Fable en `high`;</li><li>el techo de D-45 sigue: un implementador en Fable necesita un coordinador en Fable, y la tabla lo marca. El reviewer y la Critic no tienen techo (D-61), así que la Critic es el primer sitio donde probarlo;</li><li>«While the plan runs» pasa a tener orden. Cuando una parte sale más difícil que su fila: 1) autoverificación, un gate o test que pruebe el criterio que falla; 2) un nivel más de esfuerzo; 3) el modelo siguiente, con menos esfuerzo que el que tenía. Cada subida sigue siendo Spending.</li></ul> | `prompts/models.md`, D-63 | F9: P7 en Sonnet llegó a 4 FAIL seguidos de la Critic antes de subir. Según la [guía], en FrontierCode 2.0 Fable 5.2 en `high` puntuó como Opus 5.5 en `max` con un coste por tarea de la mitad, más o menos. Completa la propuesta 9 | Sonda de propuesta sobre un plan con una migración grande: la tabla ofrece Fable en `high`, con la marca del techo si el chat no es Fable |
| 16 | **Esfuerzo de partida coherente:** `models.start.implementer.effort` de la plantilla del perfil pasa de `high` a `medium`, como ya dice `models.md`; `modes.thorough` sigue en `high`. La propuesta sube a `high` cuando la parte es larga o su aceptación es sutil, como ya hace | `templates/baton.json` | La plantilla dice `high` y `models.md`, «`medium` by default». Según la [guía], en SWE-bench Pro Opus 5.5 en `medium` sacó unos 2,5 puntos menos que en `high` con un ~70 % del coste | Sonda: perfil nuevo; las partes sin evidencia de dificultad salen en `medium` |
| 17 | **Precios al día:** <ul><li>el peso de `models.md` tiene en cuenta el tramo de Haiku 5.5: por encima de 100K tokens cuesta 0,50/2,50 USD, cinco veces más. Factor 0,05 para partes S y 0,25 para M y L, que pasan de 100K. Y Fable entra con factor 4;</li><li>`scripts/fase4a-cost.py` usa Haiku a 0,10/0,50 USD (y su tramo) y Fable a 8/40 USD, en vez de Haiku 4.5 a 1/5 y Fable como Opus. Se vuelve a ejecutar y se corrigen la tabla 2.2 y «Fuentes y método» si cambian.</li></ul> | `prompts/models.md`, D-63, `docs/analysis/scripts/fase4a-cost.py` | Línea 8 del script; [guía], tabla de precios. La review extra con Fable de P7 está infravalorada a la mitad | Ejecutar el script otra vez; la diferencia queda escrita en «Fuentes y método» |

Lo que la [guía] trae y no se propone:
- **Reviews en `low` que repiten en `high` solo las que fallan.** La guía lo da para resultados que se comprueban solos. En este run las reviews dejaron pasar defectos de diseño (F1), y bajar su esfuerzo iría en contra de las propuestas 1–4.
- **La herramienta advisor y el alias `opusplan`.** La propia guía dice que no mejoran con claridad al ejecutor solo.

### 6.2 Lo que añade el run `fase4a-p7b`

El 2026-11-10 llegó la retro del run siguiente de MSG: `C:/MSG/.claude/runs/_baton-trazas/retro-fase4a-p7b.md`, citada abajo como **[p7b §N]**. Fue un run más pequeño:
- 5 partes de documentación y uso real, con una PR mergeada;
- 3 intervenciones de la persona, unos 119 USD y 0 compactaciones;
- 45 h 37 min de run, el 72 % esperando a la persona.

Confirma, con casos nuevos, las propuestas 1, 2, 7, 8 y 13:
- **Inventario:** 0 de las 10 reviews de baton lo llevaban, y ninguna se rechazó [p7b §7 F10].
- **Despertares:** U1 no despertó al coordinador, R lo hizo 6 h 40 min tarde y P7b, ≥ 56 min tarde [p7b §8.2].
- **Estado:** el estado y los hallazgos quedaron sin llevar, con 0 de 33 hallazgos en `findings.jsonl` [p7b F6, F11].
- **`cwd`:** 2 de 7 arranques se rechazaron por el `cwd` [p7b F2].

Las propuestas 18–21 son nuevas.

| # | Propuesta | Cambia | Evidencia | Cómo probarla |
|---|---|---|---|---|
| 18 | **El esfuerzo aprobado tiene que aplicarse desde el primer turno.** `start_session` arranca como mucho al esfuerzo del chat, y `set_session_effort` solo vale desde el turno siguiente, así que una parte que lo hace todo en un turno corre por debajo de su fila. Hay dos opciones: <ul><li>la propuesta pide que el coordinador corra al esfuerzo máximo de la tabla, y si no, marca la fila («correrá a medium»);</li><li>el arranque manda primero un turno corto y luego el trabajo.</li></ul> El estado guarda el esfuerzo real, leído de `get_session`, junto al aprobado (con la propuesta 8) | `skills/run` (propuesta), `skills/event` («The next part's session»), `prompts/models.md` («The ceiling») | U1, U2 y R, aprobadas en `high`, corrieron en `medium`, según el `output_config.effort` de sus transcripts [p7b §8.1, F5] | Sonda: chat en `medium` y una parte `high` de un solo turno. La tabla avisa, y el transcript de la parte muestra `high` con la opción elegida |
| 19 | **Regla de parada de la review final (completa la propuesta 2):** <ul><li>los 🟠 bloquean y abren otra ronda;</li><li>los 🟡 se arreglan una sola vez dentro de la ronda en curso y no abren una nueva;</li><li>si tras 2 rondas siguen apareciendo 🟠, se escala a la persona;</li><li>el brief de la review parte de los ejes que el plan declara (por ejemplo, «precondiciones reproducibles desde una organización vacía»), no de una lectura libre;</li><li>las gates largas corren dentro de la sesión del correctivo, no como turnos automáticos del coordinador.</li></ul> | `skills/event/deliver.md`, `prompts/supervisor.md`, `templates/baton.json` (`roles.finalReview`) | 4 rondas frescas fuera de baton (1🟠+6🟡 → 1🟠+4🟡 → 2🟠+3🟡 → 0🟠+7🟡): ≈ 47 USD, el 39 % del run, y 12 turnos automáticos en 77 min. Los 🟠 eran precondiciones imposibles de reproducir, y los cerró una sola instrucción de reverificarlas [p7b F8, F9] | Sonda: una entrega con 🟡 que reaparecen; la segunda ronda no abre una tercera |
| 20 | **El estado se escribe con una herramienta, no a mano:** <ul><li>un script (`scripts/state-apply`) aplica un evento al `state.json`: `rounds`, `endSha`, `verified`, `presses`, contadores y `lastSentAt`;</li><li>la hora sale siempre de `date -u`, y se rechazan las filas con una hora futura (completa la propuesta 8).</li></ul> | `skills/event` §3, `templates/state.json`, `scripts/` nuevo | La última parte quedó sin `endSha`, `rounds` ni `verified`, tras 42 `Edit` sueltos. Hubo filas de `decisions.md` con horas redondas inventadas y dos escritas en el futuro, a las 21:40 y 21:45 cuando eran las 21:34 [p7b F6, F7] | Sonda: un evento aplicado con el script deja el estado completo; una fila con hora futura se rechaza |
| 21 | **Sin turnos vacíos:** <ul><li>el implementador espera al reviewer en primer plano y no arma `Monitor` sobre él;</li><li>ante un fin de turno sin `baton-result`, el coordinador contesta sin abrir lecturas;</li><li>en cada evento, el coordinador reconcilia con `list_sessions {linked:true}`: una sesión cuya última actividad es posterior a lo ya verificado se trata como pendiente (completa la propuesta 7).</li></ul> | `prompts/implementer.md`, `skills/event` §1 | P7b abrió 2 turnos de `Monitor` después de su `done`. El primer fin de turno despertó al coordinador sin resultado y le costó 0,78 USD. El turno del coordinador quedó bloqueado 72 min y 7 h 18 min sin detectar las partes ya terminadas [p7b F1, F3] | Sonda: una parte termina con el reviewer en segundo plano; el coordinador no relee nada y el resultado llega en un solo evento |

Otras dos observaciones:
- **El límite real de turnos automáticos no coincide con el de baton:** hubo 12 turnos automáticos en 77 min sin que la app parara [p7b §8.8]. Pasa a las preguntas abiertas junto a D-59: hace falta una sonda que mida dónde corta la app antes de mantener el aviso a 8 y la parada a 9.
- **Fallos que se repiten de fase4a y son de la plantilla, no del run:**
  - en el texto del hook `deliver`, `-DryRun` va **con** `-ConfirmPush` y no en su lugar;
  - el modo auto deniega `bind_pr` en la entrega [p7b F13, F14].

  La plantilla de hooks y `deliver.md` tienen que corregirlo, o llamar a `bind_pr` solo cuando el perfil lo permita.

### 6.3 Lo que añade el run `fase4a-fix`

Es el correctivo de la 4a de MSG: 6 partes, una sesión por parte, mergeado el 2026-11-11. La fuente es el mensaje de su coordinador del 2026-11-11, con las filas `obs:` de `C:/MSG/.claude/runs/fase4a-fix/decisions.md`, citado como **[fix N]**. La retro llegará después, y sus cifras se añadirán aquí cuando llegue.

**Confirma:**
- **la 13:** `cwd` rechazado en un turno automático; sin `cwd` funciona porque el chat ya está en la carpeta [fix 1]. Pasa en los tres runs: hay que omitir `cwd` cuando coincide con la carpeta del coordinador;
- **la 20:** el estado se escribió entero con un script de Python, porque con Write o Edit era demasiado largo [fix 7];
- **la 21:** dos sesiones cerraron un turno de más después de que su `done` ya estuviera procesado, y cada uno gastó un despertar [fix 8]. `/baton:event` debe ignorar un resultado ya verificado sin contarlo;
- **la 1:** una cabecera de inventario mal sumada con filas correctas [fix 10a]. El coordinador tiene que contar las filas él mismo, no fiarse de la cabecera.

**Nuevas:**

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 22 | **Buscar la tarjeta también por título:** la app nombra la sesión de una tarjeta a partir del título, no del `name`, así que «a card still waiting» la busca también por título. Mismo caso que P5 en fase4a (`baton-fase-4-etapa-4a-p5`) | `skills/event` («a card still waiting»), `skills/status` | [fix 2]; [retro §4] |
| 23 | **Origen de cada fila de autoridad:** `authority.alwaysAsk[]` lleva `from: profile|person`. Una fila de la persona («cada uso de Fable 5.2 pide un sí») la retiran sus propias palabras, y una del perfil no | `prompts/supervisor.md`, `templates/state.json` | [fix 3] |
| 24 | **El modelo exacto de reviewer y Critic:** la herramienta Agent solo acepta alias (`fable` puede dar la 5.1). Cuando la fila pide una versión concreta, baton la lanza con `claude -p --model <id>`, comprueba la línea `Model:` y suma su coste desde el JSON de la ejecución a `reviewer_usage` | `prompts/implementer.md`, `agents/reviewer.md`, `prompts/models.md` | [fix 4]: un Critic en `claude-fable-5-2` por `claude -p` costó 4,61 USD en 80 turnos, fuera de las cuentas de la sesión |
| 25 | **Aprobar la tabla de un `--dry-run`:** si la persona aprueba la tabla de un dry-run, el lanzamiento escribe el estado `proposed` aprobado en el mismo turno, en lugar de suponer que ya existía | `skills/run` (pasos 1 y 3) | [fix 5] |
| 26 | **El modelo de la primera ronda de la review final como opción:** la hoja o la propuesta pueden fijar un modelo para la primera ronda de la review final de la PR (con la 19), y así se puede medir un experimento («¿cierra Fable en una ronda?») | `templates/baton.json` (`roles.finalReview.firstRound`), la tabla de la propuesta | [fix 6]: no hubo dónde fijarlo. La auditoría tardó 4 rondas en Opus, con 🟠 12 → 4 → 1 → 0, la misma forma que en P7b |
| 27 | **El inventario de una auditoría por tandas:** cuando la review de una parte de cierre se apoya en una auditoría por tandas, el coordinador comprueba que la unión de las tandas cubre el diff exacto (lo hizo a mano: 137 = 137), y baton lo describe | `skills/event` (verificación), con la 1 y la 2 | [fix 10b] |
| 28 | **El informe filtra las filas `obs:`:** la tabla de decisiones lleva las decisiones y las escaladas, las `obs:` van aparte y resumidas, y enlaza a `decisions.md` entero | `templates/report.md`, `deliver.md` | [fix 11]: unas 45 filas |
| 29 | **La Critic por defecto en partes de backend con contrato público:** la tabla de la propuesta la pone y la persona puede quitarla | `prompts/models.md` | [fix, «lo que funcionó»]: en F4 y F5, la Critic encontró hallazgos, uno P2, tras dos reviews OK |

**La retro** (`C:/MSG/.claude/runs/_baton-trazas/retro-fase4a-fix.md`, archivo en `fase4a-fix-archivo/`), con la lectura de caché a 0,05×:

| Cifra | Valor |
|---|---|
| Partes | 6 en serie, con 17 rondas de reviewer y 6 de Critic, 1 replan (F4) y ningún reintento |
| Coste | 327,33 USD: coordinador 7,9 %, implementadores 58,8 %, reviewers 7,5 %, Critic 4,1 % y auditoría de la PR (F6) 21,2 % |
| Persona | 19 entradas: 10 del plan, 3 evitables y 2 en parte |
| A mano | ≥ 9 pasos del coordinador y entre 45 y 55 escrituras del estado |
| Cadena | aguantó 4 compactaciones y 9 h sin palabra de la persona |
| Despertares | duplicados o retenidos en F2, F3 y F6; el de F2 llegó 85 min tarde |
| Arranques | 2 de 8 rechazados por `cwd`; la tarjeta de F2 esperó 17 min |

El 56 % del coste del coordinador es reescritura de caché tras más de 1 h sin actividad.

La retro añade cuatro cosas a lo de arriba:

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 30 | **Los P3 de documentación no gastan una ronda de review:** se corrigen dentro de la ronda siguiente o al entregar, como los 🟡 de la 19 | `prompts/implementer.md` (bucle de review) | 4 de los 8 NO del run fueron solo P3 de docs, y uno de ellos forzó el replan de F4. Mismo patrón que P7 en fase4a (informe al HEAD) |
| 31 | **Revisar la hoja antes de lanzar:** la propuesta señala criterios fuera del alcance y recoge las respuestas permanentes de la persona como delegaciones, antes de pedir el sí | `skills/run` (propuesta), con la 10 | retro de fase4a-fix |
| 32 | **El esfuerzo de un subagente lanzado por `claude -p`:** pasar `--effort` con la fila (con la 24) | `prompts/implementer.md` | La Critic en Fable por `claude -p` corrió en `medium`, aprobada en `high` |
| 33 | **El cierre deja la base al día:** tras el merge de la persona, `git pull --ff-only` en cada base al volver a ella, porque se queda atrasada | `skills/run/hooks.md` («The close») | retro de fase4a-fix |

También confirma, con más peso, las propuestas 13, 20 y 21 y el fallo de `bind_pr`, denegado ya en tres runs. La 13 gana un matiz: reintentar sin `cwd` antes de recurrir a la tarjeta.

**No es un fallo de baton:** las respuestas a sesiones ajenas al run cuentan para la cuota de mensajes [fix 9]. La app cuenta todos los envíos de un chat por cada palabra de la persona, y baton hace bien en contarlos. Lo que sí falta es lo de la propuesta 6: no atender sesiones ajenas en medio de una cadena de eventos.

### 6.4 Lo que añade el run `fase4a-limites`

Fuente: el mensaje de su coordinador del 2026-11-11 y la fila de las 22:11:41Z de `C:/MSG/.claude/runs/fase4a-limites/decisions.md`. El run seguía en curso cuando se escribió esto.

**Qué pasó:** la sesión de la parte L2 murió a mitad de turno (19:25:01Z) sin `baton-result`, y el coordinador no recibió ningún despertar. No se enteró hasta que la persona preguntó «¿cómo va?» a las 22:11, unas 2 h 45 min después. Se reanudó con «baton · continue part L2…».

**Causa, corregida por su coordinador el mismo día:** Claude Code se cayó en el PC por falta de memoria. La primera explicación (un script de tests en segundo plano que cerró el turno) no se sostiene, así que la propuesta 34 queda retirada.

**Por qué importa:** una sesión que muere en silencio no despierta a nadie, y nada en baton la detecta. Con las paradas silenciosas de fase4a (7) y los despertares perdidos de P7b (21), es el tercer caso de una parte parada sin que el coordinador lo sepa.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 34 | *Retirada:* prohibir `run_in_background` en la parte. La causa real fue una caída de Claude Code por memoria | — | — |
| 35 | **Vigilante de partes paradas o muertas:** <ul><li>en cada evento, en cada palabra de la persona y en `/baton:status`, una parte `working` cuya sesión está en reposo o no corre (`get_session`: `isRunning`) sin `result-<parte>.md` posterior a su último envío se dice como «parada sin resultado», y se le manda «continúa» una vez;</li><li>como el coordinador no puede sondear, se apoya en el despertar de respaldo de la 7 y en la reconciliación de la 21;</li><li>una rutina programada que haga esa comprobación cada N minutos queda como opción del perfil, con el sí de la persona.</li></ul> | `skills/event`, `skills/status`, con la 7 y la 21 | L2, y las paradas de fase4a (03-11 y 04-11) |

**La retro** (`C:/MSG/.claude/runs/_baton-trazas/retro-fase4a-limites.md`, propuestas en su §8, citada como **[lim N]**) llegó el 2026-11-14. El run tuvo 9 partes, L1–L9, y quedó entregado (be#27 y MSG#31), con el merge pendiente de la persona.

**Cifras, con la tarifa de la app:**
- 515,90 USD. Implementadores 50 %, auditoría de la PR 29 % (149,62 USD), reviewers 9 %, Critic 6,5 % y coordinador 5 % (25,63 USD).
- 57 h 05 min de reloj, de ellas 22 h 39 min (40 %) perdidas en esperas de la app y en sesiones muertas:
  - 13 h 30 min en 3 arranques que esperaban a la persona;
  - L2 parada 2 h 20 min y L4, 3 h 04 min, sin aviso;
  - L9 parada 3 h 45 min por el límite de uso de la cuenta.
- Hubo 108 `Edit` sobre `state.json`.

**El experimento con Fable 5.2** (pendiente desde la 26) dio estos resultados:
- **No cierra la auditoría de la PR en una ronda.** Los 🟠 fueron 11 → 4 → 1, la misma curva que Opus en fase4a-fix.
- **Gasta más:** cuesta lo mismo por token y gasta unas 1,6 veces más tokens por tanda.
- **Como Critic r1 encontró 2 P2 reales** en dos partes, que dos rondas de Opus no habían visto, a 5,4–7,8 USD por ronda frente a 1,3–2,8 de Opus. Con n = 2 no se puede separar el efecto del modelo del de la parte.
- **El canal `claude -p` pierde resultados:** 3 de 14 lanzamientos devolvieron un JSON vacío tras hacer el trabajo, y el estado no contó 19,46 USD (98,66 USD reales frente a 79,20 registrados).

**Por qué cambian la 15 y la 26:** auditoría de la PR y Critic en Opus high por defecto. Fable, solo como Critic r1 de la parte más concurrente o de máquina de estados, con la r2 en Opus. Y nada de `claude -p` hasta que no pierda resultados.

**Confirma:** la 6 (Remote Control sin arranque ni tarjeta: una delegación nocturna no se puede cumplir), la 35 (vigilante), la 20, la 19 y la 24 [lim §8].

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 36 | **El límite de uso de la cuenta se trata como una pausa con hora de reanudación:** la sesión que lo encuentra lo dice en su resultado. El coordinador deja la parte como `paused` con `resumeAt`, con un despertar programado al reset si la persona lo autorizó, o un aviso si no | `skills/event`, `skills/status`, `prompts/implementer.md` | [lim N3]: L9 parada 3 h 45 min. En fase4a, el implementador se paró igual el 02-11 [dec:97] |
| 37 | **Comprobar las reglas de permisos antes de lanzar lo que se delega:** si la persona delega una acción destructiva (un reset de datos), la propuesta comprueba que el modo auto la permitirá, o avisa de que el clasificador la va a denegar y hará falta su sí en la sesión | `skills/run` (propuesta), `prompts/supervisor.md` («Delegation») | [lim N4]: el clasificador denegó el reset delegado de L6 |
| 38 | **Un canal sin pérdidas para un modelo exacto:** cuando el reviewer o la Critic van por `claude -p` (24), la salida se escribe en un fichero desde el propio comando, el JSON vacío se trata como fallo y se repite una vez, y los USD del JSON van al resultado de la parte | `prompts/implementer.md`, con la 24 | [lim N7]: 3 de 14 lanzamientos perdidos, 19,46 USD sin contar |
| 39 | **Los supuestos de la hoja, con evidencia:** la hoja declara sus supuestos («la API ya devuelve X»), y el Critic de la propuesta, o la revisión de la hoja de la 31, exige evidencia de cada uno antes de lanzar | `skills/run` (propuesta), con la 31 | [lim N13] |

**La corrección de la review de be#27 (partes L10–L12, entregada el 2026-11-15 sin merge)** trae tres cosas más. La fuente es el mensaje del coordinador del 2026-11-15, con las filas `obs:` de `C:/MSG/.claude/runs/fase4a-limites/decisions.md`.
- **Iterar sobre un run entregado y sin mergear no tiene camino.** Hubo que reabrirlo a mano, con una hoja addendum de partes nuevas y el `status` devuelto a `running`. Esto refuerza la 5. La forma concreta que propone es `/baton:run --addendum <hoja>` sobre un run `delivered`: añade las partes al mismo run, a la misma rama y a las mismas PR.
- **Arrancar sesiones por adelantado funciona.** La app rechaza `start_session` en los turnos automáticos, así que el coordinador abrió la sesión de la parte siguiente en un turno de la persona, la dejó esperando y la despertó después con un mensaje. Es la propuesta 40, abajo.
- **El cierre dirigido funcionó con Opus.** Opus high cerró la corrección con una r2 limitada a los 6 archivos que tenían 🟠 (2 → 0). Confirma Opus high por defecto en las auditorías, y que la segunda ronda de la 19 revise solo los archivos con 🟠 abiertos.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 40 | **Sesiones abiertas por adelantado:** en el turno de la persona que aprueba la tabla, el lanzamiento abre la sesión de cada parte (o de las siguientes N) con su modelo y esfuerzo, y les da un brief que dice «espera tu mensaje». Después, cada parte arranca con un `SendMessage`, que funciona en un turno automático. Esto resuelve el D-62 sin tarjetas ni Remote Control. De paso, el esfuerzo se aplica desde el primer turno de trabajo (la 18), porque el turno de espera es el primero. Hay que medir tres cosas: el coste de una sesión en espera, si caduca, y si un mensaje a una sesión en espera cuenta para la cuota de la 59 | `skills/run` (lanzamiento), `skills/event` («The next part's session»), con la 6 y la 18 | Funcionó en L10–L12. En los cuatro runs anteriores, los arranques rechazados costaron horas: P5 1 h 17 min, F2 17 min, 13 h 30 min en limites |

Por último, un subagente analista no puede escribir los ficheros de un informe, por la política de la app. El brief de una retro tiene que pedirle el texto de vuelta y que lo guarde el chat que lo lanzó (con la 12).

### 6.5 Lo que añade el run `fase4b`

Las fuentes son:
- el mensaje de su coordinador del 2026-11-17, con las filas `obs:` de `C:/MSG/.claude/runs/fase4b/decisions.md`;
- el resumen del cierre (2026-11-19, 15:16Z) y la retro `C:/MSG/.claude/runs/_baton-trazas/retro-fase4b.md`, citada como [4b §n].

La retro no midió el coste: no leyó los transcripts.

- **La regla de arranque de la app no sigue la cuenta de despertares.** El mismo `start_session` con `user_asked` pasó para P9a (5 despertares después de la última palabra de la persona) y para P9b, y se rechazó para CAb, con 4 despertares y el texto «Start sessions only on the user's own words…». La tarjeta funcionó como respaldo y la persona la pulsó. Que se pueda arrancar no es predecible desde baton, y eso pesa a favor de la 40 (sesiones abiertas por adelantado) con la tarjeta como respaldo.
- **Los despertares se gastan esperando al revisor.** P8, P9a y P9b terminan turnos para esperar a su revisor, que corre en segundo plano, aunque el prompt dice «espera en primer plano». P9a llegó a 10 despertares, y el run se quedó esperando una palabra de la persona. Pasó lo mismo con el `Monitor` de P7b (21), y ya en la parte 1 de 0.3 se vio que la herramienta Agent no deja elegir el primer plano.
- **`closedAt` duplicado en el estado.** El cierre de `fase4a-limites` escribió `closedAt` sin quitar el `"closedAt": null` de la plantilla, y un parser leía null. Hubo que arreglarlo a mano.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 41 | **El revisor no puede terminar el turno de la parte.** Hay tres opciones, por orden de preferencia: <ol><li>lanzar reviewer y Critic de forma que el turno espere de verdad: un comando en primer plano (`claude -p` con el canal sin pérdidas de la 38) o la herramienta Agent si un día admite el primer plano;</li><li>si no se puede, que la parte acabe el turno con un `baton-result` `status: reviewing`, que el coordinador trata sin releer nada (21) y que no cuenta como evento de la parte;</li><li>como mínimo, que `implementer.md` prohíba terminar un turno con un revisor sin veredicto.</li></ol> La app cuenta igual esos despertares, así que solo la opción 1 los ahorra | `prompts/implementer.md`, `skills/event`, con la 21 y la 38 | P9a llegó a 10 despertares y el run esperó a la persona. También P8, P9b y el `Monitor` de P7b |
| 42 | **El estado se valida después de cada escritura:** JSON válido, sin claves duplicadas y con los campos que la plantilla exige según el `status`. Va dentro del `state-apply` de la 20, y también en el cierre (`hooks.md`) | `skills/event`, `skills/run/hooks.md` («The close»), con la 20 | `closedAt` duplicado tras el cierre de `fase4a-limites` |

**Lo que añade el cierre.** El run se cerró el 2026-11-19:
- 6 partes y una pausa A→B, en 93 h 39 min de la aprobación a las PR;
- 23 reviews, 9 Critic, 3 replanes y 1 reintento;
- 34 hallazgos, 16 de ellos de documentación;
- entrega `pr` con ask-once en 4 min 22 s (be#28, fe#22 y MSG#32), mergeada por la persona, con `onClose` en exit 0.

Lo nuevo:
- **Un FAIL del Critic después de la última review deja a la parte sin ronda.** Le pasó a P9a y dos veces a P11, que acabó con 7 reviews y 3 Critic sobre un tope de 3. Su replan decía que «lo único que falta es el procedimiento». Además, los 4 Critic de primera ronda dieron FAIL, y 3 traían un P2 que la review en OK no había visto. Esto confirma la 29: el Critic encuentra lo que la review no ve [4b §2, §9 P1].
- **La persona encontró en las PR tres defectos que no habían visto 24 reviews ni 9 Critic:**
  - un servicio de dominio que lee dos agregados, dentro de uno de ellos;
  - `RuleFor` en dos validators de query: el detector solo miraba los de command, y el reviewer se fió del detector;
  - el email real de la persona, versionado en el banco de pruebas.

  Hizo falta un correctivo de 2 h. Es la F1 otra vez, ahora a escala de regla: el detector cubre menos de lo que dice la regla, y la review no mira más allá [4b §10.3].
- **El email quedó en la historia de `develop`.** MSG#32 se mergeó con un merge commit. Quitarlo ahora exige reescribir la historia, que es de la persona [4b §9 P7].
- **La deriva de documentación se corregía en un sitio por ronda.** La ronda siguiente encontraba la misma afirmación en otro archivo, y P11 agotó las rondas dos veces así [4b §10.1].
- **El vigilante de la 35 hizo falta.** P11 estuvo parada unas 3–4 h, esperando a sus propios subagentes, hasta que la persona preguntó «¿cómo va?». El coordinador la despertó a mano y puso crons anti-parada de 30 minutos. Ni el intervalo ni la segunda parada constan en los archivos [4b §8 fila 18].
- **Fallos ya conocidos que se repiten:**
  - el hook `deliver` sigue diciendo «-DryRun en lugar de -ConfirmPush», y `task-pr.ps1` lo rechaza;
  - `state.presses` deja fuera 7 palabras de la persona, que solo están en `decisions.md`;
  - `lastSentAt` quedó viejo, y hay horas redondeadas o escritas a mano;
  - `findings.jsonl` mezcla dos formatos JSON, y un filtro `"plan":"fase4b"` devuelve 11 de 34 filas (la 8 y la 20);
  - `branch.createdBy` arrastró el valor del run anterior por cuarta vez, y el formato `repoRunId` del perfil no coincide con el nombre de la hoja [4b §8 filas 2, 4, 22–25].
- **Después del pull, los gitlinks de la raíz en `develop` apuntan a las cabezas de las ramas y no a los merges.** El cierre no tiene un paso para subirlos. Esto amplía la 33.
- **P11 necesitó ocho respuestas de la persona sobre credenciales, organizaciones y cuentas, repartidas en dos días.** Refuerza la 10: listar en la propuesta los pasos de la persona y las acciones que tiran sus sesiones [4b §5, §9 P9].
- **La regla de parada de la auditoría por archivo se decidió dos veces con la persona.** Refuerza la 19: dejarla escrita en la hoja [4b §9 P10].
- **Un cliente MCP externo (Cursor) se dio `confirmed:true` a sí mismo y bajó de Owner a Editor a la cuenta real de la persona.** Es un fallo del producto, de MSG. Para baton, enseña que una parte que prueba clientes reales contra cuentas reales necesita guardas en su hoja: qué cuentas puede tocar y con qué foto de control se restaura. Va con la 39 [4b §10.5].

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 43 | **Una ronda reservada para el Critic:** un FAIL del Critic después de la última review da una ronda más de review y otra de Critic, sin replan. Se cuentan aparte `reviewRounds` y `criticRounds`. Es un bug de 0.3 | `skills/event`, `templates/state.json`, `agents/reviewer.md` | P9a y P11 en `blocked` con la review en OK; P11 con 7 reviews y 3 Critic sobre un tope de 3 [4b §9 P1] |
| 44 | **La regla entera, no lo que mira su detector:** <ul><li>para cada regla del repo con detector, el reviewer comprueba todo el glob de la regla, no solo los archivos que el detector escanea, ni solo el diff;</li><li>una pasada de datos personales en lo versionado: emails ajenos al dominio de pruebas, nombres y tokens.</li></ul> | `agents/reviewer.md`, con la 1 | Los tres defectos de la review de la persona [4b §9 P6] |
| 45 | **Sin datos personales en la historia:** <ul><li>antes del push, la entrega busca en el diff emails fuera de los dominios de prueba del perfil;</li><li>si una corrección quitó una fuga, al pedir el merge se recomienda squash y se dice por qué.</li></ul> | `skills/event/deliver.md`, `templates/baton.json` (`testDomains`) | El email quedó en `develop` por el merge commit de MSG#32 [4b §9 P7] |
| 46 | **Un hallazgo de documentación se barre entero:** antes de la siguiente ronda, el implementador busca la misma afirmación en toda la documentación compartida y en los informes, y la corrige en todos los sitios | `prompts/implementer.md`, con «Repeated findings» de `report.md` | 16 de 34 hallazgos eran de documentación, y P11 agotó rondas dos veces por la misma afirmación en sitios distintos [4b §9 P8] |

### 6.6 Lo que añade el run `mcp-seguridad`

La fuente es la retro `C:/MSG/.claude/runs/_baton-trazas/retro-mcp-seguridad.md`, citada como [seg §n], con las filas `obs:` de `C:/MSG/.claude/runs/mcp-seguridad/decisions.md`. La retro no leyó los transcripts, así que no hay coste en USD. Lo que viene solo del coordinador va marcado como tal.

Es el run más limpio de los medidos con 0.3:
- 3 partes y 21 h 02 min de la aprobación a las PR (be#29 y MSG#33, mergeadas por la persona);
- 7 reviews y 3 Critic, con los 3 Critic en PASS a la primera;
- 0 replanes, 0 reintentos, 0 tarjetas y ninguna parte en `blocked`;
- 8 intervenciones de la persona, solo una evitable en parte;
- unos 1,85 M de tokens de revisores, frente a unos 5 M en las cinco primeras partes de `fase4b` [seg §1, §3, §11].

**Lo que confirma:**
- **La 43 funciona.** La hoja escribió como regla que el Critic va como muy tarde tras la review r2. En S3 fue r1 NO, r2 NO, Critic PASS y r3 OK, justo en el tope de 3 rondas y sin replan [seg §10.1]. Hoy depende de que cada hoja lo escriba: la 43 lo pasa a baton.
- **Las guardas de la prueba con clientes reales funcionan.** Cursor volvió a saltarse al humano, y el daño fue 0 gracias a los sujetos de prueba y la foto de control. Va con la 39 [seg §8 fila 7].
- **El preflight del coordinador sirve.** Detectó un 500 del dev-login antes de lanzar [seg §8 fila 2].
- **Fallos conocidos que siguen sin arreglar:**
  - el texto del hook `deliver`, por tercer run seguido;
  - `branch.createdBy` editado a mano, por quinta o sexta vez;
  - el brief con rangos de líneas en vez de la hoja copiada;
  - en `state.json`, `branchSha` igual a `baseSha` aunque la rama tenía commits, `gates: []`, `install: ""` y hashes cortos mezclados con largos;
  - en `findings.jsonl`, el `at` lleva la hora del `done` y no la de cada ronda;
  - en `report.md`, «Repeated findings» cuenta todo `findings.jsonl` y no solo este run (la 8 y la 20) [seg §8 filas 1, 4, 15–17].

**Lo nuevo:**
- **El chat del coordinador se cayó durante el lanzamiento** (0xC0000409, según el coordinador). El estado quedó en `proposed` sin `approvedAt`, y la aprobación solo constaba en `decisions.md`. La persona dijo «reintenta» y el lanzamiento siguió desde los archivos [seg §8 fila 5].
- **`start_session` con `cwd` igual a la carpeta del proyecto se rechaza en un turno automático,** con «This call names another place». El mismo arranque sin `cwd` funcionó. No consta si esto explica también el rechazo de CAb en `fase4b`. Amplía la 13: no basta con la barra invertida, hay que omitir `cwd` cuando coincide con la carpeta del coordinador [seg §4, §9 P3].
- **El cierre sobrescribió el `result-S3.md` del `done`.** Se perdieron las desviaciones, las notas y el `reviewer_usage` de S3, que solo quedan en `report.md` [seg §8 fila 13].
- **La auditoría por archivo cuadró 30 de 31 archivos.** El reparto de tandas se hizo a mano. Lo cazó la review r1 (el único P2 del run), y no el coordinador [seg §8 fila 14].
- **La mayor espera fue el host, no baton:**
  - S3 esperó 4 h 08 min sin memoria, con 448 MB libres de 16 GB, 30 procesos `claude` y 51 `node`;
  - S2 ya había visto el error 1455 del archivo de paginación.

  No consta cuántos de esos procesos eran de este run. baton no mira los recursos de la máquina antes de una parte pesada [seg §4, §10.3].
- **Una desviación aceptada tres veces sigue siendo una desviación.** `env -u PSModulePath` se aceptó a mano en S1, S2 y S3. baton no propone pasarla al perfil [seg §10.4].
- **El clasificador del modo auto denegó `bind_pr`, y `archive_session` tuvo que repetirse,** porque un hook cambia su input después de que el modo auto lo revise. Las dos cosas son solo según el coordinador: no constan en los archivos.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 47 | **La aprobación se escribe primero:** en el lanzamiento, `state.json` recibe `status` y `approvedAt` antes que `settled.md`, el brief o cualquier otra escritura. Si al retomar hay una fila de aprobación en `decisions.md` y el estado sigue en `proposed`, `run` continúa desde ahí sin volver a preguntar. Es un bug de 0.3 | `skills/run`, `templates/state.json` | La caída en el lanzamiento [seg §9 P1] |
| 48 | **Sin `cwd` cuando es la carpeta del coordinador:** `start_session` omite `cwd` si coincide con la carpeta de este chat, y en otro caso pasa la ruta nativa de Windows (la 13). Es un bug de 0.3 | `skills/event` («The next part's session»), `skills/run`, con la 13 | El rechazo de S2 [seg §9 P3] |
| 49 | **Un resultado por turno:** el `done` de una parte queda en `result-<parte>.md`, y el cierre o la entrega escriben `result-<parte>-close.md`. Ningún turno sobrescribe un resultado anterior | `prompts/implementer.md`, `skills/event` | El `done` de S3 perdido [seg §9 P5] |
| 50 | **Las tandas de auditoría salen de un script:** el reparto se genera desde `git diff --name-only <base>...HEAD` de toda la PR, y el cuadre falla si la suma de las tandas no es igual al número de archivos del diff | `prompts/implementer.md`, `scripts/` nuevo, con la 1 y la 19 | 30 de 31, cazado solo por la review [seg §9 P6] |
| 51 | **Las desviaciones repetidas pasan al perfil:** cuando la misma desviación se acepta en dos partes de un run, el coordinador la escribe en `report.md` como cambio de perfil propuesto (una nota, un gate o un `beforePart`), y la persona decide si lo aplica | `skills/event`, `templates/report.md` | `PSModulePath` aceptado tres veces a mano [seg §10.4] |
| 52 | **Comprobar la máquina antes de una parte pesada:** el perfil puede declarar un `beforePart` que lee la memoria libre y los procesos para las partes con E2E o Docker. Si no llega al umbral que fija la persona, baton pregunta antes de empezar, y no a mitad de la parte ni de madrugada. El umbral es de la persona: el «≥ 6 GB» de S3 no consta de dónde sale, y las suites pasaron con 1,5 GB | `templates/baton.json` (`hooks.beforePart`), `skills/event`, con la 10 | S3 esperó 4 h 08 min de madrugada [seg §9 P10] |

### 6.7 Lo que añade el run `constructor-generado`

La fuente es la retro `C:/MSG/.claude/runs/_baton-trazas/retro-constructor-generado.md`, citada como [cg §n], con las filas `obs:` de `C:/MSG/.claude/runs/constructor-generado/decisions.md`. Tampoco hay coste en USD: la retro no leyó los transcripts.

En lo mecánico, es el segundo run limpio seguido:
- 5 partes y 48 h 57 min de la aprobación a las PR (be#30, fe#23 y MSG#34);
- 11 reviews y 6 Critic, con el modelo aprobado en todas;
- 0 replanes, 0 reintentos, 0 tarjetas y 4 de 4 arranques aceptados;
- 4,05 M de tokens de revisores.

Pero el cierre (C5) se llevó 30 h 30 min, 10 h 47 min de ellas esperando a la persona [cg §1, §2].

**Las reglas que las retros anteriores pidieron, y que la hoja escribió, funcionaron:**
- el Critic como muy tarde tras la r2: C1 usó el tope exacto, y no hubo ninguna parte en `blocked` (la 43);
- las tandas de auditoría por script: el cuadre salió bien en las 6 rondas (la 50);
- las esperas con `Start-Process` y `Wait-Process`: no quedó ningún turno terminado para esperar. Es una forma real de la opción 1 de la 41;
- las desviaciones de entorno pasadas a reglas, como `PSModulePath`, `build-server` y pwsh 7: ya no salen como desviaciones (la 51);
- medir la memoria y preguntar solo por encima del 85 %: 0 preguntas por el host (la 52);
- `start_session` sin `cwd`: 4 de 4 arranques aceptados (la 48) [cg §10.3].

Todas siguen siendo reglas de la hoja. Lo que piden es pasarlas a baton.

**Lo nuevo:**
- **El cierre en cascada.** Una regla de baseline que no se podía cumplir terminó con la persona diciendo «pagar» la deuda dos veces (34 entradas más), y la auditoría pasó de 2 a 6 rondas. Luego el Critic final encontró una regresión (F-01) causada por ese pago, después de 2 h 44 min de repeticiones de E2E que ya no certificaban nada. Es la F2 de fase4a otra vez: arreglar deuda ensancha la entrega, y aquí ni siquiera hubo aviso de tamaño (la 3) [cg §10.1].
- **Una auditoría por archivo no sustituye al Critic.** 367 revisiones de archivo y una review r1 en OK no vieron la regresión; el Critic sí. Por eso el Critic tiene que ir antes de los pasos caros [cg §10.2].
- **Las lecciones entre partes sirven cuando son una clase y fallan cuando son un ejemplo.** «`new-run.ps1` recibe el array como string» no protegió a la parte que usó otro script con un parámetro array. Además, ese script decía OK sin arreglar nada [cg §8 filas 4, 14].
- **El contador `parts[].decisions` cuenta todas las filas:** C1 tiene 8 y C5 16. El límite de seis de `supervisor.md` se refiere a las decisiones del supervisor, y en C5 el supervisor no decidió nada solo [cg §9 P3].
- **El registro de hallazgos sigue incompleto:**
  - `findings.jsonl` no recoge los hallazgos de los Critic, tampoco F-01, el más caro del run;
  - `report.md` dice «Repeated findings: None yet» aunque `docs` sale en 6 planes (en `mcp-seguridad` contaba todo el archivo) [cg §8 filas 16–17].
- **Una pregunta de entorno costó 6 h 25 min de noche,** y la persona la resolvió con la opción recomendada. El contraejemplo es F-01: ahí la recomendación de la parte era la equivocada y la persona la corrigió. Delegar `machine-environment` tiene sentido; delegar `scope`, no [cg §5, §9 P5].
- **Las sesiones de C1–C4 siguieron vivas todo el run,** con el host al 85 %. No está medido si archivarlas libera memoria [cg §4].
- **Fallos ya conocidos:**
  - el resultado sobrescrito, por segunda vez y con más pérdida: siete turnos de C5 (la 49);
  - `branch.createdBy` editado a mano por sexta vez, y `repos.*` sin `branchSha`;
  - el hook `deliver`, por cuarta vez;
  - el id del run no cabe en los 18 caracteres;
  - el reviewer dado por hecho con un `end_turn` de texto (la 41) [cg §8].

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 53 | **«Repeated findings» bien calculado:** el informe cuenta las categorías de `findings.jsonl` por plan, sobre todos los planes, con un script, y propone una regla para cada categoría que sale en 2 planes o más, como ya pide `deliver.md`. El registro incluye los hallazgos de las Critic y la hora de cada ronda (completa la 8). Es un bug de 0.3 | `skills/event` («Logging findings»), `skills/event/deliver.md` («The report»), `scripts/` | «None yet» con `docs` en 6 planes; F-01 fuera del registro [cg §9 P2] |
| 54 | **Dos contadores por parte:** `supervisorDecisions` para el límite de seis, y `rows` para todo lo demás (observaciones, escalaciones y respuestas). Es un bug de 0.3 | `templates/state.json`, `prompts/supervisor.md` («Safeguards») | C5 con 16 filas y ninguna decisión del supervisor tomada solo [cg §9 P3] |
| 55 | **Al lanzar, ofrecer la delegación de `machine-environment`:** la propuesta pregunta «mientras no estés, ¿delego las preguntas de entorno con la opción recomendada?». Solo esa fila; nunca `scope` | `skills/run` (propuesta), `prompts/supervisor.md` («Delegation») | 6 h 25 min de noche; F-01 como contraejemplo [cg §9 P5] |
| 56 | **Archivar las sesiones verificadas:** una clave de perfil `archiveVerifiedSessions`, para que la persona lo decida una vez por repo y no en cada run. Hay que medir antes si archivar libera memoria; en `post4c-idem` bajó el host del 87 % al 73 % (§6.10) | `templates/baton.json`, `skills/event`, con la 52 | C1–C4 vivas con el host al 85 % [cg §9 P7] |
| 57 | **El Critic antes de lo caro:** en una parte de cierre, el orden es congelar el código, hacer la review y el Critic, y solo después las repeticiones que certifican. Un cambio posterior vuelve a pasar por review y Critic solo en lo cambiado. Va en la plantilla de cierre de `/baton:plan` y en el bucle del implementador | `skills/plan`, `prompts/implementer.md` («The review loop»), con la 19 | 2 h 44 min de E2E que dejaron de valer por F-01 [cg M1, §10.2] |
| 58 | **Las lecciones entre partes se escriben como clase:** cuando el coordinador pasa una lección a `settled.md`, escribe la regla general («todo script con parámetro array», «todo proceso que construye en `bin`/`obj`, también los auditores») y no solo el ejemplo | `skills/event` (las lecciones en `settled.md`) | Dos lecciones escritas como ejemplo que no protegieron la parte siguiente [cg §10.4, M5] |

### 6.8 Lo que añade el run `cap-fiabilidad`

La fuente es la retro `C:/MSG/.claude/runs/_baton-trazas/retro-cap-fiabilidad.md`, citada como [cf §n], con las filas `obs:` de `C:/MSG/.claude/runs/cap-fiabilidad/decisions.md`. Lo que viene solo del coordinador va marcado como tal. Tampoco hay coste en USD: la retro no leyó los transcripts. El run está entregado pero no cerrado (be#31 y MSG#35 abiertas, el merge es de la persona), así que el cierre puede añadir algo.

En lo mecánico, es el tercer run limpio seguido:
- 4 partes y 38 h 57 min de la aprobación a las PR, 8 h 19 min de ellas esperando a la persona;
- 10 reviews y 9 Critic (3 de diseño), con el modelo aprobado en las 19 rondas;
- 0 replanes, 0 reintentos, 0 tarjetas y 4 de 4 arranques aceptados sin `cwd`;
- 6 decisiones de la persona, ninguna evitable del todo y 2 evitables en parte;
- al menos 4,56 M de tokens de revisores, sin contar F3 [cf §1, §2, §3, §11].

**Lo que confirma:**
- **Las reglas que pidió `constructor-generado`, escritas en la hoja, funcionaron:**
  - el Critic final antes de las repeticiones caras: la cascada de 30 h no se repitió (la 57);
  - la auditoría por archivo en 2 rondas, sin 🔴 ni 🟠 abiertos (la 19 y la 50);
  - las esperas con `Start-Process` y `Wait-Process`: ningún turno terminado para esperar (la 41) [cf §10.1].
- **El Critic encuentra lo que la review no ve, otra vez.** Hubo 4 FAIL del Critic en 9 rondas, y la review anterior no había visto ninguno de los cuatro. Uno era una regresión del propio run: una solución regenerada que ya no compilaba sus tests. Refuerza la 29 y la 57 [cf §2, §10.2].
- **El registro de hallazgos sigue incompleto, por tercera retro.** `findings.jsonl` tiene 2 filas de este run, las dos de F2 r1. Faltan los 4 FAIL del Critic, los hallazgos de F1 y todo F3 y F4, y `report.md` dice «Repeated findings: None yet» (la 53) [cf §8 filas 23–24].
- **Un resultado por parte pierde cifras.** `result-F3.md` no trae `reviewer_usage`, y la r3 del Critic de diseño de F1 se perdió en una compactación. Con un resultado por turno (la 49), el uso de cada turno quedaría escrito antes de que la compactación se lo lleve [cf §8 fila 25].
- **Fallos conocidos que siguen sin arreglar:**
  - `branch.createdBy` editado a mano por séptima vez;
  - el texto del hook `deliver` por quinta vez;
  - el brief con rangos de línea por quinta vez;
  - `gates: []`, `install: ""` y hashes cortos en el estado.

  El arranque de MSG prohíbe tocar el perfil, y por eso nunca se arreglan en el repo: tienen que arreglarse en baton (paso 0) [cf §8 filas 1–3, 26; §11].
- **El coordinador reescribió `state.json` con Python**, contra la regla del perfil. Salió en UTF-8 correcto, pero es lo que la 20 y la 42 quieren hacer imposible [cf §8 fila 4].
- **Los transcripts de los subagentes en segundo plano se quedan a 0 bytes hasta que entregan,** por tercera retro. Es la 41 [cf §8 fila 5].
- **La persona volvió a pedir el archivado de las sesiones,** y F4 quedó viva por si la CI pedía un arreglo (la 56) [cf §4].
- **El modo auto rechazó `bind_pr` y hubo que repetir `archive_session`,** por el campo `session` que añade el hook. Un `gh pr list` con un `cd` delante quedó sin veredicto. Ya lo había contado el coordinador de `mcp-seguridad`, y sigue viniendo solo del coordinador.

**Lo nuevo:**
- **La regla del 85 % mide el host, y lo que se queda sin memoria es la VM de Docker.** `sqlserver` murió 5 veces en F4 y 2 en F2 (exit 137), con el host entre el 59 y el 78 %. El swap de la VM estaba lleno y no bajaba al reiniciar el contenedor, y el DNS interno caía sin que muriera ningún contenedor. Es el tercer run seguido con esta VM de 3,83 GiB. La 52 tal como está da una señal falsa de seguridad [cf §4, §10.3].
- **La misma pregunta dos veces en una parte.** En F4 la persona aceptó a las 16:05 repetir por filtro (`FullyQualifiedName` y `Run__ScenarioFilter`) como evidencia equivalente. A las 19:18 llegó la misma pregunta por otra suite, con la misma causa, y costó otros 12 min. La fila `red-gate-environment` es de la persona, pero su primera respuesta ya decía cómo quería la segunda [cf §5].
- **La regla «una regresión del run no es un límite» funcionó,** escrita en la hoja (`plan.md:145`). En F2 la parte preguntó con el aviso dentro de la pregunta, y la persona eligió con el aviso a la vista. Más tarde, los 4 `if-braces` que la plantilla de F1 metió en el código generado pasaron al brief de F4 como regresión, no como límite. En `constructor-generado`, sin esa regla, la recomendación de la parte era la equivocada [cf §5, §10.1].
- **Un script de limpieza borró aunque había fallado el paso anterior.** El script de `cf-vieja` borró la solución con `REGEN EXIT 1` y `DELETE EXIT 0`, y el «Después» del informe salió de archivos estáticos. Se declaró en la PR, pero la evidencia se perdió [cf §8 fila 15].
- **Un auditor usó una herramienta que su brief prohibía, y salió a la red.** Usó el CLI de GitNexus, y su wrapper descargó paquetes con `pnpm dlx`, un acceso a la red que nadie había pedido. Además, el índice iba 17 commits atrasado y no resolvió llamantes. El auditor lo declaró y el radio salió de `git grep`. Una prohibición escrita en el brief no basta [cf §8 fila 17].
- **Una búsqueda de clase que no miró `tests`.** La segunda configuración de CAP solo apareció por un rojo en `tests`: la búsqueda previa había mirado `src` y la plantilla. Es la 44 aplicada a las búsquedas previas: la clase entera, también `tests` [cf §8 fila 12].
- **Contenedores ajenos en la pila:** había 13 `crystaldba/postgres-mcp`. No se tocaron, pero ocupaban memoria de la misma VM [cf §8 fila 16].

Lo que la retro marca para la hoja y el arranque de MSG (M1–M8) no va aquí: el gateway y su offset, el test intermitente de be#31, el `timeout-minutes`, los filtros que ejecutan 0 tests, el `PATH` de FaultHost, `git checkout` con dos archivos y el recolector de `msg-work-report`.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 59 | **La comprobación de la máquina mide donde corre el trabajo:** para las partes con Docker, el `beforePart` de la 52 mide también la VM (`docker run --rm alpine free -m`, o lo que el perfil declare) y guarda la salida en un archivo del run. También lista los contenedores ajenos al run, sin tocarlos. El umbral sigue siendo de la persona | `templates/baton.json` (`hooks.beforePart`), `skills/event`, con la 52 | 7 muertes de `sqlserver` con el host al 59–78 %; 13 contenedores ajenos [cf §4, §9 P4] |
| 60 | **Ofrecer que una respuesta valga para el resto del run:** cuando la persona responde a una fila delegable (`red-gate-environment` o `machine-environment`), la escalada ofrece un botón «aplícalo también a las siguientes iguales». Si lo pulsa, su respuesta pasa a ser una delegación con ese alcance, escrita como pide «Delegation during the run». Sin el botón, nada cambia | `prompts/supervisor.md` («How to escalate», «Delegation»), con la 55 | La misma pregunta de evidencia equivalente dos veces en F4 [cf §5] |
| 61 | **Una regresión del run no es una desviación:** si el diff del run causa un rojo, el supervisor no lo acepta como límite ni como evidencia equivalente. Es un hallazgo que se arregla. Si la parte propone aceptarlo, es la fila `scope` (quitar un criterio), y la pregunta lleva el aviso de que es una regresión del run | `prompts/supervisor.md` («Deviations from a gate»), `prompts/implementer.md` | Funcionó como regla de la hoja en F2 y F4; en `constructor-generado`, sin ella, la recomendación fue la equivocada [cf §10.1] |
| 62 | **Nada destructivo tras un paso fallido:** un script que la parte escribe comprueba el código de salida de cada paso, y solo borra o sobrescribe si el anterior salió bien | `prompts/implementer.md`, `templates/brief.md` | `cf-vieja` borró con `REGEN EXIT 1` [cf §9 P5] |
| 63 | **Las prohibiciones a los subagentes se comprueban, no solo se escriben:** <ul><li>el implementador da a sus auditores lo que necesitan ya calculado, como el radio de un cambio;</li><li>el reviewer y los auditores declaran en su respuesta cada comando fuera de lo permitido y cada acceso a la red;</li><li>un comando prohibido es un hallazgo de la parte.</li></ul> | `agents/reviewer.md`, `prompts/implementer.md` | El CLI de GitNexus con `pnpm dlx` [cf §9 P6] |
| 64 | **Las herramientas de la app no son camino crítico:** si el modo auto rechaza `bind_pr`, la entrega da el enlace de la PR y sigue. Si `archive_session` falla por los argumentos, se repite una vez y luego se dice. Cada comando va solo en su llamada, sin `cd` delante. Es un bug de 0.3 | `skills/event/deliver.md`, `skills/status` | `bind_pr` rechazado y `archive_session` repetido en dos runs, según sus coordinadores |

### 6.9 Lo que añade el run `fase4c`

La fuente es la retro `C:/MSG/.claude/runs/_baton-trazas/retro-fase4c.md`, citada como [4c §n], con las filas `obs:` de `C:/MSG/.claude/runs/fase4c/decisions.md`. Esta retro sí leyó los transcripts de las 9 sesiones y midió el coste. Usa una unidad propia, la UEP: `input + 5·output + 0,1·cache_read + 1,25·cache_creation`. No hay USD, y la UEP no se compara con los USD de §2.2, que ponderan la lectura de caché a 0,05. El run está cerrado: be#32 y MSG#36 mergeadas, y el cierre fue el 2026-11-30T12:52:47Z.

Es el run más largo con 0.3 que salió limpio:
- 8 partes y 33 h 40 min de la aprobación a las PR, 50 h 23 min hasta el cierre;
- 19 reviews y 9 Critic, con el modelo y el esfuerzo de la tabla en las 8 sesiones;
- 0 replanes, 0 reintentos, 0 tarjetas, 0 cadenas rotas y 8 de 8 arranques aceptados a la primera;
- una compactación del coordinador sin pérdida: siguió solo, sin que nadie dijera «sigue»;
- cada parte verificada entre 14 y 25 s después de acabar, y la siguiente arrancada entre 17 y 58 s después;
- 178 M UEP [4c §1, §2, §4, §10].

**Lo que confirma:**
- **Los 8 arranques fueron en turnos automáticos y sin `cwd`, y ninguno se rechazó.** Apunta a que el `cwd` era la causa de los rechazos de `fase4b` y `mcp-seguridad` (la 48), aunque no está probado [4c §4].
- **El coordinador pesa poco en un run real:** el 5,3 % de las UEP, frente al 57 % de los implementadores, el 15,8 % de los revisores, el 5 % de los Critic y el 17 % de los subagentes de trabajo. Es lo mismo que midió fase4a (4,6 %), y no el 82 % del README. Lo que más pesó del coordinador fue la pausa de G8 (27 %) y los despertares (43 %): el coste de cada despertar crece con el contexto, y se reescribe la caché entera tras cada espera larga [4c §3].
- **Para calcularlo hubo que leer 9 transcripts a mano.** Es la 12, la traza por evento. Los subagentes de trabajo (un `fork`, auditorías, arreglos y el informe) fueron el 17 % y no los declara ningún resultado: la traza tiene que contarlos aparte [4c §3, §8 filas 8–10].
- **El registro de hallazgos sigue incompleto, por cuarta retro.** `findings.jsonl` tiene 18 filas, todas de reviews en NO. Faltan los 3 FAIL del Critic y los 10 🟠 de la auditoría de G7, y `state.logged` cuenta rondas y no hallazgos. Esta vez «Repeated findings» sí propuso una regla (la 53) [4c §8 fila 17].
- **El turno de `onClose` sobrescribió `result-G8.md`,** con sus gates, reviews, `reviewer_usage` y la desviación (la 49). `state.presses` anota 5 de los 10 mensajes de la persona. `lastSentAt`, los contadores y `branchSha` no se movieron tras la entrega ni tras el cierre. Hubo 80 ediciones de `state.json`, unas 7 por despertar (la 20) [4c §5, §6, §8 filas 16, 18].
- **Fallos conocidos que siguen sin arreglar:**
  - `branch.createdBy` editado a mano por octava vez;
  - el texto del hook `deliver` por sexta vez;
  - el brief con rangos de línea por sexta vez;
  - `gates: []` por tercera retro.
- **Los 28 revisores y Critic corrieron en segundo plano**, aunque se pidieron en primer plano, con el `.output` a 0 bytes. Las partes esperaron con un bucle sobre el transcript del subagente. Es el sexto run (la 41) [4c §4, §8 fila 5].
- **El modo auto denegó `bind_pr` por segundo run seguido.** baton supo del merge porque la persona lo dijo, 16 h 40 min después (la 64) [4c §8 fila 14].

**Lo nuevo:**
- **La regla de un comando por llamada no se cumple, y nada la hace cumplir.** Las 8 partes encadenaron con `&&`, entre 16 y 124 comandos cada una, sin una sola denegación del clasificador en G1–G7. También hubo `sed -i` en G2, G3 y G4. Las únicas denegaciones del run fueron `bind_pr` y un `git switch … | tail` de G8 sin veredicto. Una regla que se incumple siempre sin consecuencias enseña a ignorar las demás [4c §8 filas 6–7].
- **Una notificación tardía despertó dos veces.** Una notificación de un reviewer ya entregado reactivó G7 después de su resultado. Su segundo «finished a turn» llegó junto con el de G8, y el coordinador lo ignoró a mano [4c §4, §8 fila 15].
- **Las reviews se guardan copiándolas.** Los informes de review de G7 ocupaban de 51 a 62 KB, y G7 los guardó con `Copy-Item` desde el archivo de la herramienta, con el hash comprobado. Reescribirlos con `Write` cuesta decenas de miles de tokens de salida por parte [4c §3, §8 fila 9].
- **Responder a las preguntas del plan reescribió el plan.** Al lanzar, el coordinador pasó de «PROVISIONAL» a «CONFIRMADA» con 25 `Edit` sobre la hoja. El hash del plan cambió, hubo que repetir el dry run, y ese turno costó 938 k UEP [4c §6, §9 M1].
- **Una pausa que solo prepara costó 4 mensajes de la persona y el 27 % del coordinador:**
  - una pregunta con tres pasos que la persona contestó con «Hecho» sin el sudo, y hubo que repreguntar;
  - el `state` del flujo OAuth caducó mientras se esperaba el sudo, y hubo que repetirlo;
  - una pausa que solo prepara aún pidió un «sí, arráncala».

  La persona adelantó la pausa porque se iba unos días, y el coordinador lo hizo a mano [4c §5, §9 M2].
- **El Critic dio FAIL con un único P3 en G3, G4 y G6.** Cada uno costó una ronda de review y otra de Critic. En total, ≈ 12 M UEP (7 %) fueron a rondas tras un NO o un FAIL sin P1 ni P2. La retro dice que el contenido era real (cifras de estado y una regla de seguridad), y no propone quitarlas sin más [4c §3, §9 P10].
- **Lo que la retro deja para más adelante:**
  - gates por repo;
  - recursos exclusivos: la pila Docker de 6 GB admite una sola E2E a la vez, y las 8 partes la usan (`uses: docker-stack`);
  - CI local: G7 dejó 27 TRX con 0 fallidos;
  - cierre con QA de clientes reales [4c §9].

Lo que es solo de MSG no va aquí: el límite de Identity, la limpieza de miembros y conexiones de prueba, y los clientes que dejan una propuesta `Ready` tras un «no».

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 65 | **La regla de shell se reescribe para lo que de verdad importa:** se prohíben las escrituras por shell (`>`, `sed -i`, `Set-Content`), que sí rompen la codificación y esquivan Write y Edit. Encadenar lecturas con `&&` se permite. Se mantiene la advertencia de no poner `cd` ni tuberías delante de un comando con efecto, que es lo que el clasificador dejó sin veredicto. Así la regla se puede cumplir, y el coordinador deja de anotarla como `obs` | `prompts/implementer.md` (regla 5), `skills/run` y `skills/event` (la misma regla del coordinador) | `&&` en 8 de 8 partes y 0 denegaciones; `cd && gh` y `git switch … \| tail` sin veredicto [4c §8 fila 6; cf §8 fila 22] |
| 66 | **Las notificaciones de una parte terminada no despiertan:** después del resultado final, el implementador ignora las `task-notification` de subagentes ya entregados y no abre turno. El coordinador ignora un aviso de una parte en `done`, con una fila `obs` y sin releer nada (la 21). Es un bug de 0.3 | `prompts/implementer.md`, `skills/event` | El segundo «finished a turn» de G7 [4c §8 fila 15] |
| 67 | **La review se guarda copiando el archivo, no reescribiéndolo:** el implementador guarda cada review con una copia del archivo de salida de la herramienta (`Copy-Item` o `cp`, comprobando el hash), y no la vuelve a escribir. El reviewer sigue de solo lectura | `prompts/implementer.md` («The review loop») | Reviews de 51–62 KB en G7 [4c §9 P8] |
| 68 | **Las respuestas a las preguntas del plan van a `settled.md`, no al plan:** la propuesta lista las preguntas abiertas del plan. La persona las contesta con el sí, y cada respuesta va a `settled.md` con la pregunta y sus palabras. El plan no cambia, así que su hash tampoco. `/baton:plan` escribe esas preguntas en una sección propia, con un valor por defecto cuando lo hay | `skills/run` (propuesta y lanzamiento), `skills/plan`, `templates/` | 25 `Edit` sobre la hoja, el hash cambiado y un segundo dry run [4c §9 M1] |
| 69 | **Pausas que solo preparan:** el plan puede marcar una pausa como `prep`, cuando la persona hace unos pasos y la parte arranca sola cuando acaba. Los pasos van en lista, con una pregunta por paso, y los que caducan (un flujo OAuth) van después de los que esperan a la persona (un sudo). La persona puede adelantar la pausa mientras corren otras partes, y no hace falta delegar `plan-pause` | `skills/plan`, `skills/event` (pausas), `prompts/supervisor.md` (`plan-pause`), con la 10 | La pausa de G8: 4 mensajes, el OAuth repetido y un «sí, arráncala» [4c §9 M2] |
| 70 | **A decidir: ¿el Critic da FAIL con solo P3?** Una opción es que el FAIL del Critic exija un P1 o un P2, y que un P3 vaya como nota a la siguiente ronda o al informe. El riesgo es dejar pasar un P3 de criterio que sí era un defecto. Es una política, y la decide la persona al planificar 0.4 | `agents/reviewer.md`, `prompts/implementer.md`, con la 29 y la 43 | 3 FAIL de un solo P3; ≈ 12 M UEP en rondas sin P1 ni P2 [4c §9 P10] |

### 6.10 Lo que añade el run `post4c-idem`

La fuente es la retro `C:/MSG/.claude/runs/_baton-trazas/retro-post4c-idem.md`, citada como [idem §n], con las filas `obs:` de `C:/MSG/.claude/runs/post4c-idem/decisions.md`. Mide el coste en UEP, como la de `fase4c`, y es comparable solo con ella. Se escribió con el run en `closing`. Según su coordinador, el cierre terminó el 2026-12-03 con `onClose` en exit 0 y la sesión de I3 archivada. be#33 y MSG#37 están mergeadas.

Fue un run corto que se partió por el entorno, no por baton:
- 3 partes, 9 reviews y 2 Critic (4 NO, 0 FAIL);
- 1 reintento del supervisor en I3, por rondas agotadas, y 0 replanes;
- 0 arranques rechazados y 0 tarjetas;
- 51 h 04 min de la aprobación a las PR, 33 h 26 min de ellas con I3 parada;
- 91,4 M UEP: coordinadores 11,2 %, implementadores 58,3 %, revisores 15,6 %, Critic 5 % y subagentes de trabajo 10 % [idem §1, §2, §3].

**Por qué se paró.** La VM de Docker se colgó a mitad de Generators.E2E (HCS 0x800705aa) con 21 sesiones de Claude vivas, y solo un reinicio del PC la arreglaba. El coordinador era un chat de Remote Control, sin `start_session`, que arrancaba las partes con `create_session`. Dejó de recibir turnos cuando se desactivó Remote Control en ese chat. 30 h 50 min después, tras el reinicio, un coordinador nuevo de escritorio retomó leyendo solo `state.json`, `decisions.md`, `settled.md` y `result-I3.md`. Vio que la sesión de I3 ya no existía y arrancó otra con el mismo brief y los mismos SHA, sin perder estado [idem §4, §5].

**Lo que confirma:**
- **El relevo desde los archivos funciona.** Es la prueba más dura de D-09 hasta ahora: otro chat, otra máquina de sesiones y una parte desaparecida. Lo que faltó para hacerlo barato fue saber qué transcript era de quién (va en la 74) [idem §4, §9 M4].
- **Las respuestas en `settled.md` dejaron intacto el hash del plan.** La hoja ya aplicaba la 68, y funcionó [idem §8].
- **Archivar libera memoria, y ya está medido.** Archivar I1 e I2, que llevaban 4 h en reposo, bajó el commit del host del 87 % al 73 %. Cada sesión en reposo ocupa de 0,5 a 1 GB. La medida que pedía la 56 ya está hecha, y la retro propone archivar por defecto o preguntarlo en la propuesta [idem §9 M2].
- **La memoria vuelve a ser lo que más cuesta, por cuarto run.** Hubo dos escaladas de memoria en I3 y una VM colgada con el host lejos del límite. Va con la 52 y la 59: medir la VM y contar las sesiones vivas, no solo el host [idem §9 M1, M3].
- **Fallos conocidos que siguen sin arreglar:**
  - `branch.createdBy` editado a mano por novena vez;
  - `state.presses` anota 6 de 10 mensajes;
  - `result-I3.md` sin `reviewer_usage`, que I1 e I2 sí traen (la 49);
  - `bind_pr` denegado por tercer run («Unsanctioned Communication»), y `archive_session` repetido con el campo `session` que propone el error (la 64);
  - la regla de un comando por llamada rota en las tres partes, y en PowerShell `;` es sintaxis normal (la 65);
  - `task-pr.ps1` lanzado desde bash perdía «—» y 🟡, y hubo que repetirlo desde PowerShell. El texto del hook `deliver` tiene que decir también desde qué shell se ejecuta [idem §6, §8].
- **Revisores en primer plano, a veces.** I1, I2 y la I3 original los corrieron en primer plano (14 de 14). La I3 nueva, arrancada con `start_session`, los corrió en segundo plano (2 de 2). Parece que depende de cómo se creó la sesión. Va con la 41 [idem §4].

**Lo nuevo:**
- **Una sesión de `start_session` en el checkout compartido no pudo escribir en `.claude/`.** El hook de la app respondió «PreToolUse:Write hook error … only shares the folder». I3 dejó sus reviews, su resultado y el resultado del cierre en `AppData\…\side-session-notes\<coordinador>\`, sin decir la ruta. El coordinador los copió a mano cuatro veces. Escribir en `.agents/runs` sí funcionó. En `fase4c` las 8 partes escribieron en `.claude/runs` sin problemas, así que parece un cambio reciente de la app. Rompe el canal de archivos entero, y es el bug más grave de esta retro [idem §7 fila 6, §8 B1].
- **Los despertares de respaldo cuestan más que lo que ahorran cuando la nota llega.** El coordinador 1 programó 3 check-ins y además llegó un mensaje de progreso no pedido. Los cuatro fueron inútiles y se llevaron el 15,5 % de su coste, porque cada despertar relee un contexto cada vez mayor [idem §3, §8 B5].
- **Con un merge commit en GitHub, el gitlink de la raíz queda un commit por detrás del `develop` del submódulo.** El árbol es el mismo. La sesión lo devolvió como pregunta con `needs: human`, y el coordinador lo resolvió con las reglas: mover el gitlink pedía un commit en `develop`, y la 4c había cerrado igual [mensaje del coordinador, B6].
- **El coordinador cerró aplicaciones de la persona,** ChatGPT y RazerCortex, bajo una delegación de memoria, y la persona lo deshizo. El clasificador denegó también un `Stop-Process` de Chrome y una edición de `.wslconfig`. Una delegación de `machine-environment` no cubre las aplicaciones ni la configuración de la persona [idem §5 #3, §4].
- **La persona preguntó dos veces «¿qué ha pasado?»** mientras el coordinador esperaba. Remote Control no mostraba el último mensaje, y C1 no usaba `wrap_up`. Va con la 13 [idem §5, §9 M7].

Lo que es solo de MSG no va aquí: applypilot, el reinicio del PC y la configuración de WSL.

| # | Propuesta | Cambia | Evidencia |
|---|---|---|---|
| 71 | **La carpeta de la parte tiene que poder escribirse:** antes de arrancar la primera parte, el coordinador comprueba que una sesión puede escribir en `workerRunDir`. Si no, usa una carpeta fuera de `.claude` (por ejemplo `.agents/runs/<run>`, configurable en el perfil). `/baton:event` lee también la carpeta de notas de la app cuando falta un archivo esperado, y dice de dónde lo sacó. Es un bug de 0.3, y va el primero del paso 0 | `skills/run`, `skills/event`, `prompts/implementer.md`, `templates/baton.json` | 4 copias a mano en I3 [idem §8 B1] |
| 72 | **Un solo respaldo, largo, y que se cancele:** si baton programa un despertar de respaldo (la 7), programa uno, con una espera larga, y lo cancela cuando llega la nota de la parte. Nunca programa una serie | `skills/run`, `skills/event`, con la 7 | 3 check-ins inútiles, el 15,5 % del coordinador 1 [idem §8 B5] |
| 73 | **El gitlink tras un merge commit es lo esperado:** en «The close», si el gitlink de la raíz es ancestro del HEAD de la base del submódulo y `git diff --stat` entre los dos sale vacío, el cierre lo da por bueno y lo dice en su línea, sin preguntar. Amplía la 33 | `skills/run/hooks.md` («The close», paso 2), con la 33 | La pregunta `needs: human` del cierre de I3 [B6] |
| 74 | **El estado guarda lo que hace falta para un relevo y para la traza:** `parts[].startedAt` y `doneAt`, el id de la sesión y el de su transcript, y una lista `coordinators[]` con cada chat que llevó el run y desde cuándo. Va con la 12 | `templates/state.json`, `skills/run`, `skills/event`, con la 12 | El relevo funcionó, pero hubo que cruzar transcripts por el prompt [idem §9 M4] |
| 75 | **Lo que la máquina hace bajo `machine-environment` se limita a lo del run:** con esa fila delegada, el coordinador puede archivar o parar sesiones del propio run y contenedores que el perfil declara. Cerrar aplicaciones de la persona, tocar su configuración (`.wslconfig`) o reiniciar sigue siendo suyo | `prompts/supervisor.md` («Delegation»), con la 55 | ChatGPT y RazerCortex cerrados y reabiertos por la persona [idem §5 #3] |

**Orden recomendado para el plan de 0.4:**
0. Una primera parte con los bugs de 0.3, que las dos retros piden como 0.3.1:
   - la carpeta de la parte que se puede escribir (71), primero, porque sin ella se rompe el canal de archivos;
   - el `cwd` (13, ya visto en fase4a);
   - el esfuerzo del primer turno (18);
   - el despertar de respaldo y la reconciliación (7 y 21);
   - el estado con script y hora real (8 y 20);
   - los hallazgos completos, en un solo formato;
   - el texto del hook `deliver`, con la shell desde la que se ejecuta;
   - el gitlink tras un merge commit (73);
   - la ronda reservada para el Critic (43);
   - el estado validado tras cada escritura (42);
   - la aprobación escrita primero (47), el arranque sin `cwd` propio (48) y un resultado por turno (49);
   - `branchCreatedBy` por plan, no en el perfil, y `branchSha` rellenado en cada `done`;
   - el informe y el registro de hallazgos completos (53) y los dos contadores por parte (54);
   - las herramientas de la app fuera del camino crítico (64);
   - la regla de shell que se puede cumplir (65), las notificaciones de una parte terminada (66) y la review copiada (67);
   - un id de run de más de 18 caracteres.

   Son cambios pequeños, y hacen fiable la medida de todo lo demás.
1. Las propuestas 1–4 (calidad de lo que se entrega), con la 19 dentro de la 2, la 44, la 46, la 50 y la 63 con la 1, la 45 con la 2, la 57 con la 2 y la 19, y la 61 y la 62 con la 4. Las 51, 52, 55, 56, 58, 59, 60, 68, 69 y 75 van con las 5–8, y la 72 con la 7. La 74 va con la 12. La 70 es una política: se decide con la persona antes de escribir el plan. Atacan la causa del correctivo, que es el 77 % del coste.
2. Las 5–8 (que baton lleve el correctivo y la mecánica).
3. Las 9–13. La 15 va con la 9, porque las dos tocan `models.md` y el modelo de las partes difíciles.
4. Las 14, 16 y 17: cambios pequeños de prompts, plantilla y precios. La 14 es la que más ahorra, porque su fila es la más cara del run.

## 7. Qué no se pudo medir

- El coste real pagado: hay suscripción, y los USD son equivalentes de API.
- La causa de los despertares perdidos, como ya ocurría en la retro.
- Las sesiones de QA de Codex: no tienen transcript de Claude, solo sus salidas en `audit-pr/final/qa-*`.
- La parte de las 12 compactaciones atribuible a los avisos de subagentes de review. Hay una correlación de fechas en la fase C, pero no una prueba.
