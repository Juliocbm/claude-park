import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRoot, workspaceSlug } from '../src/core/workspace.js'

test('Windows: mismo slug sin importar mayúsculas, \\ o / final', () => {
  const a = workspaceSlug(normalizeRoot('C:\\Proyectos\\Odentis\\', true))
  const b = workspaceSlug(normalizeRoot('c:/proyectos/odentis', true))
  assert.equal(a, b)
  assert.equal(a, 'c-proyectos-odentis')
})

test('espacios y acentos no rompen el slug', () => {
  assert.match(workspaceSlug(normalizeRoot('C:\\Mis Proyectos\\Señal', true)), /^[a-z0-9-]+$/)
})

test('fuera de Windows se respetan las mayúsculas', () => {
  assert.notEqual(normalizeRoot('/Users/A/x', false), normalizeRoot('/users/a/x', false))
})

test('rutas largas: 80 caracteres o menos y estables', () => {
  const long = 'C:\\' + 'carpeta\\'.repeat(30)
  const s = workspaceSlug(normalizeRoot(long, true))
  assert.ok(s.length <= 80)
  assert.equal(s, workspaceSlug(normalizeRoot(long, true)))
})

test('el slug no empieza ni termina en guion', () => {
  assert.equal(workspaceSlug('/-x-/'), 'x')
  assert.doesNotMatch(workspaceSlug(normalizeRoot('C:\\' + 'carpeta\\'.repeat(30), true)), /-$/)
})
