# baton: el diseño

baton ejecuta un plan escrito por partes desde un chat de la app de escritorio de Claude, con las sesiones anidadas de la propia app y, desde la 0.3.1, un solo script pequeño de Node que escribe y valida el estado del run (D-73, que sustituye a D-11). Este documento explica el diseño de la 0.3 (una sesión por parte), el de la 0.2 (el A, una sesión para todo el plan) del que viene, cómo usa las sesiones nativas, qué conserva de foreman y por qué, las alternativas descartadas y las limitaciones conocidas. Las decisiones, con su porqué, están en [`DECISIONS.md`](DECISIONS.md): D-01…D-14 se fijaron al elegir el diseño A, D-58…D-70 son las de la 0.3, y las demás salieron al construir y probar.

## La 0.3: una sesión por parte

En la 0.3 el diseño B pasa a ser el de por defecto (`sessions: "per-part"`), y sustituye a D-02 (una sola sesión implementadora), D-07 (los modelos fijos del perfil) y D-08 (un solo repo y un worktree). La 0.2 sigue disponible con `sessions: "per-plan"`, y los runs de la 0.2 (`state.json` versión 1) se siguen leyendo.

- **Tres momentos** (D-58). La **propuesta**: `/baton:run` lee el plan y propone para cada parte el modelo y el esfuerzo del implementador, del revisor y del Critic, con el motivo y la sección del plan en que se apoya, y no crea nada. El **lanzamiento**, en el turno del sí del usuario: ramas, brief y la sesión de la primera parte. Los **eventos**: cada fin de turno de una parte.
- **Una sesión nueva por parte** (D-59), con su modelo y su esfuerzo, arrancada por el evento que cierra la parte anterior. Si la app no deja arrancarla (un turno automático tras una cadena rota), el coordinador propone una tarjeta y el usuario la pulsa (D-60).
- **El coordinador verifica** (D-61): árbol limpio en cada repo, commits, revisiones guardadas tal cual con su `### Criteria` y su `### Gates`, el Critic en PASS, las desviaciones con evidencia y la línea `Model:` de cada revisión.
- **Varios repos y el checkout** (D-62): `repos` del perfil, `workspace: checkout` (una sola ejecución abierta por checkout), `deliveryOrder`, el snapshot de submódulos y las entregas parciales en una pausa.
- **El proceso del repo** (D-66): hooks (`onStart`, `beforePart`, `afterPart`, `snapshot`, `deliver`, `onClose`, `afterMerge`) del coordinador o de la sesión, `untrackedPolicy` y el cierre (`/baton:status close`).
- **La autoridad** (D-67): filas con id, `authority.allow`, `alwaysAsk` y `neverDelegate`, la delegación durante el run (y con el sí de la propuesta), `humanBeforePublish: "ask-once"` y los choques con las decisiones de runs anteriores.
- **El plan tolerante** (D-68): `partHeading`, `decided`, la aceptación en línea, las pausas dentro de una parte y `/baton:plan --adapt`, que escribe un mapa con el hash del plan sin tocarlo.
- **Pausa y continuación** (D-69): «para» pausa y «stop» termina, el aviso a los 8 mensajes o despertares y la parada a los 9, retomar desde otro chat, y archivar las sesiones solo con el sí del usuario.
- **Eventos sin ruido y el vigilante** (D-75, 0.3.1): el fin de turno de una parte ya `done` y un `status: reviewing` se contestan sin lecturas; cada evento reconcilia con `list_sessions`; una parte `working` parada sin resultado recibe un solo «continue» y después se escala. No hay despertar de respaldo, porque la sonda S5 no se midió.
- **Review, entrega y cierre** (D-76, 0.3.1): un FAIL del Critic después de la última ronda de review da una ronda reservada de review y otra de Critic, sin replan, y el estado cuenta `rounds` y `criticRounds` aparte. Un `bind_pr` rechazado no para la entrega, y un `archive_session` que falla por sus argumentos se repite una vez. El cierre hace `git pull --ff-only` en cada base y da por bueno, sin preguntar, el gitlink que un merge commit deja un commit por detrás con el mismo árbol. La regla de shell prohíbe escribir archivos por shell y deja encadenar lecturas, y cada hook dice desde qué shell corre (`shell`: `pwsh` o `bash`).
- **La review con inventario** (D-77, 0.4): el revisor carga siempre las `reviewSkills` de los repos de la parte, lee todos los archivos de la parte en su HEAD en cada ronda y abre con un `### Inventory`, una fila por archivo con un dato citado, `N_scope = N_reviewed`. El coordinador lo comprueba con `scripts/batches.mjs inventory` (cuenta las filas, busca las skills y lee dos filas al azar) y devuelve la ronda si no cuadra. El revisor mira el glob entero de cada regla con detector, hace una pasada de datos personales con `testDomains` y declara los comandos fuera de lo permitido. Un FAIL del Critic exige un P1 o un P2: con solo P3 es un PASS con notas. Un P3 de documentación no abre ronda, y un hallazgo de documentación se corrige en toda la documentación. Las auditorías por tandas salen de `batches.mjs split`, y `check` falla si las tandas no suman el diff. La Critic va por defecto en las partes de backend con contrato público.
- **La review final de la PR y el tamaño de la entrega** (D-78, 0.4): antes de una entrega que publica (`pr`, `merge` o un hook `deliver`), la sesión de la última parte revisa la PR entera de cada repo en tandas de `batches.mjs`, un auditor fresco por tanda con las skills de review del repo y los ejes del plan y del perfil (`roles.finalReview`, Opus high por defecto, con `firstRound` opcional). Los 🟠 (P1 o P2) bloquean y abren una segunda ronda solo sobre sus archivos; los 🟡 (P3) se arreglan una vez dentro de la ronda; con 🟠 tras dos rondas decide la persona. Después, `scripts/delivery.mjs` mide la entrega por repo (archivos y líneas, con el desglose código, tests, detectores y baseline, docs) y pregunta antes de publicar si creció más que `sizeAlert` frente a la anterior o al `scope=` del plan; y para la entrega si lo que añade tiene un email fuera de `testDomains`. Un email que una corrección quitó sigue en la historia: se recomienda squash, y un `merge` de baton se entrega como rama. Una parte de cierre congela el código, pasa review y Critic, y solo después corre las repeticiones que certifican.
- **Gates honestos** (D-79, 0.4): cada gate da los tests ejecutados, saltados y condicionados; un test que no corre por una variable de entorno o por una categoría cuenta como «no ejecutado», nunca como verde, y la parte lo ejecuta o lo declara en `deviations:` con su evidencia, o el coordinador se la devuelve. El perfil acepta `gates[]` como objetos con `requiresEnv` y `ci` (las cadenas de 0.3 siguen valiendo), y el gate `ci` corre antes de cada entrega que publica. Un rojo que causa el diff del run nunca es una desviación: se arregla, o es la fila `scope` con el aviso de regresión. Un script de la parte comprueba cada paso y no borra ni sobrescribe tras uno fallido.
- **Correctivos, reaperturas y `--addendum`** (D-80, 0.4): un run `delivered` y sin cerrar se reabre con las palabras de la persona en este chat, «he visto esto en la PR: …», nunca con un comentario de la PR. El evento crea una parte `FIX-<n>` con sus palabras literales como brief (una sección de `brief.md`, «Parts added after the delivery»), las filas que la persona ya aprobó en el run, sus rondas, sus hallazgos en `findings.jsonl` y su sitio en el informe; el run pasa a `reopened` mientras trabaja, en la misma rama, y después se entrega otra vez a las mismas PR, con la review final solo de lo que cambió. `/baton:run --addendum <hoja>` propone la tabla solo de las partes de la hoja y, con el sí (escrito solo, como la aprobación), las añade al mismo run. `state.mjs` lo escribe con los eventos `reopen` y `addendum` y la lista `reopens`, cuyo `deliveredAt` cierra la reentrega; mientras dura, un `running` se escribe `reopened`.
- **Arranques y la cadena de respaldo** (D-81, 0.4): las sesiones abiertas por adelantado (propuesta 40) pasan a 0.5, porque la sonda S4 no se midió. Cuando la app no deja arrancar la sesión de una parte, la cadena es `start_session` (o `create_session` en un chat de Remote Control que solo tenga esa), después la tarjeta, después la parte enviada a una sesión viva del run (la de la parte recién hecha, puesta en el modelo y el esfuerzo aprobados de la fila) y, sin ninguna, la pregunta a la persona; el implementador como subagente del chat coordinador solo va con su sí (fila `subagent-implementer` de `supervisor.md`). Una sesión que arranca fuera de la carpeta de la parte (el reintento sin `cwd`, la tarjeta) escribe primero su `.write-check`. `state.mjs` guarda en `replacedSessions` las sesiones que una parte perdió, para no adoptarlas nunca otra vez por su nombre. El README dice los límites de la app: Remote Control, los turnos abiertos por otra sesión y los mensajes «queued».
- **La máquina, los límites de uso y la delegación** (D-82, 0.4): un `beforePart` de comprobación de la máquina (`machine`) mide, antes de las partes con Docker o E2E, la memoria libre del host y la de la VM de Docker, lista las sesiones vivas del run y los contenedores ajenos sin tocarlos, lo escribe en `machine-<parte>.md` y, por debajo del umbral de la persona, pregunta antes de arrancar la parte (`waiting.kind: "machine"`). La propuesta ofrece delegar `machine-environment` con la opción recomendada, nunca `scope`; bajo esa delegación el coordinador solo archiva o para sesiones del run y contenedores que el perfil declara. Una pregunta de una fila delegable ofrece «y lo mismo para las siguientes iguales». `archiveVerifiedSessions` es `true` por defecto. El límite de uso de la cuenta es una pausa con `resumeAt`, sin despertar programado. Una desviación aceptada en dos partes va al informe como cambio de perfil propuesto, y las lecciones de `settled.md` se escriben como clase.
- **La hoja antes de lanzar** (D-83, 0.4): antes de la tabla, la propuesta revisa la hoja en cinco listas (`R1`, `R2`…): lo que la persona debe tener (los `requirements` del perfil y las variables de `requiresEnv` de los gates, comprobadas como puestas o no, nunca su valor), los pasos que hará y las acciones que tiran sus sesiones, los criterios fuera del alcance de su parte, los supuestos del plan con la evidencia encontrada o no, y las acciones delegadas que el clasificador del modo auto denegará igualmente. Después, las preguntas abiertas del plan (`## Open questions`, cada una con su valor por defecto): la persona las contesta con el sí, una sin contestar toma su defecto, y una sin defecto ni respuesta no deja lanzar. Las respuestas quedan en el estado (`openQuestions` y `sheetReview`, solo con el evento `answers`) y, al lanzar, en `settled.md` con la pregunta y las palabras de la persona; el plan no se edita y su hash no cambia. Una pausa `(prep)` solo espera las manos de la persona: pregunta sus pasos de uno en uno, los que caducan al final, y la parte arranca sola tras el último «Hecho», sin delegación (`waiting.kind: "prep"`, `prepStep`); la persona puede adelantarla mientras corren otras partes (`prepAhead`), salvo los pasos que caducan.
- **Modelos, el explorer y la traza** (D-84, 0.4): `prompts/models.md` lleva Fable 5.2 (`fable`, 8/40 USD) con factor 4, el tramo de Haiku 5.5 por encima de 100K tokens (factor 0,05 en partes S y 0,25 en M y L), una parte de cierre que arregla código en Opus o partida en «evidencia» y «arreglos», la Critic y las auditorías en Opus high (Fable solo como Critic r1 opcional de la parte más concurrente), y el orden de una subida: autoverificación, un nivel más de esfuerzo y el modelo siguiente con menos esfuerzo; el primer FAIL de la Critic con un P2 en código nuevo propone subir las filas pendientes. El implementador arranca en `medium` y busca con `baton:explorer` (solo lectura, en Haiku), nunca con `Explore`. `state.mjs` añade una línea por evento a `events.jsonl` (hora, origen del turno, parte, decisión, contadores, arranque o tarjeta), y al entregar el informe da el coste por papel con `scripts/usage.mjs`, que lee los transcripts de las sesiones del run, porque `get_usage` solo da los límites del plan de la cuenta.

### El estado de una pausa

`state.paused` existe solo mientras el run está `paused` y tiene esta forma:

```json
"paused": {
  "at": "2026-11-01T10:40:00Z",
  "from": "running",
  "waiting": null,
  "parts": ["B"],
  "next": null,
  "held": [],
  "reason": "person",
  "resumeAt": null
}
```

- `from` y `waiting`: el estado y la pregunta que había al pausar, que «continúa» restaura.
- `parts`: las partes que estaban trabajando y recibieron `baton · pausa`.
- `next`: lo que sigue a una parte que cerró con `done` durante la pausa, el id de la parte siguiente o `"deliver"` si era la última. «continúa» lo trata como cualquier `done`: la pausa propia del plan con su entrega parcial, el arranque de la parte siguiente o la entrega.
- `held`: los resultados que llegaron durante la pausa y no eran un `done` válido, que «continúa» trata como si acabaran de llegar.
- `reason` y `resumeAt` (D-82): `person` para el «para» de la persona (o sin la clave, en un estado anterior a 0.4), y `usage-limit` para el límite de uso de la cuenta, con `resumeAt` la hora del reinicio en UTC, o `null` si la app no la dio. Antes de esa hora, «continúa» no manda nada salvo que la persona diga «ya».

### Archivos de estado en Windows

El coordinador escribe `state.json`, `decisions.md` y `settled.md` **solo con Write y Edit**, que guardan UTF-8. En las sondas de la parte 8, dos coordinadores dejaron bytes de cp1252 («ú», ««») en esos archivos en Windows, y un `json.load` en UTF-8 dejó de leerlos. Ni una redirección del shell (`>`, `Out-File`, `Set-Content` sin `-Encoding utf8`) ni un script deben escribirlos. La regla ya estaba en las skills («files changed with Write and Edit only»): la 0.3 la repite aquí por esa razón. Un archivo que ya tiene esos bytes se puede leer como latin-1 y reescribir con Write.

## El problema

Con planes largos, el usuario hacía de mensajero entre chats: copiaba rutas, pegaba «aplica esta revisión», autorizaba cada fase y vigilaba qué chat se había parado en un diálogo. foreman (v0.2) lo resolvió con código: un vigilante de 30 segundos, una máquina de estados, procesos `claude -p` para el revisor y el supervisor, hilos `--bg` y un panel propio. Funcionaba, pero con mucha superficie: guards, caché de marketplace, carreras entre el vigilante y la app, permisos de cada proceso. baton busca lo mismo con el 10 % de la complejidad apoyándose en lo que la app ya hace.

## Diseño A (0.2): un coordinador, una sesión implementadora por plan

Lo que sigue describe la 0.2. En la 0.3 es la opción `sessions: "per-plan"`.

- **El coordinador es el chat del usuario.** Con `/baton:run` lee las reglas del repo, crea el worktree y la rama del plan, escribe el estado y un solo brief con todas las partes, y arranca **una** sesión implementadora anidada en modo `auto`, con el worktree como carpeta. Cada aviso posterior lo atiende con `/baton:event`.
- **La sesión implementadora** sigue `prompts/implementer.md` y la parte del brief que nombra cada mensaje, con su commit de inicio: implementa, hace commits, ejecuta los gates y lanza un **revisor fresco** como subagente de solo lectura (`agents/reviewer.md`). Guarda cada revisión, aplica los hallazgos hasta tres rondas sin mandar ningún mensaje al coordinador, y termina el turno con un bloque `baton-result`.
- **La app despierta al coordinador** cada vez que la sesión termina un turno. El coordinador, con `/baton:event`, lee en una sola tanda el estado, el resultado, el `git log` de la parte y los veredictos, decide como supervisor con la tabla cerrada de `prompts/supervisor.md` y escribe en otra tanda: el estado, el mensaje de la parte siguiente o la respuesta, o la pregunta al usuario con botones y push. Con la última parte, entrega.
- **La entrega** sigue al repo: dejar la rama, abrir la PR (o actualizarla y comentarla si ya existe) o merge local. Nunca `--force` ni borrados. Al final, `report.md`.

### Cómo encaja con los límites de la app

| Límite (verificado en las pruebas) | Cómo lo resuelve baton |
|---|---|
| Solo un turno escrito por el usuario puede crear sesiones; ni el primer mensaje de una sesión creada por otra ni el aviso de otra sesión sirven. | Una sola sesión implementadora por plan, creada en el turno del lanzamiento, que el usuario teclea. Las partes se encadenan por mensajes, que sí se permiten en los turnos que abren los avisos. |
| Como mucho 10 mensajes a otras sesiones por cada mensaje del usuario en la sesión emisora; los avisos no lo reinician (D-33). | Un contador en `state.json`: como mucho 9 mensajes entre dos palabras del usuario y luego un botón «Continue». Un plan gasta un mensaje por parte y uno por respuesta o reintento; en las pruebas el pico fue 2. |
| `start_session` con `cwd` en el worktree de baton y `use_worktree: false`. | Aceptado sin diálogo de confianza; la sesión trabaja en la rama del plan, en `auto`. |
| Un subagente lanzado por el modelo funciona en `auto` y trabaja en la carpeta de su sesión. | El revisor es subagente de la sesión implementadora (D-03): cero mensajes por ronda y gates ejecutados en el worktree. `baton:reviewer` se resuelve con el plugin en scope `project` y el modelo y effort del brief. |
| Los `deny` del repo rigen en `auto` (sonda: `rm package.json` denegado por la regla de baton-lab y permitido en otro repo sin ella). | baton no toca los settings; el brief dice que una denegación no se esquiva. |
| La sesión anidada no lee lo que no está en su carpeta sin posible diálogo. | El coordinador copia al worktree el prompt del implementador, el del revisor y el plan (D-15); el implementador solo escribe dentro de su carpeta (D-04). |

## El coste del coordinador (0.2)

En las pruebas de v0.1 el chat coordinador se llevó el 73 % del coste de cada plan. La causa no era el tamaño de la skill, sino el número de llamadas: cada llamada relee todo el chat (de 95.000 a 217.000 tokens, unos 75.000 del prompt de sistema de la app), y un aviso hacía de media 8,3 llamadas y un lanzamiento 13,2 (D-47). La 0.2 separa la skill de lanzamiento (`run`) de la de eventos (`event`): cada aviso es una tanda de lecturas, una tanda de escrituras y una línea (D-48); hay un solo brief por plan, así que un aviso ya no escribe ninguno (D-49); el lanzamiento va por tandas (D-50) y la entrega se lee solo al final (D-51).

## El estado vive en archivos

`state.json`, `decisions.md`, `report.md` y `findings.jsonl` están en el checkout. El brief, `settled.md`, los resultados y las revisiones están en la carpeta del worktree, y al entregar se copian al checkout. Nada depende de la memoria del chat: tras una compactación o al reabrir la app, «sigue» o `/baton:status continue` reconstruyen la situación desde los archivos (D-09). Las respuestas que se dan durante el run, del plan o de la persona, se escriben en `settled.md`, que el revisor lee junto al «Already decided» del plan (D-37).

## Lo que conserva de foreman, y por qué

| Idea de foreman | En baton |
|---|---|
| Plantilla de plan con criterios y pausas del autor | `templates/plan.md` y `/baton:plan`; partes y criterios en inglés o español. |
| Revisor fresco `OK/NO/BLOCKED`, tres rondas (y la reservada tras un FAIL tardío del Critic, D-76) | Subagente de solo lectura con prompt fijo del plugin; la sesión solo le pasa hechos (parte, commit de inicio, ronda). |
| Tabla de autoridad cerrada con el porqué visible | `prompts/supervisor.md`; cada decisión es una fila en `decisions.md` y una línea en el chat. |
| Rama y worktree por plan con el prefijo del repo | `<prefix><plan>` en `.claude/worktrees/baton-<run>`, excluido de git. |
| Entrega según el repo | `branch`, `pr` (crear o actualizar y comentar), `merge` con `--abort` si falla. |
| Informe y registro de hallazgos | `report.md` con commits de git, revisiones, decisiones, respuestas y pulsaciones; `findings.jsonl` propone reglas cuando un hallazgo se repite. Desde 0.3.1 lo escribe `scripts/findings.mjs log` (reviews y Critic, con la hora de cada ronda), y `findings.mjs repeated` cuenta las categorías por plan (D-74). |

**Lo que se tira:** el vigilante, la máquina de estados, los procesos `claude -p`, los hilos `--bg`, el panel propio y los guards. La app ya despierta al coordinador, ya muestra las sesiones en la barra lateral y ya avisa cuando una necesita al usuario.

## Alternativas descartadas

- **B · Una sesión por parte, creadas todas al lanzar.** Cada parte tendría contexto limpio, pero todas las sesiones tendrían que crearse en el turno del lanzamiento (límite 1), y cada una empezaría a trabajar sin esperar a la anterior, salvo que se la frenara con instrucciones. La 0.3 lo resuelve de otra forma: cada sesión la arranca el evento que cierra la parte anterior, y cuando la app no deja arrancarla queda una tarjeta (D-59, D-60).
- **C · Todo dentro de la sesión del usuario** (implementar y revisar con subagentes, sin sesión anidada). Sin mensajes entre sesiones, pero el chat del usuario se llenaría con todo el trabajo y se compactaría pronto, que es justo lo que el usuario quería evitar (patrón P5 de foreman).

## Limitaciones conocidas

- El lanzamiento lo teclea el usuario; otra sesión no puede lanzarlo.
- Un plan muy largo sin pausas ni preguntas pide una palabra cada 9 mensajes o despertares, con un aviso a los 8.
- Una sesión que la app no deja arrancar en un turno automático queda como tarjeta: hace falta un clic.
- Nada de la app se vio en vivo en la 0.3: la ronda de la parte 9 corrió en el laboratorio con sesiones `claude -p` reales y las herramientas de sesión de la app simuladas (D-70).
- Las carpetas vacías de los worktrees se quedan mientras vive su sesión implementadora (D-35).
- `settings.local.json` no llega al worktree (D-31).
- Los diálogos de permiso de la sesión implementadora solo los ve la barra lateral.
- El contexto de la sesión implementadora crece con el plan; los briefs son autosuficientes para mitigarlo.
- La ruta del NO (revisión con hallazgos, arreglo, ronda 2) solo se ha probado con una sonda sin sesiones: las 10 revisiones de las pruebas en vivo dieron OK en la ronda 1.
