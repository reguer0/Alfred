from pathlib import Path
import pypandoc

md = r"""# Especificación funcional — Bot de planificación por Telegram

## 1. Tareas y solapamientos

1. **¿Puede existir más de una tarea a la misma hora si una está pendiente y otra en progreso?**  
   No. La tarea pendiente debe moverse a una hora libre.

2. **¿Está prohibido cualquier solapamiento de horarios o solo puede haber una tarea en progreso?**  
   No puede existir ningún solapamiento. Solo se puede estar con una cosa a la vez.

3. **¿Qué ocurre si se intenta crear una tarea que solapa otra?**  
   El bot debe avisar del conflicto y ofrecer flexibilidad para resolverlo. El usuario puede:
   - Mover la nueva tarea.
   - Mover la tarea existente.
   - Retrasar la otra tarea.
   - Reducir la duración de una tarea.
   - Gestionar el conflicto de cualquier otra forma que mantenga la regla de no solapamiento.

4. **¿Las rutinas bloquean el horario como una tarea normal?**  
   Sí. Una rutina es una tarea que se programa automáticamente determinados días de la semana.  
   Ejemplo: todos los lunes, revisión con el entrenador.  
   La posibilidad de crear subtareas dentro de una rutina como "Trabajo 08:00–17:00" queda para futuras versiones.

5. **¿Puede un descanso solaparse con una tarea?**  
   No.

6. **¿Las tareas tienen duración mínima/máxima?**  
   La duración es obligatoria. Si se quiere ampliar un descanso, hay que retrasar tareas, quitar tiempo de tareas o reorganizar el calendario.

7. **¿Se puede crear una tarea sin duración?**  
   No. La duración es obligatoria. Posteriormente puede acortarse si se termina antes o ampliarse, ya sea inmediatamente o trasladando el tiempo adicional a otro momento.

8. **¿Se puede modificar solo la duración, solo la hora, etc., sin recrearla?**  
   Debe existir libertad para modificar cualquier aspecto de una tarea.

---

## 2. Estados

9. **¿La transición principal es `pendiente → en progreso → pendiente de verificar → completado`?**  
   Sí, ese es el flujo principal, pero no es el único. Una tarea puede volver a `pendiente`, por ejemplo, si se establece un descanso, se cambia a otra tarea o se reorganiza el calendario. Una tarea en `pendiente de verificar` también puede volver a `pendiente` si no se valida como completada.

10. **¿Puede una tarea pasar de `en progreso` directamente a `completado`?**  
    Sí, si el usuario indica que la ha terminado antes de que finalice su duración prevista.

11. **¿Quién inicia una tarea?**  
    Exclusivamente el usuario. Cinco minutos antes de comenzar, el bot pregunta si va a realizarla. Si el usuario confirma, pasa a `en progreso`.

12. **¿Qué ocurre si llega la hora de inicio y el usuario no responde?**  
    La tarea permanece en `pendiente`. El bot debe seguir avisando cada 5 minutos de que la tarea no ha sido confirmada.

13. **¿La tarea puede iniciarse después de su hora original?**  
    Sí. El usuario habrá perdido parte del tiempo inicialmente asignado.

14. **¿Se desplaza automáticamente la hora de finalización si se inicia tarde?**  
    No. La hora de finalización permanece igual salvo que el usuario indique que quiere modificarla. Si se amplía, puede ser necesario reorganizar tareas posteriores para evitar solapamientos.

15. **¿Una tarea en `pendiente de verificar` sigue bloqueando el horario?**  
    No. El calendario continúa con normalidad. Si inmediatamente después comienza otra tarea, el bot avisa 5 minutos antes y solicita confirmación para iniciar la siguiente. La verificación sirve para confirmar si la tarea anterior se completó o si necesita más tiempo.

16. **¿Puede haber varias tareas simultáneamente en `pendiente de verificar`?**  
    Sí.

17. **¿Se puede marcar una tarea como completada sin haberla iniciado?**  
    No.

18. **¿Se puede reabrir una tarea completada?**  
    No. Se debe crear una nueva tarea.

---

## 3. Finalización y necesidad de más tiempo

19. **¿Qué ocurre cuando termina el plazo?**  
    La tarea pasa a `pendiente de verificar`. El bot debe preguntar si está completada:
    - Sí → `completado`.
    - No → el usuario indica cuánto tiempo adicional necesita y dónde se puede colocar.

20. **¿Cómo se especifica el tiempo adicional?**  
    El usuario puede indicar una nueva duración o una nueva hora de finalización.

21. **¿La ampliación mantiene la tarea en progreso?**  
    No. Cuando termina el tiempo inicialmente asignado, pasa primero a `pendiente de verificar`.

22. **¿Si se mueve a otro día/hora mantiene el mismo ID?**  
    Sí. Debe conservarse el mismo ID e historial.

23. **¿Se registra el tiempo real en progreso?**  
    Sí.

---

## 4. Rutinas

24. **¿Las rutinas se repiten semanalmente?**  
    Sí.

25. **Ejemplo:**  
    `Trabajo 08:30–17:30 lunes-viernes`.

26. **¿Pueden tener excepciones para fechas concretas?**  
    Sí.

27. **¿Se pueden saltar/eliminar solo para un día sin borrar la rutina?**  
    Sí.

28. **¿Se pueden modificar temporalmente?**  
    Sí. Por ejemplo, modificar el horario de una rutina únicamente para un día concreto.

29. **¿Las rutinas requieren confirmación para comenzar?**  
    Debe plantearse como una opción configurable. Una rutina puede estar:
    - **Auditada:** el bot pregunta si se inicia y si se ha completado.
    - **No auditada:** se da por completada automáticamente al pasar su horario.

30. **¿Dormir funciona igual que Trabajo?**  
    Sí.

31. **¿Una rutina puede ser indefinida?**  
    Sí. Puede repetirse semanalmente hasta que se elimine.

32. **¿Puede haber dos rutinas solapadas?**  
    No.

---

## 5. Descansos

33. **¿Un descanso es un intervalo sin tareas o una entidad explícita?**  
    Existen dos tipos:

    - **Descanso voluntario:** establecido explícitamente por el usuario.
    - **Descanso indefinido:** periodo en el que no hay ninguna tarea activa y el usuario no ha indicado que esté trabajando en una tarea o rutina.

34. **¿El bot debe preguntar si se quiere declarar el hueco como descanso?**  
    No necesariamente. Puede sugerir distintas opciones cuando no haya una tarea asignada:
    - Crear una tarea nueva.
    - Continuar con la siguiente tarea aunque todavía no haya llegado su hora.
    - Descansar hasta la siguiente tarea.

35. **¿Cuando el usuario indica que está descansando queda registrado?**  
    Sí.

36. **¿Los descansos pueden ser recurrentes?**  
    Pendiente de definir.

37. **¿Un descanso bloquea la posibilidad de crear tareas?**  
    No. El usuario es libre de crear o iniciar una tarea durante un descanso.

38. **¿Qué ocurre con un hueco sin tarea ni descanso declarado?**  
    El bot debe insistir cada 5 minutos para que quede claro si el usuario está descansando o si está perdiendo tiempo sin una actividad asignada.

---

## 6. Avisos

39. **¿Se envían avisos 5 minutos antes aunque haya otra tarea en curso?**  
    Sí. Cuando hay dos tareas consecutivas, el aviso debe indicar que quedan 5 minutos para terminar la actual y comenzar la siguiente.

40. **¿Qué ocurre si una tarea empieza en 5 minutos mientras otra está en curso?**  
    No debería existir conflicto porque el sistema no permite solapamientos. La tarea actual debe terminar cuando comienza la siguiente.

41. **¿El bot debe avisar de conflictos?**  
    Sí, al crear o modificar tareas.

42. **¿Debe haber avisos a 10, 15 o 30 minutos?**  
    No por defecto. Sin embargo, el sistema debería permitir configurar los avisos a nivel de usuario, incluyendo avisos antes de iniciar o terminar tareas.

43. **¿Cuándo se avisa de la siguiente tarea?**  
    El comportamiento ya queda definido por los avisos previos y consecutivos establecidos.

44. **¿Qué ocurre si no se confirma el inicio?**  
    El bot sigue avisando cada 5 minutos hasta que el usuario confirme o reorganice la tarea.

45. **¿Los avisos de descanso tienen límite?**  
    Pendiente de definir.

46. **¿Se pueden silenciar temporalmente los avisos?**  
    No.

47. **¿Debe existir modo "No molestar"?**  
    No como funcionalidad específica del bot. El usuario puede gestionar ese comportamiento mediante Telegram.

---

## 7. IA / Grok

Pendiente de responder:

48. ¿Grok puede modificar directamente el calendario/tareas o solo interpretar órdenes y llamar a funciones de la aplicación?

49. ¿Grok puede tomar decisiones automáticamente, por ejemplo: "organízame mañana"?

50. Si se dice "ponme gimnasio mañana", ¿debe conocer automáticamente la duración habitual del gimnasio?

51. ¿Puede preguntar cuando falte información?

52. ¿Debe recordar preferencias como horarios habituales?

53. ¿Puede modificar/eliminar tareas mediante lenguaje natural?

54. ¿Puede consultar el calendario antes de responder?

55. ¿Debe responder con la hora exacta disponible cuando se pregunta "¿cuándo puedo hacer X?"?

56. ¿Puede reorganizar varias tareas automáticamente para encontrar hueco?

57. ¿Puede mover rutinas o solo tareas normales?

---

## 8. Tiempo y fechas

Pendiente de responder:

58. ¿Qué zona horaria utiliza la aplicación?

59. ¿Qué ocurre con el cambio de horario verano/invierno?

60. ¿"Mañana", "esta noche", "el lunes", etc. se interpretan según la zona horaria del usuario?

61. ¿Qué ocurre si el usuario crea una tarea en el pasado?

62. ¿Se permiten tareas que atraviesen medianoche?

63. ¿Cómo se comporta con fechas ambiguas como "el próximo lunes"?

---

## 9. Prioridades y decisiones

Pendiente de responder:

64. ¿Las tareas tienen prioridad?

65. Si hay conflicto, ¿qué tiene prioridad: rutina, tarea manual o descanso?

66. ¿Grok puede decidir mover una tarea automáticamente o siempre debe pedir permiso?

67. ¿Puede cancelar una tarea automáticamente si ya es imposible realizarla?

---

## 10. Histórico

Pendiente de responder:

68. ¿Se conservan todas las tareas completadas?

69. ¿Se registra hora prevista frente a hora real?

70. ¿Se quieren estadísticas de tiempo trabajado, tareas completadas, retrasos, etc.?

71. ¿Las rutinas completadas aparecen en el histórico?

---

## 11. Caso crítico de transición entre tareas

72. **¿Qué ocurre si el usuario está haciendo `Trabajo`, llega la hora de `Gimnasio` y además no ha confirmado que haya terminado `Trabajo`?**

Pendiente de definir.

---

# Reglas confirmadas hasta ahora

- No puede existir ningún solapamiento.
- Solo puede existir una tarea `en progreso`.
- Una tarea no comienza automáticamente: necesita confirmación del usuario.
- Una tarea sin confirmar permanece `pendiente`.
- Si una tarea empieza tarde, no se desplaza automáticamente su hora de finalización.
- Las tareas pueden modificarse con libertad.
- Una tarea completada no puede reabrirse; hay que crear otra.
- Al terminar el tiempo previsto, la tarea pasa a `pendiente de verificar`.
- `pendiente de verificar` no bloquea el calendario.
- Puede haber múltiples tareas en `pendiente de verificar`.
- Las rutinas bloquean el horario como cualquier otra tarea.
- Las rutinas pueden repetirse indefinidamente.
- Las rutinas pueden tener excepciones y modificaciones temporales.
- Los descansos voluntarios quedan registrados.
- Los huecos no declarados como descanso generan avisos periódicos cada 5 minutos.
- Los avisos y su frecuencia deberían ser configurables por usuario, salvo que se determine lo contrario.
"""
out = "/mnt/data/especificacion_bot_telegram_grok.md"
pypandoc.convert_text(md, "md", format="md", outputfile=out, extra_args=["--standalone"])
print(out)
