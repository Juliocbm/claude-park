/**
 * Clave estable de un workspace: la raíz normalizada se convierte en un slug
 * que sirve para nombrar sus datos en ~/.park/.
 */

const MAX_SLUG_LENGTH = 80
const HASH_HEX_LENGTH = 8

/**
 * Normaliza la ruta de la raíz del workspace: separadores `/`, sin `/` final y,
 * en Windows, todo en minúsculas.
 *
 * @param {string} path Ruta tal como llega del sistema.
 * @param {boolean} isWindows Si la plataforma es Windows (no distingue mayúsculas).
 * @returns {string} Ruta normalizada.
 */
export function normalizeRoot(path, isWindows) {
  const forward = path.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')
  return isWindows ? forward.toLowerCase() : forward
}

/**
 * Convierte una raíz normalizada en un slug de `[a-z0-9-]`: una parte legible
 * (la raíz en minúsculas, cada tramo de otros caracteres como un `-`, sin guiones
 * al inicio ni al final, recortada) y siempre `-` más el hash FNV-1a de 32 bits
 * (8 hexadecimales) de la raíz completa, con sus mayúsculas fuera de Windows (R28).
 * La parte legible pierde mayúsculas, acentos y signos; el hash no, así dos
 * proyectos distintos nunca comparten pila.
 *
 * @param {string} normalizedRoot Ruta ya pasada por `normalizeRoot`.
 * @returns {string} Slug de como mucho 80 caracteres.
 */
export function workspaceSlug(normalizedRoot) {
  const hash = fnv1a32(normalizedRoot).toString(16).padStart(HASH_HEX_LENGTH, '0')
  const head = normalizedRoot
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG_LENGTH - HASH_HEX_LENGTH - 1)
    .replace(/-+$/, '')
  return head === '' ? hash : `${head}-${hash}`
}

/**
 * Hash FNV-1a de 32 bits.
 *
 * @param {string} text
 * @returns {number} Entero sin signo de 32 bits.
 */
function fnv1a32(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}
