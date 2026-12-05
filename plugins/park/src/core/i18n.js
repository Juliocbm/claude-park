/**
 * Textos de Park en inglés y español. Todo texto visible sale de `t`.
 * Las claves marcadas † llegan al modelo: nunca llevan el texto de un elemento.
 */

/** @typedef {'en'|'es'} Lang */

export const MESSAGES = {
  en: {
    'cmd.description': 'Park an idea for later, without interrupting the session',
    'cmd.help':
      'Usage:\n' +
      '/park <text>  park an idea\n' +
      '/park list  show the pile\n' +
      '/park run [N]  run item N (asks which one if omitted)\n' +
      '/park now N  stop waiting for background work\n' +
      '/park cancel N  put N back in the pile\n' +
      '/park edit N <text>  replace the text of N\n' +
      '/park rm N  remove N\n' +
      '/park up N  move item N up one place\n' +
      '/park mv N M  move N to position M\n' +
      '/park -- <text>  park text that starts with a command word',
    added: 'Parked as #{n}.',
    addedAmbiguous: 'Parked #{n} as text. If you meant a subcommand, use /park -- <text>.',
    edited: 'Updated #{n}.',
    removed: 'Removed #{n}.',
    moved: 'Moved #{n}.',
    notFound: 'There is no item #{n}.',
    badUsage: 'Usage: {usage}',
    listEmpty: 'Nothing parked.',
    listHeader: 'Parked ({count})',
    listRow: '#{n} {text} {status}',
    'listShown.one': '{count} parked item shown.',
    'listShown.other': '{count} parked items shown.',
    'status.pending': '',
    'status.waiting': 'waiting → {session} ({reason})',
    'status.inBox': 'in the chat box of {session}',
    'reason.turn': 'Claude is answering',
    'reason.background': 'background work is running',
    'ask.whichItem': 'Which item?',
    'ask.where': 'Where should #{n} go?',
    'ask.related': 'Related session: {session}',
    'ask.thisSession': 'This session',
    'ask.otherOpen': 'Another open session',
    'ask.newSession': 'A new session (copy to clipboard)',
    'ask.whichSession': 'Which session?',
    'ask.confirmSession': 'Send #{n} to {session}?',
    'ask.yes': 'Yes',
    'ask.cancel': 'Cancel',
    queued: '#{n} will go to its session when it is free.',
    copiedForNew: 'Copied #{n} to the clipboard. Paste it into a new session.',
    copyFailed: "Couldn't copy #{n} to the clipboard: {reason}",
    nothingToRun: 'None of the parked items can run now.',
    sessionNotFound: 'No open session matches that. #{n} stays where it was.',
    nowSet: '#{n} no longer waits for background work.',
    cancelled: '#{n} is back in the pile.',
    'toast.inBox': '#{n} is in your chat box. Press Enter.',
    'toast.sent': '#{n} was sent.',
    'toast.boxBusy': '#{n} is ready, but your chat box has text. Clear it.',
    'toast.notDelivered': '#{n} was not delivered: {reason}',
    'toast.notSaved': 'Park could not save the change to #{n} ({reason}). It will keep trying.',
    statusLine: '{count} · {waiting} waiting',
    'ext.title': 'Park',
    'ext.placeholder': 'Park an idea for later…',
    'ext.add': 'Park',
    'ext.empty': 'Nothing parked. Type an idea above.',
    'ext.noFolder': 'Open a folder to use Park.',
    'ext.run': 'Run',
    'ext.edit': 'Edit',
    'ext.remove': 'Remove',
    'ext.now': 'Run now',
    'ext.nowHint': 'Stop waiting for the background work Claude left running. It never interrupts a turn.',
    'ext.cancel': 'Cancel',
    'ext.repark': 'Park again',
    'ext.save': 'Save',
    'ext.discard': 'Discard',
    'ext.sent': 'Sent ({count})',
    'ext.delivery.box': 'Items go to the chat box of the session, and you press Enter.',
    'ext.delivery.send': 'Items are sent to the session automatically.',
    'ext.state.busy': 'working',
    'ext.state.background': 'background work',
    'ext.state.idle': 'free',
    'ext.state.closed': 'closed',
    'ext.waiting': 'waiting → {session}',
    'ext.inBox': 'in the chat box of {session}',
    'ext.dest.related': 'Related session: {session}',
    'ext.dest.open': 'Open session: {session}',
    'ext.dest.closed': 'Reopen {session} and continue it',
    'ext.dest.newVscode': 'New Claude Code session in VS Code',
    'ext.dest.newTerminal': 'New Claude Code session in a terminal',
    'ext.confirmRemove': 'Remove item #{n}?',
    'ext.copyNotSent': 'Copied to the clipboard. It was not sent.',
    'ext.noNativeClaude': 'No native Claude Code executable was found, so the terminal option is unavailable.',
    'ext.badge': '{count} parked',
    'ext.readError': 'Park could not read the pile. Showing the last data.',
    'ext.writeError': 'Park could not save the change.',
    'ext.openError': 'Park could not open the session. The item stays in the pile.',
    'ext.handoffPending': 'opening session…',
    'ext.handoffStarted': 'Opening Claude Code in a terminal. The item goes to that session when it starts (it needs the park plugin there).',
  },
  es: {
    'cmd.description': 'Aparta una idea para después, sin interrumpir la sesión',
    'cmd.help':
      'Uso:\n' +
      '/park <texto>  aparta una idea\n' +
      '/park list  muestra la pila\n' +
      '/park run [N]  ejecuta el elemento N (si no das N, te pregunta cuál)\n' +
      '/park now N  deja de esperar el trabajo en segundo plano\n' +
      '/park cancel N  devuelve N a la pila\n' +
      '/park edit N <texto>  cambia el texto de N\n' +
      '/park rm N  elimina N\n' +
      '/park up N  sube el elemento N un lugar\n' +
      '/park mv N M  mueve N a la posición M\n' +
      '/park -- <texto>  aparta un texto que empieza con una palabra de comando',
    added: 'Apartado como #{n}.',
    addedAmbiguous: 'Se apartó #{n} como texto. Si querías un subcomando, usa /park -- <texto>.',
    edited: 'Se actualizó #{n}.',
    removed: 'Se eliminó #{n}.',
    moved: 'Se movió #{n}.',
    notFound: 'No existe el elemento #{n}.',
    badUsage: 'Uso: {usage}',
    listEmpty: 'No hay nada apartado.',
    listHeader: 'Apartados ({count})',
    listRow: '#{n} {text} {status}',
    'listShown.one': 'Se muestra {count} elemento apartado.',
    'listShown.other': 'Se muestran {count} elementos apartados.',
    'status.pending': '',
    'status.waiting': 'en espera → {session} ({reason})',
    'status.inBox': 'en el cuadro de chat de {session}',
    'reason.turn': 'Claude está respondiendo',
    'reason.background': 'hay trabajo en segundo plano',
    'ask.whichItem': '¿Cuál elemento?',
    'ask.where': '¿A dónde va #{n}?',
    'ask.related': 'Sesión relacionada: {session}',
    'ask.thisSession': 'Esta sesión',
    'ask.otherOpen': 'Otra sesión abierta',
    'ask.newSession': 'Una sesión nueva (copiar al portapapeles)',
    'ask.whichSession': '¿Cuál sesión?',
    'ask.confirmSession': '¿Mandar el #{n} a {session}?',
    'ask.yes': 'Sí',
    'ask.cancel': 'Cancelar',
    queued: '#{n} irá a su sesión cuando esté libre.',
    copiedForNew: 'Se copió #{n} al portapapeles. Pégalo en una sesión nueva.',
    copyFailed: 'No pude copiar el #{n} al portapapeles: {reason}',
    nothingToRun: 'Ningún elemento apartado se puede ejecutar ahora.',
    sessionNotFound: 'Ninguna sesión abierta coincide con eso. #{n} se queda donde estaba.',
    nowSet: '#{n} ya no espera el trabajo en segundo plano.',
    cancelled: '#{n} volvió a la pila.',
    'toast.inBox': '#{n} está en tu cuadro de chat. Presiona Enter.',
    'toast.sent': 'Se envió #{n}.',
    'toast.boxBusy': '#{n} está listo, pero tu cuadro de chat tiene texto. Bórralo.',
    'toast.notDelivered': 'No se entregó #{n}: {reason}',
    'toast.notSaved': 'Park no pudo guardar el cambio de #{n} ({reason}). Lo seguirá intentando.',
    statusLine: '{count} · {waiting} en espera',
    'ext.title': 'Park',
    'ext.placeholder': 'Aparta una idea para después…',
    'ext.add': 'Apartar',
    'ext.empty': 'No hay nada apartado. Escribe una idea arriba.',
    'ext.noFolder': 'Abre una carpeta para usar Park.',
    'ext.run': 'Ejecutar',
    'ext.edit': 'Editar',
    'ext.remove': 'Eliminar',
    'ext.now': 'Lanzar ya',
    'ext.nowHint': 'Deja de esperar el trabajo que Claude dejó en segundo plano. Nunca interrumpe un turno.',
    'ext.cancel': 'Cancelar',
    'ext.repark': 'Apartar de nuevo',
    'ext.save': 'Guardar',
    'ext.discard': 'Descartar',
    'ext.sent': 'Enviados ({count})',
    'ext.delivery.box': 'Los elementos llegan al cuadro de chat de la sesión y tú presionas Enter.',
    'ext.delivery.send': 'Los elementos se envían a la sesión automáticamente.',
    'ext.state.busy': 'trabajando',
    'ext.state.background': 'trabajo en segundo plano',
    'ext.state.idle': 'libre',
    'ext.state.closed': 'cerrada',
    'ext.waiting': 'en espera → {session}',
    'ext.inBox': 'en el cuadro de chat de {session}',
    'ext.dest.related': 'Sesión relacionada: {session}',
    'ext.dest.open': 'Sesión abierta: {session}',
    'ext.dest.closed': 'Reabrir {session} y continuarla',
    'ext.dest.newVscode': 'Sesión nueva de Claude Code en VS Code',
    'ext.dest.newTerminal': 'Sesión nueva de Claude Code en una terminal',
    'ext.confirmRemove': '¿Eliminar el elemento #{n}?',
    'ext.copyNotSent': 'Se copió al portapapeles. No se envió.',
    'ext.noNativeClaude': 'No se encontró un ejecutable nativo de Claude Code, así que la opción de terminal no está disponible.',
    'ext.badge': '{count} apartados',
    'ext.readError': 'Park no pudo leer la pila. Se muestran los últimos datos.',
    'ext.writeError': 'Park no pudo guardar el cambio.',
    'ext.openError': 'Park no pudo abrir la sesión. El elemento sigue en la pila.',
    'ext.handoffPending': 'abriendo sesión…',
    'ext.handoffStarted': 'Abriendo Claude Code en una terminal. El elemento llega a esa sesión cuando arranque (necesita ahí el plugin park).',
  },
}

/**
 * Elige el idioma. Con `setting` distinto de `'auto'` manda ese; con `'auto'`
 * toma la primera pista reconocible (es, es-*, spanish, español / en, en-*,
 * english, sin importar mayúsculas) y, si ninguna sirve, inglés.
 *
 * @param {'auto'|'en'|'es'} setting Ajuste del usuario.
 * @param {(string|undefined)[]} hints Pistas en orden de prioridad.
 * @returns {Lang}
 */
export function resolveLanguage(setting, hints) {
  if (setting !== 'auto') return setting
  for (const hint of hints) {
    if (typeof hint !== 'string') continue
    const h = hint.trim().toLowerCase()
    if (h === 'es' || h.startsWith('es-') || h === 'spanish' || h === 'español') return 'es'
    if (h === 'en' || h.startsWith('en-') || h === 'english') return 'en'
  }
  return 'en'
}

/**
 * Devuelve el texto de `key` en `lang`, con `{nombre}` reemplazado por
 * `params.nombre`. Una clave inexistente devuelve la misma clave.
 *
 * @param {Lang} lang Idioma.
 * @param {string} key Clave del mensaje.
 * @param {Record<string, string|number>} [params] Valores de los parámetros.
 * @returns {string}
 */
export function t(lang, key, params = {}) {
  const template = MESSAGES[lang]?.[key]
  if (template === undefined) return key
  return template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m))
}
