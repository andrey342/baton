# Backlog de baton 0.8

La lista de lo apuntado desde la 0.7.0, tal como estaba el 2026-12-27, cuando la persona pidió hacerla. La 0.8 (`docs/PLAN-0.8.es.md`) toma los puntos 1 a 14, 18, 19 y 22; el 15, 16, 17, 20 y 21 quedan para la 0.9. Las medidas del mismo día (el punto 6 y parte del 7) están en el plan, y mandan sobre lo que dice aquí.

## A. Que el run no se pare después del «sí» (pedido por la persona, 2026-12-25)

1. **El «sí» abre las sesiones que quepan**, no siempre todas (revisado el 2026-12-26). En ese mismo turno, una a una y midiendo la memoria, cada una con su modelo y su esfuerzo; cada parte arranca luego con un mensaje. Hoy son 3 como mucho, además de la primera, y solo por el tope de 9 mensajes (punto 3).
   - **Cuántas:** el menor de tres números: las partes que quedan, las que caben en memoria y las que caben en mensajes.
   - **Memoria:** una sesión en espera reserva unos 0,6 GB. De RAM usa unos 650 MB recién abierta y entre 50 y 140 una hora después. Ocupa hasta que se archiva: archivar cada una al verificar su parte, menos la última si aún quedan partes sin sesión.
   - **Mensajes:** una parte abierta por adelantado gasta dos, abrirla y arrancarla; la primera y la revisión final, uno. Con el tope de 9 caben 4 partes con revisión final, o 5 sin ella. En un plan más largo, abrir por adelantado hace que el run se pare antes. Si el punto 6 dice que la app ya no corta, este freno desaparece.
   - **Reponer:** abrir más cada vez que la persona escribe.
   - **Si una parte no tiene sesión abierta:** probar a abrirla desde el evento, como hoy, pero solo si el coordinador sigue al esfuerzo de esa parte o más (desde el 10 de diciembre la app aceptó 17 de 24, pero rechazó las tres últimas); si no, la sesión de la última parte terminada, si es del mismo esfuerzo; y como última reserva, el subagente del coordinador (punto 4).
   - **Falta:** cuántas aguanta de verdad (el registro de la app habla de un tope de 6 procesos vivos), y si una que la app cierre por falta de memoria vuelve con su esfuerzo.
2. **El coordinador, al modelo y al esfuerzo más altos de los implementadores, antes del «sí»** (revisado el 2026-12-26: sigue siendo la mejor opción). La app abre sesiones al esfuerzo del coordinador o menos, y pide permiso para subirlas por encima; con un modelo más caro, igual. La 0.7.0 lo recomienda en una nota y, al lanzar, pide permiso para subir hasta 3 partes: falta pedirlo antes del «sí», comprobarlo y abrir cada sesión ya con el esfuerzo de la tabla. Antes de la 0.7.0, tres de esas esperas costaron 1 h 12, 6 h 52 y 8 h 09; ahora, si no hay nadie, la parte corre con menos esfuerzo del aprobado.
   - **Cuentan solo los implementadores:** revisores y Critics son subagentes y no piden permiso.
   - **La subida puede no durar:** cuando la app cierra el coordinador por falta de memoria y lo despierta un evento, suele volver en `medium` (4 de 5 veces el 2026-12-26, en un solo chat; no se sabe por qué la quinta no). Lo que necesite más esfuerzo se abre en el turno del «sí» o cuando la persona escriba.
   - **La misma pregunta ofrece bajar las filas:** «hay filas en xhigh y este chat está en high: ponlo en xhigh y di "sí", o di "sí, bájalas a high"».
   - **Coste:** alrededor de un 1 % más por run por cada nivel que suba (estimado).
3. **No pararse a los 9 mensajes**: seguir hasta que la app rechace uno de verdad.
4. **Si la app lo rechaza, la parte sigue como subagente** del coordinador, si el «sí» lo incluía. Contra: no tiene ventana propia y se corta si se cierra la app.
5. **El «sí» incluye los permisos.** De ellos, la tabla enseña solo lo que aun así va a parar el run (una pausa de diseño, una publicación).
6. **Medir si la app sigue cortando a los 10 mensajes** (prueba H de `docs/probes/0.7-app.md`). Último rechazo visto: 2026-10-31. Si ya no corta, el punto 4 queda solo como última reserva del punto 1. Mirar también si abrir una sesión cuenta como mensaje.

**Orden:** primero el 6, luego el 2 y después el 1. El 1 y el 2 se necesitan.

## B. De la retro de `correctivo-gen`

7. **Grave: un mensaje a una parte que trabaja no se lee hasta que acaba su turno** (4 h en P10). Tratar «en cola» como no leído, y un archivo `inbox-<parte>.md` que la parte lee antes de cada commit y de cada ronda.
8. **Grave: nada limita las vueltas de la auditoría por archivo** (15, con 2 o 3 en el plan). Un tope que compruebe el script.
9. **Criterios del tipo «ningún X»**: pedir un barrido con un caso por elemento, en vez de más rondas de lectura.
10. **`AGENTS.md` y `CLAUDE.md`**: avisar en la propuesta de que el modo automático niega a las partes editarlos.
11. **`batches.mjs check`** falla con los repartos de vueltas anteriores si no lleva `--at-split`, y `done.md` no lo dice.
12. **Avisar antes de agotar la cuota** (llegó al 98 % sin aviso), y leerla también durante una parte larga.
13. **Skills de revisión**: exigir en cada ronda solo las que tocan a los archivos cambiados.
14. **El coste de la auditoría por `claude -p`** no sale en el informe (240 de 1.810 USD).
15. **Mirar las compactaciones** (39 en la sesión de P10): qué se vuelve a leer y qué cuesta.

## C. Lo que quedó de la 0.7

16. **Partir los textos demasiado largos**: `implementer.md` (no cabe en una lectura de Opus 5.6), el límite de uso fuera de `start.md`, `answer.md:50` en puntos.
17. **Seguir solo tras un límite de toda la cuenta**: hoy también corta al coordinador. Solo está la pregunta; mirar antes lo que ya hace la app.
18. **El equipo despierto durante un run.** La app tiene el ajuste, y en el de la persona ya está puesto: puede que baste con comprobarlo al lanzar.
19. **Tras actualizar baton con un run vivo**, que el script detecte la versión nueva y lo diga.
20. **Tres casos raros del límite de uso** (`limit.mjs:191-193`, `:231-233`, y los créditos agotados durante una pausa).
21. **Medir mejor los modelos**: calibrar la cuota (empezado en el punto 22; repetir después del 2027-01-03), comparar reviews de Fable y Opus (unos 220 USD de cuota) y contar los fallos que se escapan.

## D. El gasto en la tabla de modelos (idea de la persona, 2026-12-26)

22. **La tabla dice cuánto gasta el run del límite semanal**, según el plan de la cuenta (Pro, Max o Ultra), y ofrece versiones más baratas. Hoy solo enseña cómo van los contadores.
   - **La tabla sigue siendo la recomendación de verdad.** Debajo, el gasto estimado y una o dos versiones más baratas (bajar esfuerzos o cambiar modelos), con lo que ahorran y lo que pierden según los datos de la investigación de modelos.
   - **Fable aparte**, si se usa: gasta de su propio límite y también del semanal. Pro no lo incluye.
   - **Un rango, nunca una cifra:** sale de los 5 últimos runs del mismo repo. En 13 de 17 runs, el gasto real quedó entre 0,7 y 1,9 veces lo estimado; el peor, 2,9. En un repo sin runs no hay con qué estimar, y la tabla lo dice.
   - **Contar el reinicio:** el gasto se parte en dos. Lo de antes se compara con lo que queda ahora; lo de después, con la semana nueva, que empieza a cero. «Gasta un 50 % (entre 35 y 95). Antes del reinicio del lunes, un 25 % (entre 17 y 48), y te queda un 30 %: lo normal es que quepa, pero no es seguro.» Si alguna de las dos no cabe, o cabe justa, salen además las opciones de abajo.
   - **Si no cabe:** lanzar la versión barata; hacer ahora las partes que quepan y seguir tras el reinicio; esperar al reinicio para lanzar; pagar el resto con créditos, si la cuenta los tiene activados, con su coste en USD; o gastar un reinicio guardado, si lo hay (baton no puede verlo).
   - **Se corrige solo, sin volver a preguntar:** en cada cambio de parte se compara con el contador real, descontando lo que gasten otros chats. Qué hacer si a mitad del run deja de caber se elige ya con el «sí».
   - **Medido en la cuenta de la persona**, en lo que costaría por API (no es dinero que se pague) y sin la promoción: un 1 % semanal son unos 14 USD de Opus en Max y unos 29 en Ultra; de Fable, unos 12 en Ultra (y 6 en su propio límite). Por la promoción, hasta el 2027-01-03 el uso cuenta la mitad.
   - **Falta:** Pro, Sonnet y Haiku sin medir; el límite de 5 horas de Max y Pro; más datos de la velocidad (solo 5 runs, de 10 a 24 USD por hora), que decide cuánto se gasta antes del reinicio; contar las auditorías por `claude -p` (punto 14); y repetir la medida tras el 3 de enero.
   - Toca los puntos 2, 12, 14, 17 y 21.

## Choques por resolver al planificar

- El Critic final de la 0.7 pedía no abrir ninguna sesión por adelantado (`openAhead` a 0). El punto 1 pide lo contrario. Lo que le preocupaba eran las subidas de esfuerzo al lanzar: con el punto 2 hecho antes, no hay ninguna.
- El punto 2 ofrece bajar esfuerzos y el 22, versiones más baratas: tiene que ser una sola pregunta, antes del «sí».
