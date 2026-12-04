/**
 * Gramática de `/park`: convierte la cadena de argumentos en un comando.
 */

/**
 * @typedef {{ kind: 'help' }
 *   | { kind: 'add', text: string, ambiguous: boolean }
 *   | { kind: 'list' }
 *   | { kind: 'run', n?: number }
 *   | { kind: 'now' | 'cancel' | 'rm' | 'up', n: number }
 *   | { kind: 'edit', n: number, text: string }
 *   | { kind: 'mv', n: number, m: number }
 *   | { kind: 'bad', usage: Usage }} Command
 */

/** @typedef {'run'|'now'|'cancel'|'rm'|'up'|'edit'|'mv'} Usage Subcomandos cuya forma lleva números. */

const SUBCOMMANDS = new Set(['list', 'run', 'now', 'cancel', 'rm', 'up', 'edit', 'mv'])

/**
 * @param {string|undefined} token
 * @returns {number|null} El entero ≥ 1, o null si no lo es.
 */
function positive(token) {
  if (token === undefined || !/^\d+$/.test(token)) return null
  const n = Number(token)
  return n >= 1 ? n : null
}

/**
 * Interpreta los argumentos de `/park`. No mira la pila: los números fuera de
 * rango los rechaza quien lo llama.
 *
 * @param {string} args
 * @returns {Command}
 */
export function parseCommand(args) {
  const whole = args.trim()
  if (whole === '' || whole === '--') return { kind: 'help' }
  if (/^--\s/.test(whole)) return { kind: 'add', text: whole.slice(2).trim(), ambiguous: false }

  const [head, ...rest] = whole.split(/\s+/)
  if (!SUBCOMMANDS.has(head)) return { kind: 'add', text: whole, ambiguous: false }

  const matched = matchForm(head, rest, whole)
  if (matched) return matched
  // El resto empieza con un número: el usuario quiso el subcomando y se equivocó.
  // `list` no lleva nada: lo que le siga es una nota, nunca un error de uso.
  if (head !== 'list' && rest.length > 0 && /^\d+$/.test(rest[0])) {
    return { kind: 'bad', usage: /** @type {Usage} */ (head) }
  }
  return { kind: 'add', text: whole, ambiguous: true }
}

/**
 * @param {string} head
 * @param {string[]} rest
 * @param {string} whole
 * @returns {Command|null} El comando si el resto encaja con la forma exacta.
 */
function matchForm(head, rest, whole) {
  switch (head) {
    case 'list':
      return rest.length === 0 ? { kind: 'list' } : null
    case 'run': {
      if (rest.length === 0) return { kind: 'run' }
      const n = positive(rest[0])
      return rest.length === 1 && n !== null ? { kind: 'run', n } : null
    }
    case 'now':
    case 'cancel':
    case 'rm':
    case 'up': {
      const n = positive(rest[0])
      return rest.length === 1 && n !== null ? { kind: head, n } : null
    }
    case 'edit': {
      const n = positive(rest[0])
      if (n === null) return null
      const text = whole.replace(/^edit\s+\d+/, '').trim()
      return text === '' ? null : { kind: 'edit', n, text }
    }
    case 'mv': {
      const n = positive(rest[0])
      const m = positive(rest[1])
      return rest.length === 2 && n !== null && m !== null ? { kind: 'mv', n, m } : null
    }
  }
}
