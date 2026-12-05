import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRoot, workspaceSlug } from '../src/core/workspace.js'

test('Windows: mismo slug sin importar mayúsculas, \\ o / final', () => {
  const a = workspaceSlug(normalizeRoot('C:\\Proyectos\\Odentis\\', true))
  const b = workspaceSlug(normalizeRoot('c:/proyectos/odentis', true))
  assert.equal(a, b)
  assert.equal(a, 'c-proyectos-odentis-2b96be08')
})

test('R28: el slug siempre termina en el FNV-1a de 32 bits de la raíz completa (vectores publicados de FNV-1a)', () => {
  // FNV-1a 32 de 'a' es e40c292c; el de '' es 811c9dc5
  assert.equal(workspaceSlug('a'), 'a-e40c292c')
  assert.match(workspaceSlug('/-x-/'), /^x-[0-9a-f]{8}$/)
  // sin parte legible queda solo el hash
  assert.match(workspaceSlug('/'), /^[0-9a-f]{8}$/)
})

test('R28: fuera de Windows, dos proyectos que solo difieren en mayúsculas u otros caracteres no comparten pila', () => {
  const api = workspaceSlug(normalizeRoot('/Users/julio/Dev/API', false))
  const web = workspaceSlug(normalizeRoot('/Users/julio/Dev/WEB', false))
  assert.equal(api, 'users-julio-dev-api-b4220d99')
  assert.equal(web, 'users-julio-dev-web-137ae813')
  assert.notEqual(workspaceSlug(normalizeRoot('/Users/A/x', false)), workspaceSlug(normalizeRoot('/users/a/x', false)))
})

test('R28: en Windows, «señal» y «se-al» no comparten pila', () => {
  const senal = workspaceSlug(normalizeRoot('C:\\Mis Proyectos\\Señal', true))
  const seAl = workspaceSlug(normalizeRoot('C:\\Mis Proyectos\\se-al', true))
  assert.equal(senal, 'c-mis-proyectos-se-al-4d26f739')
  assert.equal(seAl, 'c-mis-proyectos-se-al-bed6518d')
})

test('espacios y acentos no rompen el slug', () => {
  assert.match(workspaceSlug(normalizeRoot('C:\\Mis Proyectos\\Señal', true)), /^[a-z0-9-]+$/)
})

test('fuera de Windows se respetan las mayúsculas', () => {
  assert.notEqual(normalizeRoot('/Users/A/x', false), normalizeRoot('/users/a/x', false))
})

test('rutas largas: 80 caracteres o menos, estables y con el hash de la ruta completa', () => {
  const long = 'C:\\' + 'carpeta\\'.repeat(30)
  const s = workspaceSlug(normalizeRoot(long, true))
  assert.ok(s.length <= 80)
  assert.equal(s, workspaceSlug(normalizeRoot(long, true)))
  // dos rutas largas que solo difieren al final, donde se recorta, no comparten pila
  const other = workspaceSlug(normalizeRoot(long + 'otra', true))
  assert.ok(other.length <= 80)
  assert.notEqual(other, s)
  assert.match(s, /^c-carpeta-carpeta[a-z-]*-[0-9a-f]{8}$/)
  assert.equal(s.length, 80)
})

test('el slug no empieza ni termina en guion', () => {
  assert.doesNotMatch(workspaceSlug('/-x-/'), /^-|-$/)
  assert.doesNotMatch(workspaceSlug(normalizeRoot('C:\\' + 'carpeta\\'.repeat(30), true)), /^-|-$/)
})
