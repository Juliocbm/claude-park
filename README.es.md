[English](README.md) · **Español**

# Park: aparca tus ideas, Claude sigue trabajando

## ¿Te ha pasado esto?

Le pediste a Claude una tarea larga. Mientras trabaja, se te ocurre algo: *«luego pregúntale por qué falla el
login»*, *«después hay que revisar los logs»*, *«ah, y que actualice el README»*.

Y no sabes qué hacer con eso:

- **Si lo escribes en el chat,** Claude lo lee a media tarea y se desvía de lo que estaba haciendo.
- **Si abres otra conversación,** tienes dos Claudes gastando tu cuota al mismo tiempo.
- **Si lo dejas en la cabeza,** media hora después ya no te acuerdas.

**Park resuelve justo eso.**

## Qué es

Park es un estacionamiento para tus ideas. Lo apartas en un segundo, Claude ni se entera, y cuando tú decidas lo
mandas a la conversación que quieras.

## Cómo se usa: tres pasos

**1. Aparcas.** Mientras Claude trabaja, escribes:

```
/park pregúntale por qué falla el login
```

Se guarda al instante. Claude no lo ve, no se interrumpe y no gasta nada de tu cuota. Si usas VS Code, también
puedes aparcar con un atajo de teclado, sin ir al chat.

**2. Se acumulan en tu pila.** En VS Code tienes una ventanita con todo lo que aparcaste en ese proyecto:

```
PARK · mi-proyecto                          [+]
 1  pregúntale por qué falla el login     ▶ ✎ ✕
 2  revisar los logs del servidor         ▶ ✎ ✕
 3  actualizar el README                  ▶ ✎ ✕
```

La abres desde el icono de Park en la barra lateral. Aparcas desde casi cualquier parte con **Ctrl+Alt+P** (Cmd+Alt+P
en Mac; en una terminal, mira los límites), las reordenas arrastrando y las corriges o borras. Son borradores: no tienen que estar perfectas.

**3. Las ejecutas cuando quieras.** Le das ▶ y Park te pregunta a qué conversación lo mandas:

- **a la conversación donde se te ocurrió;**
- **a otra que tengas abierta;**
- **a una conversación nueva** (en VS Code o en una terminal);
- **a una cerrada**, que Park reanuda.

Si esa conversación está ocupada, Park **espera a que Claude termine**. Cuando termina, el texto aparece escrito en
la caja del chat y tú solo das Enter. La ventanita muestra el estado de la entrega abajo, y **Enviados** guarda lo que
ya entregaste. Si no quieres esperar el trabajo que Claude dejó en segundo plano, **Lanzar ya** deja de esperarlo.

## Por qué te va a servir

- **Nunca desvías a Claude.** Lo que aparcas no le llega hasta que termina lo que está haciendo.
- **No gastas cuota.** Aparcar, ver, ordenar y borrar no usa la IA. Solo cuenta cuando mandas algo al chat, como
  cualquier mensaje.
- **No se te olvida nada.** La pila sigue ahí aunque cierres VS Code o reinicies la computadora, y sirve para todas
  tus cuentas de Claude.
- **Ordenas tu cabeza.** En vez de veinte ideas sueltas tienes una lista. Decides qué va primero y qué se descarta.
- **Tú mandas.** Nada se ejecuta solo: tú eliges qué, cuándo y dónde.

## Tus opciones

| Opción | Qué decides |
| --- | --- |
| **Entrega** | **Dejar en la caja** (así viene): el texto aparece en el chat y tú das Enter. **Enviar solo**: sale en cuanto Claude queda libre, sin que estés mirando. |
| **Idioma** | Inglés, español o automático, que sigue el ajuste `language` de Claude Code o, si no está puesto, el idioma de tu sistema. Los comandos siempre están en inglés. |
| **Lanzar ya** | Normalmente Park también espera el trabajo que Claude dejó corriendo en segundo plano. Con «Lanzar ya» deja de esperar eso, pero nunca corta a Claude a media respuesta. |

Entrega e Idioma se eligen en el `/config` de Claude Code (plugin «park»). «Lanzar ya» es un comando: `/park now N`.

## Si no usas VS Code

Park también funciona en la terminal, con comandos (en el chat de Claude de VS Code funcionan igual):

```
/park <texto>       aparcar una idea
/park -- <texto>    aparcarla tal cual (aunque empiece con una palabra de comando)
/park list          ver tu pila
/park run [2]       ejecutar el 2 (te pregunta a dónde)
/park now 2         dejar de esperar el trabajo en segundo plano del 2
/park cancel 2      cancelar una entrega que está en espera
/park edit 2 ...    corregirlo
/park rm 2          borrarlo
/park up 3          subirlo en la lista
/park mv 3 1        mover el 3 a la posición 1
```

Al ejecutar un elemento eliges a dónde va: esta conversación, la relacionada, otra que tengas abierta o una nueva.
Desde la terminal, una conversación nueva recibe el texto copiado a tu portapapeles para que lo pegues ahí (la
ventanita de VS Code abre las conversaciones directamente).

## Lo que debes saber (sus límites)

- **«Dejar en la caja» exige que des Enter.** Lo pensamos así a propósito. Si Claude terminó preguntándote algo, no
  quieres que tu idea aparcada le gane a tu respuesta. Si prefieres que salga solo, cámbialo en **Entrega**,
  sabiendo ese riesgo.
- **Si estás escribiendo en la caja, Park no la toca.** Espera a que esté vacía y te avisa.
- **Va de uno en uno.** Si mandas tres ideas a la misma conversación, salen una tras otra, cada vez que Claude
  termina.
- **Una conversación nueva abierta desde VS Code siempre deja el texto en la caja,** aunque hayas elegido «Enviar
  solo».
- **Cada proyecto tiene su propia pila.** Lo que aparcas en un proyecto no aparece en otro.
- **En una terminal de VS Code, el atajo se lo queda la terminal.** Mientras una terminal tiene el foco, Ctrl+Alt+P no
  llega a Park. Para que funcione ahí también, agrega `park.add` al ajuste `terminal.integrated.commandsToSkipShell`.
- **La ventanita necesita una carpeta de confianza.** En modo restringido VS Code apaga la ventanita de Park (y también
  Claude Code). Haz clic en *Restricted Mode* en la barra de estado y elige *Trust* (Confiar).
- **Abrir una conversación desde la ventanita tiene requisitos.** Una conversación nueva en VS Code necesita la
  extensión de Claude Code. Una nueva o reabierta en una terminal necesita el instalador nativo de Claude Code (en
  Windows, `claude.exe`; el `claude.cmd` de npm solo no basta) y el plugin park 0.1.1 o posterior en la cuenta de
  Claude con la que corre. Para reabrir conversaciones de varias cuentas, instala el plugin en cada una.
- **En macOS y Linux, abre el proyecto por su ruta real.** Si lo abres por un enlace simbólico, la ventanita y tus
  conversaciones pueden terminar con pilas distintas.
- **No piensa por ti.** Park no resume, no prioriza ni interpreta tus notas. Es un estacionamiento, no un asistente.
- **Vive en tu computadora.** No se sincroniza con otras máquinas ni se comparte con otras personas.
- **En la terminal, por ahora, solo hay comandos.** Una ventanita para la terminal puede llegar después.
- **Solo funciona con Claude Code.** Esperar a que Claude termine y escribir en su caja del chat usa funciones que
  solo tiene Claude Code, así que Park no sirve con otros asistentes de IA.

## En una frase

**Park te deja pensar en voz alta sin interrumpir a Claude ni gastar cuota, y convierte esas ideas sueltas en una
lista que tú decides cuándo y dónde ejecutar.**

## Instalación

**El plugin** (los comandos `/park`). Estos comandos funcionan cuando se publique la primera versión:

```
/plugin marketplace add Juliocbm/claude-park
/plugin install park@claude-park
```

Para probarlo ya, desde un clon local:

```
claude --plugin-dir <clon>/plugins/park
```

**La ventanita de VS Code** es una extensión aparte (`.vsix`). Descarga `park-<versión>.vsix` de la página de
[Releases](https://github.com/Juliocbm/claude-park/releases) de este repositorio (los releases aparecen cuando se
publican; el primero llega después de la prueba en vivo) y ejecuta **Extensions: Install from VSIX…** en la paleta de
comandos de VS Code. Es opcional: sin ella, Park funciona con los comandos de la terminal. La ventanita y el plugin
comparten la misma pila (`~/.park`): lo que aparcas con `/park` aparece en la ventanita y al revés. Entregar a una
conversación que ya está abierta necesita el plugin (esa sesión entrega el texto cuando Claude queda libre), y también
una conversación que la ventanita abre en una terminal, nueva o reabierta: la terminal arranca sin el texto y el plugin
de esa sesión lo pone en la caja, o lo envía si tu opción de entrega es `send`. Sin el plugin ahí, la idea se queda en
la pila. Una conversación nueva en VS Code funciona sin el plugin y deja el texto en la caja para que des Enter.

**Requisitos:** Claude Code 2.1.332 o posterior para el plugin (la versión con la que se probó Park), en VS Code o en
la terminal; VS Code 1.74 o posterior para la ventanita.

## Licencia

[MIT](LICENSE)
