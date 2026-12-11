# baton 0.6: lo que queda tras la retro de elicitation de MSG y el run de 0.5

Fecha: 2026-12-11. Base: `main` en c13f8cf (0.5.0).

## Fuentes y método

- **La retro del run `elicitation` de MSG**, con los puntos N1–N10, en `C:/MSG/.claude/runs/_baton-trazas/retro-elicitation.md`.
  - El run corrió entero con baton 0.3.0 y cerró el 2026-12-11 a las 09:04:16Z.
  - Su §10 sigue los puntos de la retro post-fase6.
  - Las retros anteriores de MSG, en la misma carpeta, se citan para contar las veces.
- **El run `plan-0-5-es`, que construyó 0.5.**
  - Lo coordinó este repo a mano con el plugin 0.3.0 instalado.
  - Sus archivos están en `.claude/runs/plan-0-5-es/`: `report.md`, `decisions.md` y `state.json`.
  - Cuando algo solo consta en el chat del coordinador, su fila lo dice.
- **Lo visto el 2026-12-11, tras el run:**
  - el archivado de la sesión de la parte 1;
  - el borrado de la carpeta vacía de su worktree;
  - la actualización del plugin a 0.5.0.
- **Las sondas de la app**, en `docs/probes/0.4-app-results.md`:
  - S1 dio «falla», con un resultado parcial;
  - S2 sigue «no medida», con indicios parciales;
  - S3–S6 siguen «no medida» (S4 con un indicio parcial del run de 0.5, R1).

Cada punto se comprobó contra lo que hacen las skills, los prompts y los scripts de 0.5.0, no contra lo que dice la documentación.

Estados:
- **Arreglado**: 0.3.1, 0.4 o 0.5 hace que ocurra.
- **Parcial**: cubre una parte.
- **Abierto**: nada lo cubre.
- **No es de baton**: lo arregla MSG o la app.

**Ningún «arreglado» de 0.3.1, 0.4 o 0.5 se ha visto en vivo.** El plugin instalado fue 0.3.0 hasta el 2026-12-11, cuando se actualizó a 0.5.0 a nivel de usuario. Lo usará el próximo run.

## 1. Cruce de la retro elicitation (N1–N10)

En resumen: 2 arreglados, 6 parciales, 1 abierto y 1 que no es de baton.

| Id | Estado | Lo que lo cubre o lo que falta |
|---|---|---|
| N1 la Critic r1 de P3 dio FAIL porque el registro de hallazgos llegó tarde | Parcial | `findings.mjs log` no escribe dos veces la misma línea y puede correr en cada evento (`scripts/findings.mjs:16`). Pero el coordinador solo lo llama en las escrituras de un `done`, `blocked` o `failed` y antes de un replan (`skills/event/SKILL.md:174`). Además, las reviews y la Critic corren en primer plano dentro del turno de la parte (`prompts/implementer.md:31`), y un fin de turno `reviewing` va por la ruta tranquila, que no lee nada (`skills/event/SKILL.md:41-44`). Por eso, entre la última review y la Critic no suele haber un evento del coordinador: en elicitation lo hubo solo porque el límite de uso cortó el turno. La Critic de baton no mira el registro: esa comprobación venía de la hoja de MSG |
| N2 el límite de 5 h cortó P3 y hizo falta un «continua» | Parcial | 0.4 lo trata como una pausa con `resumeAt` (D-82, `skills/event/SKILL.md:309`). Pero nada despierta al chat cuando se restablece el límite, y sigue haciendo falta «continúa» (`README.md:390`). Despertarlo solo depende de la sonda S5 |
| N3 `Copy-Item` de los archivos de las sesiones en cada evento | Arreglado | Desde 0.3.1 los runs están en `runsDir`, `.baton/runs` por defecto (D-72), y el coordinador lee los archivos de las partes allí mismo. Una salvedad: MSG trabaja con `workspace: checkout` y sin `runsDir` en su perfil, así que su próximo run escribirá en `.baton/runs` dentro del checkout. Ese caso, `.baton/runs` en la carpeta del chat, es el (a) de S1, y sigue «no medida» (`docs/probes/0.4-app-results.md:30`) |
| N4 `archive_session` con una segunda llamada en las tres partes | Parcial | D-87 ya leyó la descripción de la herramienta, que dice que `session` se deja fuera salvo que una denegación lo cite. Aun así, manda los dos campos con el mismo id, y si la app cambia la llamada la repite una vez con lo que pida el error (`docs/DECISIONS.md:807-809`, `skills/event/SKILL.md:193-198`). El 2026-12-11 la primera llamada dejó fuera `session`, como pide la herramienta, y aun así se denegó: el hook no puso el id sino una etiqueta descriptiva, con el título, la carpeta, la última actividad y el id. Así que lo más probable es que la app también cambie la primera llamada que lleva el id, y se gaste la repetición. No se ha visto en vivo. La retro también proponía poner `archive_session` en la lista de permitidas del coordinador. No se hace, porque baton nunca cambia los ajustes de la persona (D-14) |
| N5 review libre sobre un commit que solo toca documentos | Abierto | La «review libre» es una regla de la hoja de MSG, pero baton pide lo mismo por su cuenta. En una parte de cierre, la Critic va antes de las repeticiones que certifican, y un cambio posterior vuelve a pasar por una ronda de review y otra de Critic (`prompts/implementer.md:69`, propuesta 57). Y ningún commit puede ir después de la última ronda de la parte (`prompts/implementer.md:57`). Así que un commit que solo anota los resultados de las repeticiones cuesta una ronda de review y otra de Critic |
| N6 tres rondas por una sola clase de defecto de documentación | Parcial | La propuesta 46, dentro del paso 4 del bucle de review (`prompts/implementer.md:56`), manda buscar la afirmación falsa en toda la documentación y corregirla en cada sitio. No pide lo otro de la retro: que el reviewer liste todas las variantes de la frase, ni que el resultado pegue la búsqueda y el número de coincidencias |
| N7 el hook `snapshot` con `pwsh -File` y un hashtable | No es de baton | Es un hook `by: session` con un `text`: lo que hay que hacer lo escribe el perfil de MSG, y baton se lo pasa a la sesión. MSG ya lo ha cambiado: su `.claude/baton.json` pide llamar al script dentro del proceso, nunca con `pwsh -File`, y sin el prefijo de fase en el mensaje (el hook ocupa las líneas 65-73 y el texto, la 72). La retro pedía además una nota en los hooks de `templates/baton.json`. No se añade: el texto de un hook de sesión es del repo, y los hooks del coordinador ya corren dentro del proceso con la herramienta PowerShell (`skills/run/hooks.md:12`) |
| N8 la subida a 0.5 con el run vivo | Parcial | **(a)** el clasificador denegó al coordinador escribir `standingDelegations`, y «Upgrading» (`README.md:65`) no dice quién la escribe. **(b)** El machine check es «an example to copy into beforePart» (`templates/baton.json:16`), y MSG ya usa `beforePart` para su hook de sesión. Una clave solo admite un hook, y `skills/run/hooks.md:73` dice que no pueden compartirla. **(c)** No hay un campo oficial para anotar una actualización de baton con el run vivo; el coordinador se inventó `batonUpgrade` |
| N9 la nota duplicada de la sesión archivada de P2 | Arreglado | Los avisos de la sesión de una parte ya `done` van por la ruta tranquila, que no lee nada (`skills/event/SKILL.md:40`) |
| N10 los contadores de `state.json` y las horas de `decisions.md` | Parcial | Lo cubren D-86, porque cada fila la escribe `decisions.mjs` con la hora del reloj, y D-74, que dejó sin uso el campo `logged`. Además, cada parte tiene `doneAt` desde 0.3.1 (D-73, `templates/state.json:54`). Lo que no cubre: la persona delegó `install-software` solo para actualizar baton, y 0.5 rechaza esa delegación. `prompts/supervisor.md:46` y `:55` la rechazan, y `scripts/state.mjs:508` rechaza toda fila delegada que esté en `neverDelegate` (D-89). La retro pedía escribirla como excepción con nombre |

**Seguimiento de la retro post-fase6** (su §10): la N5 de aquella retro, `archive_session` con `session`, «no aplicado en la práctica»: las tres partes necesitaron una segunda llamada. Es la N4 de arriba.

## 2. Lo que enseñó el run de 0.5

El run se coordinó a mano con 0.3.0, con la delegación de la persona «que no se detenga por nada».

| # | Qué pasó | Evidencia | Qué dice de baton |
|---|---|---|---|
| R1 | Las partes 1 y 2 tuvieron sesión propia. La 1 arrancó en el turno del lanzamiento y la 2 con el «sigue y arranca» de la persona. Antes, la app había rechazado un arranque de la parte 2 en un turno automático, con `cwd` en el worktree, que es como arranca 0.3.0 (su `skills/event/SKILL.md:120`). Para las partes 3–11 y la review final no se intentó ningún arranque: el coordinador las mandó por mensaje a la sesión viva de la parte 2. Eso es el paso 3 de D-81, pero saltándose el arranque y la tarjeta, que D-81 pone antes, por la delegación de la persona | Filas de `decisions.md` de las 22:56Z y 23:25Z, y de las 23:39Z a las 06:19Z | **No está claro qué rechaza la app: el turno automático o el `cwd`.** Antes hubo otro rechazo en un turno automático, el de P4 en fase5, sin que conste su `cwd` (retro fase5, B6). Pero proyecciones-version, fase6, post-fase6 y elicitation arrancaron sin `cwd` y todos sus arranques salieron bien, varios desde turnos automáticos. D-62 cuenta diez arranques correctos en turnos de eventos. En el run `seg`, un `cwd` igual a la carpeta del chat se rechazó en un turno automático y el mismo arranque sin `cwd` pasó (`docs/probes/0.4-app-results.md:19`). 0.5 ya quita el `cwd` cuando es la carpeta del chat y, ante un rechazo que «names another place», reintenta una vez sin `cwd` antes de la tarjeta (D-72, `skills/event/SKILL.md:265-269`). La fila del rechazo de este run lo explica con la regla del turno («the app starts sessions only on the person's own words»), pero son palabras del coordinador: el texto de la app no se guardó. Lo que queda para S2 es medir si se rechaza en un turno automático un arranque con el worktree como `cwd`, y con qué texto. Lo que sí se vio: un mensaje desde un turno automático despertó una sesión viva parada diez veces (seis seguidas antes del límite de uso de la parte 8 y cuatro después), lo que contesta en parte la sonda S4 |
| R2 | Esa sesión viva llevó diez partes (de la 2 a la 11) y la review final | `report.md:123`; que compactó por el camino solo consta en el chat del coordinador | Una sola sesión para muchas partes acumula contexto. La fila de las 23:39Z dejó `clear_session` en manos de la persona |
| R3 | La app siguió entregando fines de turno sin ninguna palabra de la persona: 13 a la altura de la parte 8. Al final, `wakesSinceUser` daba 26, pero puede que ese contador no se pusiera a cero con el «continúa» de las 03:21Z, cuando `messagesSinceUser` sí se reinició. La prueba firme son los 13 | Fila de las 02:42Z; `state.json` | **Contradice a D-56** (`docs/DECISIONS.md:121`), que vio dos veces cómo se perdía el undécimo despertar y en la que se apoya la parada en 9. El límite de mensajes, en cambio, está medido: el undécimo `SendMessage` se rechaza (D-33). En este run los mensajes llegaron a 7 a las 02:42Z, y a 8 con el arranque de la parte 8, por debajo del límite de 10; al final eran 5 desde la última palabra de la persona, a las 03:21Z |
| R4 | El límite de uso de 5 h paró el run dos veces, en las partes 1 y 8. Las dos se retomaron en la misma sesión tras el reinicio, con un «continúa» | Filas de las 22:22Z y 03:21Z | Es lo mismo que N2 |
| R5 | `archive_session` sobre la sesión de la parte 1 se denegó con «pinned or in use», aunque `get_session` da `pinned: false`. Hay dos denegaciones con fila (`archiveTries: 2` en `state.json`); una tercera, al cierre, solo consta en el chat del coordinador. El 2026-12-11 pasó, en el turno de la persona, repitiendo la llamada con la etiqueta del hook | Filas de las 23:25Z y 00:21Z; el archivado del 2026-12-11 | La herramienta rechaza una sesión abierta en pantalla salvo que la persona lo permita en la tarjeta de la app. Es probable que fuera eso, como ya enumera D-87 |
| R6 | `git worktree remove` liberó el worktree en git, pero su carpeta vacía quedó ocupada por las sesiones del run. La de la parte 2 se archivó al cierre (solo consta en el chat del coordinador; `state.json` no lo recoge); tras archivar la de la parte 1 el 2026-12-11, `rmdir` la borró | `report.md`, «Branch»; 2026-12-11 | `README.md:398` lo dice, pero el cierre no la borra después del último archivado |

## 3. Lista para 0.6

Las prioridades van de 1 (más alta) a 3. «Veces» cuenta en cuántos runs sale el punto: elicitation, el run de 0.5 y los runs anteriores de MSG que cada fila nombra en «Fuentes» (de las catorce retros anteriores de `_baton-trazas/`, o de una D- cuando la retro no lo recoge).

| # | Cambio | Fuentes | Veces | Prioridad |
|---|---|---|---|---|
| 1 | **Medir en la app las sondas S2, S4 y S5** (`docs/probes/0.4-app.md`). S2: si en un turno automático se rechaza un arranque con el worktree como `cwd`, y con qué texto. Un arranque sin `cwd` desde un turno automático ya se ha visto aceptado (R1), y el `cwd` igual a la carpeta del chat ya lo trata D-72. S4: de ella dependen `openAhead` y el paso 3 de D-81. S5: de ella depende la fila 2. Lo que enseñan R1 y elicitation entra como resultado parcial. El caso (a) de S1, `.baton/runs` en la carpeta del chat, lo cubre la comprobación de escritura de la primera parte (D-72). Amplía D-71 (los resultados de las sondas) | R1 · elicitation §4 | 2 | 1 |
| 2 | **Reanudar solo tras el límite de uso.** Un despertar programado a la hora de `resumeAt`, cuando la persona lo ha delegado (una fila nueva o `next-part`). Mientras S5 no esté medida, sigue como en 0.5. Cambia D-75 y D-82, que hoy no programan ningún despertar y piden el sí de la persona antes de uno (`skills/event/SKILL.md:312`) | N2 · R4 · fase5 B7 · `fase4a` y `fase4a-limites` (D-82) | 5 | 1 |
| 3 | **El registro de hallazgos antes de la Critic.** El coordinador llama a `findings.mjs log` en cada evento de la parte que lea sus archivos, no solo en `done`, `blocked` o `failed`; el script ya es idempotente. Eso no basta, porque la review y la Critic suelen ir en el mismo turno de la parte (N1). Así que hay que elegir entre dos cosas: (a) la parte escribe `findings-<parte>.jsonl` en su carpeta antes de lanzar la Critic, la Critic (o la hoja) comprueba ese archivo y no el registro, y el coordinador lo une al registro en el `done`; o (b) el brief dice que el registro se completa en el `done`, para que ninguna hoja pida a su Critic comprobarlo antes. Cambia cuándo corre `log` según D-86. En post-fase6 otra Critic dio FAIL por el registro del coordinador, aunque allí la causa fue una línea rota y no el momento (retro post-fase6, N1) | N1 · post-fase6 N1 | 2 | 1 |
| 4 | **`archive_session`: resolver lo de `session`.** Una sonda en vivo de la primera llamada de D-87, con el id en `session`. Si la app la cambia igualmente, la primera llamada deja fuera `session`, como dice la herramienta, y se mantiene la repetición con la entrada exacta que cite la denegación. Ninguna de las dos formas promete ahorrar la repetición: dejar fuera `session` solo alinea baton con la herramienta. Cambia D-87. Para una sesión abierta en pantalla, que la app rechaza con «in use», el archivado se deja para el cierre: en el turno de la persona y con su permiso en la tarjeta de la app | N4 · R5 · fase5 B8 · cap-fiabilidad · `post4c-idem` (según D-76; su retro anota tres sin error) · `proyecciones-version`, `fase6` y `post-fase6` (D-87) | 8 | 2 |
| 5 | **El machine check y un hook `beforePart` de sesión a la vez**: `beforePart` como lista, o el machine check en una clave propia. Cambia la forma de `beforePart` de D-82, que hoy no deja compartir la clave (`skills/run/hooks.md:73`) | N8 (b) | 1 | 2 |
| 6 | **Las delegaciones permanentes las escribe la persona.** «Upgrading» debe decirlo, y `/baton:setup`, en el turno de la persona, ofrece escribirlas. Un coordinador nunca escribe su propia delegación, y el clasificador hace bien en denegarlo. Amplía D-89, que define la clave pero no quién la escribe | N8 (a) | 1 | 2 |
| 7 | **El tope de despertares.** Volver a medir el de la app, porque R3 contradice a D-56, y ajustar a la medida la parada de baton en 9. Además, que una delegación, del run o permanente, como «que no se detenga» deje seguir con un aviso en vez de parar. Solo los despertares: cambia la parada en 8 y 9 de D-69 y vuelve a medir lo que vio D-56; el límite de mensajes está medido y D-33 no cambia | R3 | 1 | 2 |
| 8 | **Un commit que solo anota resultados no abre ronda.** Si tras la Critic de una parte de cierre lo único que cambia son documentos que anotan los resultados de las repeticiones, no hace falta otra ronda de review y Critic. Basta con que el coordinador compare cada cifra con su fuente, por ejemplo el TRX. La review queda para los cambios de código o de contrato. Cambia D-78, la parte de cierre (`prompts/implementer.md:69`, propuesta 57), y D-77, ningún commit tras la última ronda (`:57`, propuesta 30) | N5 | 1 | 2 |
| 9 | **Todas las variantes de una afirmación falsa.** Cuando un hallazgo es una afirmación falsa en la documentación, el reviewer lista todas sus apariciones por familia de frases, y el resultado pega la búsqueda y el número de coincidencias antes de la ronda siguiente. Amplía D-77 (hallazgos de documentación, propuesta 46) | N6 | 1 | 3 |
| 10 | **Una parte mandada a una sesión viva que ya llevó otras.** Decidir si `clear_session` entra como fila delegable, o si se cambia de sesión cada cierto número de partes. No está medido si `clear_session` funciona desde un turno automático. Amplía el paso 3 de D-81 y toca D-92 | R2 | 1 | 3 |
| 11 | **Actualizar baton con un run vivo.** Un campo oficial en `state.json` para anotarlo (qué versión, cuándo y qué cambios de perfil quedaron aplicados o pendientes). «Install» (`README.md:36-50`) ya dice que el plugin va a nivel de usuario y que hace falta una sesión nueva; «Upgrading» debe repetirlo. Además, «Install» dice que para actualizar se hace `marketplace update` y se instala otra vez, y el 2026-12-11 se hizo `marketplace update` y después `claude plugin update baton@baton` en lugar de instalar otra vez. Ese comando pidió «Restart to apply changes», que puede significar reiniciar la app y no solo abrir una sesión nueva; no está medido cuál de las dos hace falta. Del comando, solo hay que cambiar «instalar otra vez» por `plugin update`. Amplía D-86 (un campo nuevo de `state.json`), D-12 (el comando para actualizar de «Install») y D-96 («Upgrading») | N8 (c) | 1 | 3 |
| 12 | **Una delegación de una fila de `neverDelegate` para un solo caso**, como excepción con nombre y alcance; por ejemplo, `install-software` solo para el plugin baton. Cambia D-67 y D-89, que hoy la rechazan entera | N10 | 1 | 3 |
| 13 | **La carpeta vacía del worktree:** tras el último archivado, el cierre borra la carpeta vacía con `rmdir`. Amplía D-35 y D-82, que ya archiva por defecto las sesiones verificadas | R6 | 1 | 3 |
| 14 | **El reviewer redirige la salida de un gate.** El reviewer de elicitation sacó con `*>` cinco salidas de gate, y `agents/reviewer.md:42` lo prohíbe. Hay que repetírselo o ver por qué lo hace. De lo demás que la retro y el run de 0.5 anotaron como «un comando por llamada», 0.5 ya permite las lecturas encadenadas con `&&`, `\|\|` o `;` (D-76, `prompts/implementer.md:14`), el código de salida y el bucle de espera (D-88, `:15-17`), y un `cd … &&` delante del gate de un repo (`agents/reviewer.md:42`, D-93). Las partes del run de 0.5 trabajaban con el prompt de 0.3.0, que aún decía «never chained». Lo que 0.5 sigue sin permitir es una lectura con una tubería o con un `cd` delante; el run de 0.5 lo aceptó como desviación en las partes 8–11 (`verified.deviations` en `state.json`), y fase6 lo hizo también (F1, `cd … && git grep`). Hay que decidir si D-76 las admite. En fase6 fue la parte, no el reviewer, la que redirigió fuera de `run.ps1` (retro fase6, línea 157); por eso la redirección del reviewer solo cuenta en elicitation | elicitation §6 · filas de `done` del run de 0.5 · fase6 N7 · proyecciones-version N6 | 4 | 3 |

### Lo que toca a MSG, no a baton

- **Ya hecho en su perfil**, `.claude/baton.json`, modificado a las 09:59:26Z del 2026-12-11:
  - N7, el texto del hook `snapshot`;
  - la entrada de `standingDelegations` con `plan-pause` y las palabras de la persona del 2026-12-07.
- **N5:** quitar la review libre de su hoja no ahorra nada mientras la fila 8 no esté hecha, porque baton pide esa ronda por su cuenta.
- **N1:** que su hoja no pida a la Critic comprobar el registro de hallazgos antes del `done` de la parte, hasta que la fila 3 de arriba lo resuelva.
- **La hoja debe nombrar el test de contrato** que congela el hash de un archivo que cambia, como `rubric.md` en P1 (retro elicitation §6).

### Lo que toca a este repo

- **Un `CLAUDE.md` con las dos reglas que propone el informe de 0.5** («Repeated findings», con categorías que salen en los planes 0.3, 0.4 y 0.5):
  - **docs:** al cambiar una regla, barrer en el mismo commit todos los archivos que la nombran;
  - **error-handling:** cada escalado o salida nueva nombra su ruta de vuelta.

  El repo no tiene `CLAUDE.md`, y crearlo lo decide la persona.
- **El gate del perfil, `claude plugin validate . --strict`** (`.claude/baton.json:3`), se corrió con la ruta del worktree en lugar de `.` en ocho partes, de la 4 a la 11. Cada vez se aceptó como desviación (`verified.deviations` de esas partes en `state.json`). D-82 manda proponer un cambio de perfil para una desviación que se repite: escribir el gate con la ruta, o aceptar las dos formas.

## 4. Sin ver en vivo

- **Ninguna skill de 0.4 o 0.5 ha coordinado todavía un run real.** El primero será el próximo.
- **La lista «Not seen live» de 0.5** (`README.md:226-238`).
- **Las sondas S1–S6** (`docs/probes/0.4-app.md`):
  - S1 dio «falla», con un resultado parcial;
  - S2 sigue «no medida», con indicios parciales;
  - S3–S6 siguen sin medir.

  R1 contesta en parte S4: un mensaje desde un turno automático despierta una sesión viva parada. Quedan sin medir el coste de una sesión que espera horas, si caduca y cómo cuenta en la cuota.
