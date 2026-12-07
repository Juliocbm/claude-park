<p align="center">
  <img src="assets/logo.svg" width="112" height="112" alt="Logo de Park: un globo de chat con la P de una señal de estacionamiento">
</p>

<h1 align="center">Park</h1>

<p align="center">
  <strong>Aparca tus ideas. Claude sigue trabajando.</strong><br>
  Un estacionamiento para los prompts que se te ocurren mientras Claude Code trabaja:<br>
  sin interrupciones, sin gastar cuota y sin que se te olvide nada.
</p>

<p align="center">
  <a href="https://github.com/Juliocbm/claude-park/actions/workflows/ci.yml"><img src="https://github.com/Juliocbm/claude-park/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Juliocbm/claude-park/releases/latest"><img src="https://img.shields.io/github/v/release/Juliocbm/claude-park?color=C2410C" alt="Última versión"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=juliocbm.park"><img src="https://vsmarketplacebadges.dev/version-short/juliocbm.park.svg" alt="Versión en el VS Code Marketplace"></a>
  <a href="https://open-vsx.org/extension/juliocbm/park"><img src="https://img.shields.io/open-vsx/v/juliocbm/park?label=Open%20VSX&color=A60EE5" alt="Versión en Open VSX"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Juliocbm/claude-park?color=blue" alt="Licencia: MIT"></a>
  <a href="#instalación"><img src="https://img.shields.io/badge/Claude%20Code-%E2%89%A5%202.1.332-D97757" alt="Claude Code 2.1.332 o posterior"></a>
  <a href="#instalación"><img src="https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.74-007ACC" alt="VS Code 1.74 o posterior"></a>
</p>

<p align="center">
  <a href="https://juliocbm.github.io/claude-park/es/">Sitio web</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#cómo-funciona">Cómo funciona</a> ·
  <a href="#comandos">Comandos</a> ·
  <a href="https://github.com/sponsors/Juliocbm">Patrocinar</a> ·
  <a href="https://ko-fi.com/juliocbm">Ko-fi</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <img src="assets/demo-es.png" width="452" alt="La ventanita de Park en VS Code: cuatro ideas aparcadas, la primera en espera de que Claude termine">
</p>

## El problema

Le pediste a Claude una tarea larga. Mientras trabaja, se te ocurren cosas: *«luego pregúntale por qué falla el
login»*, *«después hay que revisar los logs»*, *«ah, y que actualice el README»*. Y todas las salidas son malas:

- **Si lo escribes en el chat,** Claude lo lee a media tarea y se desvía de lo que estaba haciendo.
- **Si abres otra conversación,** tienes dos Claudes gastando tu cuota al mismo tiempo.
- **Si lo dejas en la cabeza,** media hora después ya no te acuerdas.

**Park es la cuarta salida.** Apartas la idea en un segundo, Claude ni se entera, y cuando tú decidas la mandas a la
conversación que quieras.

## Por qué Park

- 🎯 **Nunca desvía a Claude.** Lo que aparcas no le llega hasta que termina lo que está haciendo.
- 🪙 **No gasta cuota.** Aparcar, ver, ordenar y borrar no usa la IA. Solo cuenta cuando mandas algo al chat, como
  cualquier mensaje.
- 💾 **No se te olvida nada.** La pila sigue ahí aunque cierres VS Code o reinicies la computadora, y sirve para todas
  tus cuentas de Claude.
- 🧹 **Ordenas tu cabeza.** En vez de veinte ideas sueltas tienes una lista. Decides qué va primero y qué se descarta.
- ⏳ **Espera su turno.** Si la conversación está ocupada, Park espera a que Claude termine y luego escribe tu idea en
  la caja del chat.
- 🧭 **Va a donde tú quieras.** A la conversación donde se te ocurrió, a otra que tengas abierta, a una nueva o a una
  cerrada que Park reabre.
- ✋ **Tú mandas.** Nada se ejecuta solo: tú eliges qué, cuándo y dónde.

## Cómo funciona

**1. Aparcas.** Mientras Claude trabaja, escribes:

```
/park pregúntale por qué falla el login
```

Se guarda al instante. Claude no lo ve, no se interrumpe y no gasta nada de tu cuota. En VS Code también puedes
aparcar desde casi cualquier parte con **Ctrl+Alt+P** (Cmd+Alt+P en Mac), sin ir al chat.

**2. Ordenas tu pila.** El icono de Park en la barra lateral de VS Code abre una ventanita con todo lo que aparcaste en
ese proyecto. Las reordenas arrastrando y las corriges o borras. Son borradores: no tienen que estar perfectas.

**3. Las ejecutas cuando quieras.** Le das ▶ y eliges a dónde va:

- **a la conversación donde se te ocurrió;**
- **a otra que tengas abierta;**
- **a una conversación nueva** (en VS Code o en una terminal);
- **a una cerrada**, que Park reanuda.

Si esa conversación está ocupada, Park **espera a que Claude termine**. Cuando termina, el texto aparece escrito en
la caja del chat y tú solo das Enter. La ventanita muestra el estado de la entrega abajo, y **Enviados** guarda lo que
ya entregaste. Si no quieres esperar el trabajo que Claude dejó en segundo plano, **Lanzar ya** deja de esperarlo.

## Instalación

### 1. El plugin

El plugin te da los comandos `/park` y entrega tus ideas a una conversación. En Claude Code, en una terminal:

```
/plugin marketplace add Juliocbm/claude-park
/plugin install park@claude-park
```

En VS Code el chat de Claude no tiene `/plugin`, así que ejecuta esto en una terminal:

```
claude plugin marketplace add Juliocbm/claude-park
claude plugin install park@claude-park
```

### 2. La ventanita de VS Code (opcional)

Busca **Park** en la vista de Extensiones de VS Code o instálala desde el
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=juliocbm.park). Los editores que usan Open
VSX la tienen en [Open VSX](https://open-vsx.org/extension/juliocbm/park). Cada
[versión](https://github.com/Juliocbm/claude-park/releases/latest) trae también su `.vsix`. Sin la ventanita, Park
funciona con los comandos.

La ventanita y el plugin comparten la misma pila (`~/.park`): lo que aparcas con `/park` aparece en la ventanita y al
revés. Entregar a una conversación que ya está abierta necesita el plugin (esa sesión entrega el texto cuando Claude
queda libre), y también una conversación que la ventanita abre en una terminal, nueva o reabierta: la terminal
arranca sin el texto y el plugin de esa sesión lo pone en la caja, o lo envía si tu opción de entrega es `send`. Sin
el plugin ahí, la idea se queda en la pila. Una conversación nueva en VS Code funciona sin el plugin y deja el texto
en la caja para que des Enter.

**Requisitos:** Claude Code 2.1.332 o posterior, en VS Code o en la terminal; VS Code 1.74 o posterior para la
ventanita.

## Tus opciones

| Opción | Qué decides |
| --- | --- |
| **Entrega** | **Dejar en la caja** (así viene): el texto aparece en el chat y tú das Enter. **Enviar solo**: sale en cuanto Claude queda libre, sin que estés mirando. |
| **Idioma** | Inglés, español o automático, que sigue el ajuste `language` de Claude Code o, si no está puesto, el idioma de tu sistema. Los comandos siempre están en inglés. |
| **Lanzar ya** | Normalmente Park también espera el trabajo que Claude dejó corriendo en segundo plano. Con «Lanzar ya» deja de esperar eso, pero nunca corta a Claude a media respuesta. |

Entrega e Idioma se eligen en el `/config` de Claude Code (plugin «park»). «Lanzar ya» es un comando: `/park now N`.

## Comandos

Park también funciona sin VS Code. Estos comandos sirven en la terminal y en el chat de Claude de VS Code:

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

## Lo que debes saber

<details>
<summary><strong>Límites y requisitos</strong></summary>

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
- **La ventanita necesita una carpeta de confianza.** En modo restringido VS Code apaga la ventanita de Park
  (y también Claude Code). Haz clic en *Restricted Mode* en la barra de estado y elige *Trust* (Confiar).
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

</details>

## Desarrollo

```
git clone https://github.com/Juliocbm/claude-park
cd claude-park
npm run test:node        # pruebas del núcleo
npm run test:mod         # pruebas del plugin (necesita Claude Code)
npm run validate         # manifiestos del marketplace y del plugin
cd extension && npm ci && npm test && npm run package
```

Para probar el plugin desde tu clon, abre Claude Code con `claude --plugin-dir ./plugins/park`.

## Apoya a Park

Park es gratis. Si te ahorra tiempo, puedes apoyarlo en [GitHub Sponsors](https://github.com/sponsors/Juliocbm) o [Ko-fi](https://ko-fi.com/juliocbm).

## Licencia

[MIT](LICENSE). Park es un proyecto independiente, sin relación con Anthropic ni respaldado por ella. Claude y Claude
Code son marcas de Anthropic.
