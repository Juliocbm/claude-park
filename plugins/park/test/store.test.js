import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/core/store.js'
import { parseLog, reduce } from '../src/core/events.js'

const parseLines = (t) => t.split('\n').filter(Boolean).length

/** FsLike en memoria: write reemplaza el archivo y crea los directorios. */
function memFs(initial = {}) {
  const files = new Map(Object.entries(initial))
  return {
    files,
    async read(path) {
      if (!files.has(path)) throw new Error(`ENOENT ${path}`)
      return files.get(path)
    },
    async write(path, text) {
      await Promise.resolve()
      files.set(path, text)
    },
    async list(path) {
      const prefix = path.endsWith('/') ? path : `${path}/`
      const names = new Set()
      for (const key of files.keys()) {
        if (key.startsWith(prefix)) names.add(key.slice(prefix.length).split('/')[0])
      }
      if (names.size === 0) throw new Error(`ENOENT ${path}`)
      return [...names].map((name) => ({ name }))
    },
    async exists(path) {
      const prefix = `${path}/`
      return files.has(path) || [...files.keys()].some((k) => k.startsWith(prefix))
    },
  }
}

const mk = (fs, writer) => createStore({ fs, base: '/p', slug: 'proj', writer, root: 'C:/proj' })

test('dos escritores escriben archivos distintos y load ve los dos', async () => {
  const fs = memFs()
  const a = mk(fs, 's-a')
  const b = mk(fs, 's-b')
  await a.append('add', null, { text: 'uno' }, 1)
  await b.append('add', null, { text: 'dos' }, 2)
  assert.ok(fs.files.has('/p/ws/proj/log/s-a.jsonl'))
  assert.ok(fs.files.has('/p/ws/proj/log/s-b.jsonl'))
  for (const s of [a, b]) {
    const events = await s.load()
    assert.deepEqual(events.map((e) => e.id).sort(), ['s-a:0', 's-b:0'])
  }
})

test('50 append concurrentes por tienda: se conservan los 100 y n no se repite', async () => {
  const fs = memFs()
  const a = mk(fs, 's-a')
  const b = mk(fs, 's-b')
  const jobs = []
  for (let i = 0; i < 50; i++) {
    jobs.push(a.append('add', null, { text: `a${i}` }, i))
    jobs.push(b.append('add', null, { text: `b${i}` }, i))
  }
  await Promise.all(jobs)
  const events = await a.load()
  assert.equal(events.length, 100)
  for (const w of ['s-a', 's-b']) {
    const ns = events.filter((e) => e.w === w).map((e) => e.n)
    assert.equal(new Set(ns).size, 50)
    assert.deepEqual([...ns].sort((x, y) => x - y), Array.from({ length: 50 }, (_, i) => i))
  }
})

test('una tienda nueva sobre un archivo propio con 3 líneas sigue con n = 3', async () => {
  const line = (n) => JSON.stringify({ v: 1, w: 's-a', n, at: n, type: 'add', id: `s-a:${n}`, text: 'x' }) + '\n'
  const fs = memFs({ '/p/ws/proj/log/s-a.jsonl': line(0) + line(1) + line(2) })
  const e = await mk(fs, 's-a').append('add', null, { text: 'nuevo' }, 9)
  assert.equal(e.n, 3)
  assert.equal(e.id, 's-a:3')
  assert.equal(parseLines(fs.files.get('/p/ws/proj/log/s-a.jsonl')), 4)
})

test('append de un evento que no es add usa el id dado', async () => {
  const fs = memFs()
  const e = await mk(fs, 's-a').append('remove', 's-b:4', {}, 5)
  assert.deepEqual(e, { v: 1, w: 's-a', n: 0, at: 5, type: 'remove', id: 's-b:4' })
})

test('workspace.json queda con el root', async () => {
  const fs = memFs()
  await mk(fs, 's-a').append('add', null, { text: 'x' }, 1)
  assert.deepEqual(JSON.parse(fs.files.get('/p/ws/proj/workspace.json')), { root: 'C:/proj' })
})

test('load sin carpeta de registro devuelve vacío', async () => {
  assert.deepEqual(await mk(memFs(), 's-a').load(), [])
})

test('saveSession y loadSessions; salta los archivos ilegibles', async () => {
  const fs = memFs()
  const s = mk(fs, 's-a')
  const rec = { v: 1, id: 'x1', slug: 'proj', root: 'C:/proj', name: 'n', account: 'default', surface: 'cli', state: 'idle', beat: 7 }
  await s.saveSession(rec)
  fs.files.set('/p/ws/proj/sessions/roto.json', '{no')
  assert.deepEqual(await s.loadSessions(), [rec])
  assert.ok(fs.files.has('/p/ws/proj/sessions/x1.json'))
})

test('loadSessions sin carpeta devuelve vacío', async () => {
  assert.deepEqual(await mk(memFs(), 's-a').loadSessions(), [])
})

const OWN = '/p/ws/proj/log/s-a.jsonl'
const line = (n) => JSON.stringify({ v: 1, w: 's-a', n, at: n, type: 'add', id: `s-a:${n}`, text: 'x' }) + '\n'

test('un error de lectura del propio archivo rechaza y no escribe', async () => {
  const fs = memFs({ [OWN]: line(0) })
  const before = fs.files.get(OWN)
  fs.read = async () => { throw new Error('EACCES') }
  await assert.rejects(mk(fs, 's-a').append('add', null, { text: 'x' }, 1), /EACCES/)
  assert.equal(fs.files.get(OWN), before)
})

test('si falla workspace.json, append rechaza sin guardar el evento y un reintento no duplica', async () => {
  const fs = memFs()
  const realWrite = fs.write
  let fail = true
  fs.write = async (path, text) => {
    if (fail && path.endsWith('workspace.json')) throw new Error('disk')
    return realWrite(path, text)
  }
  const s = mk(fs, 's-a')
  await assert.rejects(s.append('add', null, { text: 'x' }, 1), /disk/)
  assert.equal(fs.files.has(OWN), false)
  fail = false
  const e = await s.append('add', null, { text: 'x' }, 2)
  assert.equal(e.id, 's-a:0')
  assert.equal(parseLines(fs.files.get(OWN)), 1)
})

test('load propaga un error de lectura de un registro', async () => {
  const fs = memFs({ [OWN]: line(0) })
  fs.read = async () => { throw new Error('EIO') }
  await assert.rejects(mk(fs, 's-b').load(), /EIO/)
})

test('con una línea rota en el propio archivo, el siguiente add no repite id', async () => {
  const fs = memFs({ [OWN]: line(0) + '{roto\n' + line(2) })
  const e = await mk(fs, 's-a').append('add', null, { text: 'nuevo' }, 9)
  assert.equal(e.n, 3)
  const { items } = reduce(parseLog(fs.files.get(OWN)), () => true)
  assert.ok(items.some((i) => i.id === 's-a:3' && i.text === 'nuevo'))
})

test('un archivo que termina en línea parcial no se pega al nuevo evento', async () => {
  const fs = memFs({ [OWN]: line(0) + '{"v":1,"w":"s-a","n":1,' })
  const e = await mk(fs, 's-a').append('add', null, { text: 'nuevo' }, 9)
  assert.ok(parseLog(fs.files.get(OWN)).some((x) => x.id === e.id && x.text === 'nuevo'))
})

test('data no puede pisar los campos reservados', async () => {
  const fs = memFs()
  const e = await mk(fs, 's-a').append('add', null, { text: 'x', w: 'otro', n: 99, v: 2, id: 'z', at: 0, type: 'remove' }, 5)
  assert.deepEqual(e, { v: 1, w: 's-a', n: 0, at: 5, type: 'add', id: 's-a:0', text: 'x' })
})

test('loadSessions salta valores que no son registros con beat numérico', async () => {
  const fs = memFs()
  const s = mk(fs, 's-a')
  fs.files.set('/p/ws/proj/sessions/a.json', 'null')
  fs.files.set('/p/ws/proj/sessions/b.json', '{"id":"b"}')
  fs.files.set('/p/ws/proj/sessions/c.json', '{"id":"c","beat":3}')
  assert.deepEqual((await s.loadSessions()).map((r) => r.id), ['c'])
})
