# baton 0.5: lo que queda tras cruzar las retros de MSG con 0.4.0

Fecha: 2026-12-10. Base: `main` en 28261d7 (0.4.0).

## Fuentes y método

Hay cuatro retros de MSG posteriores al plan de 0.4. Todas se hicieron con baton 0.3, porque el plugin instalado sigue siendo 0.3.0. Están en `C:/MSG/.claude/runs/_baton-trazas/`:
- `retro-fase5.md` (B1–B15);
- `retro-proyecciones-version.md` (N1–N14);
- `retro-fase6.md` (N1–N17);
- `retro-post-fase6.md` (N1–N10).

Cada punto se comprobó contra lo que hacen las skills, los prompts y los scripts de 0.4.0, no contra lo que dice la documentación. Las comprobaciones clave se repitieron a mano:
- `archive_session` sin el campo `session` escrito;
- `findings.mjs` lee solo archivos `review-` y `critic-`;
- `reviewRounds` solo se fija en el perfil;
- los `presses` de `proposal` y `launch`;
- la propuesta solo ofrece delegar `machine-environment`.

Estados:
- **Arreglado**: 0.4 hace que ocurra.
- **Parcial**: cubre una parte.
- **Abierto**: nada lo cubre.
- **No es de baton**: lo arregla MSG o la app.

**Ningún «arreglado» se ha visto en vivo.** La ronda de 0.4 corrió con la app simulada (`README.md`, «Not seen live»).

## 1. Cruce por retro

### fase5 (B1–B15)

En resumen: 7 arreglados, 8 parciales y ninguno abierto.

| Id | Estado | Lo que falta |
|---|---|---|
| B1 rondas de review contradictorias | Parcial | Una ronda abierta por un FAIL de la Critic sigue contando para el límite (`implementer.md:43`) |
| B2 copia a mano de los archivos de las sesiones | Arreglado | `runsDir` `.baton/runs`; falta medir que se pueda escribir cuando el run trabaja en el checkout |
| B3 archivado de la última sesión | Arreglado | — |
| B4, B5 horas y `state.json` | Parcial | Horas estimadas, `startedAt` y `presses` sin todos los mensajes de la persona (fila 6) |
| B6 tarjeta y 6 h de espera nocturna | Parcial | Depende de la propuesta 40 (sesiones abiertas por adelantado) |
| B7 límite de uso | Arreglado | — |
| B8 reintento de `archive_session` | Arreglado | — |
| B9 `background` de menos de 80 caracteres | Parcial | No dice cuál es el mínimo ni reintenta |
| B10 el reviewer sin MCP | Arreglado | «Computed for you» |
| B11 `reviewer_usage` en 6 formatos | Parcial | El campo no tiene formato fijo ni se comprueba |
| B12 el coordinador hace la pausa con Playwright | Parcial | Falta un subagente de trabajo y saber de quién es cada pestaña |
| B13 despertares mientras se espera la review | Arreglado | — |
| B14 las tarjetas pierden el nombre | Arreglado | El título |
| B15 un defecto apuntado como límite sin preguntar | Parcial | Solo cubre los rojos que causa el propio run |

### proyecciones-version (N1–N14)

En resumen: 3 arreglados, 6 parciales, 3 abiertos y 2 que no son de baton.

| Id | Estado | Lo que falta |
|---|---|---|
| N1 horas de `decisions.md` | Parcial | Las filas llevan una hora libre que nadie ordena |
| N2 `state.json` | Parcial | `presses` sin todos los mensajes de la persona (fila 6) |
| N3 trabajo de pausa en segundo plano | Parcial | No hay agente `baton:worker` con modelo, esfuerzo y primer plano |
| N4 `stop_terminal_tab` | Abierto | baton no conoce las pestañas de terminal |
| N5 un cambio necesario apuntado como «fuera de alcance» | Abierto | No hay regla que lo convierta en `question` |
| N6 «un comando por llamada» | Parcial | Las lecturas encadenadas ya pasan; un comando con su `exit=` o un bucle de espera, no |
| N7 copia de archivos | Arreglado | — |
| N8 `findings.jsonl` vacío | Arreglado | — |
| N9 `archive_session` | Parcial | La primera llamada aún no lleva `session` |
| N10 gates en paralelo y un TRX sobrescrito | Abierto | No dice «en serie» ni da carpeta de resultados |
| N11 `reviewRounds` y `createdBy` en el plan | Parcial | `branchCreatedBy` ya va en el plan; `reviewRounds` y el snapshot, no |
| N12 memoria de la VM | Arreglado | La comprobación de máquina |
| N13, N14 | No es de baton | El plan y el `AGENTS.md` de MSG |

### fase6 (N1–N17)

En resumen: 5 arreglados, 9 parciales, 2 abiertos y 1 que no es de baton.

| Id | Estado | Lo que falta |
|---|---|---|
| N1 una pausa sin paso humano pregunta «sigue» | Parcial | Solo las pausas `(prep)` siguen solas; la propuesta solo ofrece delegar `machine-environment` |
| N2 archivos sin seguir de la persona | Arreglado desde 0.3 | MSG tiene `untrackedPolicy: ignore`; con `exclude-local` se arregla |
| N3 el clasificador deniega a la sesión lo que el coordinador sí puede hacer | Parcial | No existe `needs: coordinator` |
| N4 el stack de Docker caído | Parcial | La comprobación de máquina mira Docker pero no los contenedores del run |
| N5 un test fuera del mapa | No es de baton | — |
| N6 copia de archivos | Arreglado | — |
| N7 «un comando por llamada» (esperas con `Start-Sleep` y cadenas) | Parcial | Igual que proyecciones N6 |
| N8 memoria | Arreglado | El umbral lo calibra MSG |
| N9 `archive_session` rechazado 5 veces | Parcial | No se apunta el motivo del rechazo |
| N10 un turno acaba con la review en marcha | Arreglado | — |
| N11 el botón no lleva el sí escrito a las preguntas abiertas | Parcial | Las preguntas sin respuesta por defecto y las delegaciones se escriben a mano |
| N12 cuerpos de PR con errores | Parcial | No comprueba `baseRefName`; faltan marcadores para las PR hermanas, el orden de merge y el SHA del snapshot |
| N13 carpetas vacías tras un borrado | Abierto | — |
| N14 la review gratis tras la Critic | Arreglado (el guardado) | El coste depende del plan |
| N15 horas y estado | Parcial | Igual que proyecciones N1, más los `presses` del coordinador |
| N16 auditorías y preguntas fuera de `findings.jsonl` | Abierto | `findings.mjs` no lee la review final ni las tandas |
| N17 `reviewRounds` en el plan | Parcial | Igual que proyecciones N11 |

### post-fase6 (N1–N10)

En resumen: 1 arreglado, 6 parciales, 1 abierto y 2 que no son de baton.

| Id | Estado | Lo que falta |
|---|---|---|
| N1 13 hallazgos en una línea rota | Parcial | `log` nunca escribe una línea rota y se para ante un registro roto. Pero no registra las tandas de auditoría (23 de los 27 hallazgos), y con exit 1 solo deja una fila. Ningún test prueba `log` contra un registro roto |
| N2 lo que quedó abierto tras una espera de 8 h | Parcial | Al retomar solo se miran las sesiones, no los puertos, pestañas ni logins |
| N3 copia de archivos | Arreglado | — |
| N4, N8 | No es de baton | Scripts de MSG y la CLI de Cursor |
| N5 `archive_session` sin `session` | Parcial | Igual que antes |
| N6 un naranja repetido se pregunta dos veces | Parcial | El botón «y los siguientes» no vale para `spending` |
| N7 una pregunta mixta | Abierto | — |
| N9 `presses` y horas | Parcial | Faltan mensajes de la persona y `startedAt` va antes de la fila de arranque |
| N10 delegaciones permanentes | Parcial | `authority.allow` existe, pero sin las palabras de la persona, sin fecha y sin alcance |

## 2. Lista para 0.5

### Ya decidido para 0.5 (§1 del plan de 0.4; la 40, por D-81)

- **11**: las versiones `@latest` en hooks y gates se marcan como riesgo.
- **24, 32 y 38**: `claude -p` con el modelo exacto. Con eso llega también la opción 1 de la propuesta 41, el reviewer con turno propio.
- **40**: las sesiones abiertas por adelantado, pendientes de la sonda S4. Cerrarían también B6.
- **Gates por repo** (la mejora 7 de 0.3) **y CI local** (D13 de 0.3).
- **El cierre con QA** (D12).
- **Recursos exclusivos** (D11 de 0.3).

### Nuevo, de las retros

Las prioridades van de 1 (más alta) a 3. «Veces» cuenta en cuántas retros sale el punto.

| # | Cambio | Retros | Veces | Prioridad |
|---|---|---|---|---|
| 1 | **`archive_session` con `{ "session": "<id>" }` escrito tal cual** en «Archiving sessions» y en el cierre, y el motivo de cada rechazo en `decisions.md` | proy N9 · fase6 N9 · post N5 (fase5 B8 pedía el reintento, ya arreglado) | 3 | 1 |
| 2 | **`findings.mjs log` lee también la review final, las tandas de auditoría y las preguntas escaladas.** Un exit 1 escala a la persona en vez de dejar solo una fila. Un test de `log` contra un registro roto | fase6 N16 · post N1 | 2 | 1 |
| 3 | **Un cambio necesario fuera de alcance, o un defecto apuntado como límite o deuda, es `status: question`**, salvo que el plan o `settled.md` ya lo respondan. Se repite en el mensaje de arranque | proy N5 · fase5 B15 | 2 | 1 |
| 4 | **Las pausas que siguen solas:** una pausa del plan sin paso humano no pregunta «sigue»; la propuesta ofrece delegar `plan-pause`; las delegaciones permanentes van en el perfil (`standingDelegations: [{row, scope, words, at}]`) y se copian a `settled.md` | fase6 N1 · post N10 | 2 | 1 |
| 5 | **Formas de shell permitidas:** `<cmd>; echo exit=$?` (o `$LASTEXITCODE`) y un bucle de espera, cada uno en una sola llamada | proy N6 · fase6 N7 (relacionado: post-fase6 §6, una redirección `>` y lecturas encadenadas, que no son estas formas) | 2 | 1 |
| 6 | **Filas de `decisions.md` escritas por script**, con la hora del reloj y en orden. `presses` sin eventos del coordinador. `state.mjs` rechaza un evento de un turno de la persona que no lleve `person`. `startedAt` sale del evento `session` | fase5 B4, B5 · proy N1, N2 · fase6 N15 · post N9 | 4 | 2 |
| 7 | **Preguntas mixtas:** lo que el plan ya decide se contesta al momento y solo se escala lo que es de la persona | post N7 | 1 | 2 |
| 8 | **Un naranja que se repite** se pregunta una vez, como «hasta rN mientras siga» (el botón «y los siguientes» también para `spending`) | post N6 | 1 | 2 |
| 9 | **Tras una espera larga o un reinicio de la app**, revisar lo que el coordinador dejó abierto (puertos, pestañas, Playwright, logins). La propuesta da la hora estimada de cada pausa | post N2 | 1 | 2 |
| 10 | **Un agente `baton:worker`** para el trabajo delegado de una pausa, en primer plano y con modelo y esfuerzo propios. Quien abre una pestaña de terminal la cierra | proy N3, N4 · fase5 B12 | 2 | 2 |
| 11 | **Gates en serie** (nunca dos en el mismo mensaje) y una carpeta de resultados por gate en el perfil | proy N10 | 1 | 2 |
| 12 | **`needs: coordinator`:** una acción que el clasificador niega a la sesión la hace el coordinador, bajo la misma fila | fase6 N3 · post §6 (la línea de `.git/info/exclude`) | 2 | 2 |
| 13 | **Las rondas abiertas por un FAIL de la Critic no cuentan para el límite de review** | fase5 B1 | 1 | 2 |
| 14 | **Cuerpos de PR:** comprobar `baseRefName` contra la base y añadir marcadores para las PR hermanas, el orden de merge y el SHA del snapshot (MSG lo resolvió en su hoja en post-fase6 §6; baton no) | fase6 N12 | 1 | 2 |
| 15 | **`reviewRounds=` y `snapshot=<repos>` en la línea `baton:` del plan**, más `criticRounds=`, que añade baton por su cuenta a raíz de la fila 13 | proy N11 · fase6 N17 | 2 | 3 |
| 16 | **Las preguntas sin respuesta por defecto y las delegaciones, como botones antes del sí** | fase5 §5 #2 · proy §5 #2 · fase6 N11 | 3 | 2 |
| 17 | **`start_session`:** decir que `background` necesita 80 caracteres o más, y reintentar una vez con lo que pida el error | fase5 B9 | 1 | 3 |
| 18 | **`reviewer_usage`:** campos fijos y comprobados, o quitar el campo, porque el coste ya sale de `usage.mjs` | fase5 B11 | 1 | 3 |
| 19 | **La comprobación de máquina con `stack`:** los contenedores del run tienen que estar en marcha | fase6 N4 | 1 | 3 |
| 20 | **Mutar cada aserción nueva** una vez antes de la auditoría | post N6 | 1 | 3 |
| 21 | **Al cerrar, de forma opcional, listar las carpetas vacías** que dejan las raíces borradas | fase6 N13 | 1 | 3 |

### Lo que toca a MSG, no a baton

Con 0.4 instalado, varios fallos repetidos se arreglan cambiando el perfil o el plan de MSG:
- `runsDir: ".agents/runs"`;
- `untrackedPolicy: "exclude-local"`;
- `branchCreatedBy=part:first` en la línea `baton:`;
- calibrar el umbral de memoria;
- el `-AllowUntracked` de sus scripts;
- la línea «Veredicto» de `check-complete.ps1`.

## 3. Sin ver en vivo

Esto es lo que no se ha comprobado nunca:
- **El kit de sondas S1–S6** (`docs/probes/0.4-app.md`) no se ha ejecutado. De él dependen la 40 (S4), los despertares programados (S5) y el subagente en primer plano (S6).
- **Ninguna skill de 0.4 ha coordinado un run real.** El plugin instalado es 0.3.0, en `~/.claude/plugins/cache/baton/baton/0.3.0`.
