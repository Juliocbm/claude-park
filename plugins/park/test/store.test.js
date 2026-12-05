import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, MAX_FILE_BYTES, ROLL_BYTES } from '../src/core/store.js'
import { parseLog, reduce } from '../src/core/events.js'
import { STALE_MS } from '../src/core/sessions.js'

const parseLines = (t) => t.split('\n').filter(Boolean).length

/**
 * FsLike en memoria: write reemplaza el archivo y crea los directorios. `list`
 * da el tamaño (bytes UTF-8) y la hora (`fs.now` al escribir) de cada archivo
 * escrito con `write` o al crear; `reads` guarda cada ruta leída.
 */
function memFs(initial = {}) {
  const files = new Map(Object.entries(initial))
  const stamps = new Map()
  const reads = []
  const fs = {
    files,
    reads,
    now: 1_000,
    async read(path) {
      reads.push(path)
      if (!files.has(path)) throw new Error(`ENOENT ${path}`)
      return files.get(path)
    },
    async write(path, text) {
      await Promise.resolve()
      files.set(path, text)
      stamps.set(path, { size: Buffer.byteLength(text), mtimeMs: fs.now })
    },
    async list(path) {
      const prefix = path.endsWith('/') ? path : `${path}/`
      const names = new Set()
      for (const key of files.keys()) {
        if (key.startsWith(prefix)) names.add(key.slice(prefix.length).split('/')[0])
      }
      if (names.size === 0) throw new Error(`ENOENT ${path}`)
      return [...names].map((name) => ({ name, ...stamps.get(`${prefix}${name}`) }))
    },
    async exists(path) {
      const prefix = `${path}/`
      return files.has(path) || [...files.keys()].some((k) => k.startsWith(prefix))
    },
  }
  for (const [path, text] of files) stamps.set(path, { size: Buffer.byteLength(text), mtimeMs: fs.now })
  return fs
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

// ── R29: crecimiento, lecturas repetidas y el límite de 4 MiB ───────────────────

const DIR = '/p/ws/proj/log'
const ownLine = (w, n, text = 'x') => JSON.stringify({ v: 1, w, n, at: n, type: 'add', id: `${w}:${n}`, text }) + '\n'
const bytes = (text) => Buffer.byteLength(text)

test('R29: load lee cada registro una vez y después solo el que cambió de tamaño o de hora', async () => {
  const fs = memFs()
  const a = mk(fs, 's-a')
  const b = mk(fs, 's-b')
  await a.append('add', null, { text: 'uno' }, 1)
  await b.append('add', null, { text: 'dos' }, 2)
  const reader = mk(fs, 's-c')
  assert.equal((await reader.load()).length, 2)
  fs.reads.length = 0
  assert.deepEqual((await reader.load()).map((e) => e.id).sort(), ['s-a:0', 's-b:0'])
  assert.deepEqual(fs.reads, [])
  // otro tamaño
  fs.now = 2_000
  await b.append('add', null, { text: 'tres' }, 3)
  assert.deepEqual((await reader.load()).map((e) => e.id).sort(), ['s-a:0', 's-b:0', 's-b:1'])
  assert.deepEqual(fs.reads, [`${DIR}/s-b.jsonl`])
  // el mismo tamaño con otra hora
  fs.reads.length = 0
  fs.now = 3_000
  const before = fs.files.get(`${DIR}/s-a.jsonl`)
  const after = before.replace('"uno"', '"una"')
  assert.equal(bytes(after), bytes(before))
  await fs.write(`${DIR}/s-a.jsonl`, after)
  assert.deepEqual((await reader.load()).map((e) => e.text).sort(), ['dos', 'tres', 'una'])
  assert.deepEqual(fs.reads, [`${DIR}/s-a.jsonl`])
})

test('R29: un registro que la lista da sin tamaño ni hora se lee cada vez', async () => {
  const fs = memFs()
  await mk(fs, 's-a').append('add', null, { text: 'uno' }, 1)
  fs.files.set(`${DIR}/s-x.jsonl`, ownLine('s-x', 0))
  const reader = mk(fs, 's-c')
  await reader.load()
  fs.reads.length = 0
  assert.equal((await reader.load()).length, 2)
  assert.deepEqual(fs.reads, [`${DIR}/s-x.jsonl`])
})

test('R29: loadSessions salta, sin leerlo, el registro que nadie escribió en más de STALE_MS', async () => {
  const fs = memFs()
  const s = mk(fs, 's-a')
  const rec = (id, beat) => ({ v: 1, id, slug: 'proj', root: 'C:/proj', name: id, account: 'default', surface: 'cli', state: 'idle', beat })
  await s.saveSession(rec('viejo', 1_000))
  fs.now = 1_000 + STALE_MS + 1
  await s.saveSession(rec('vivo', fs.now))
  fs.reads.length = 0
  assert.deepEqual((await s.loadSessions(fs.now)).map((r) => r.id), ['vivo'])
  assert.deepEqual(fs.reads, ['/p/ws/proj/sessions/vivo.json'])
  // justo en el límite todavía se lee
  assert.deepEqual((await s.loadSessions(1_000 + STALE_MS)).map((r) => r.id).sort(), ['viejo', 'vivo'])
  // sin la hora de ahora se leen todos
  assert.equal((await s.loadSessions()).length, 2)
})

test('R29: el registro propio que pasa de 1 MiB (en bytes UTF-8) sigue en s-a.1.jsonl, con n seguido', async () => {
  // líneas de caracteres de 2 bytes: en caracteres el archivo no llega a 1 MiB, en bytes sí al agregar una más
  let big = ''
  let n = 0
  for (let next = ownLine('s-a', n, 'ñ'.repeat(1000)); bytes(big + next) <= ROLL_BYTES; next = ownLine('s-a', n, 'ñ'.repeat(1000))) {
    big += next
    n++
  }
  assert.ok(big.length < ROLL_BYTES)
  const fs = memFs({ [OWN]: big })
  const s = mk(fs, 's-a')
  // todavía no pasa: este va al mismo archivo, que entonces sí pasa
  const first = await s.append('add', null, { text: 'ñ'.repeat(1000) }, 9)
  assert.equal(first.n, n)
  assert.ok(bytes(fs.files.get(OWN)) > ROLL_BYTES)
  assert.equal(fs.files.has(`${DIR}/s-a.1.jsonl`), false)
  // el siguiente ya va al archivo nuevo, y el que sigue también
  const second = await s.append('add', null, { text: 'nuevo' }, 10)
  await s.append('add', null, { text: 'otro' }, 11)
  assert.equal(second.n, n + 1)
  assert.deepEqual(parseLog(fs.files.get(`${DIR}/s-a.1.jsonl`)).map((e) => e.n), [n + 1, n + 2])
  // load lee los dos archivos del escritor
  assert.equal((await mk(fs, 's-b').load()).length, n + 3)
})

test('R29: una tienda nueva sigue el n más alto de todos sus archivos y escribe en el último (por número)', async () => {
  const fs = memFs({
    [OWN]: ownLine('s-a', 0) + ownLine('s-a', 1),
    [`${DIR}/s-a.1.jsonl`]: ownLine('s-a', 2) + ownLine('s-a', 7),
    [`${DIR}/s-a.2.jsonl`]: ownLine('s-a', 3),
    [`${DIR}/s-a.10.jsonl`]: ownLine('s-a', 4),
    // de otros escritores, aunque el nombre se parezca
    [`${DIR}/s-a-2.jsonl`]: ownLine('s-a-2', 50),
    [`${DIR}/s-ab.jsonl`]: ownLine('s-ab', 60),
  })
  const e = await mk(fs, 's-a').append('add', null, { text: 'nuevo' }, 9)
  assert.equal(e.n, 8)
  assert.deepEqual(parseLog(fs.files.get(`${DIR}/s-a.10.jsonl`)).map((x) => x.n), [4, 8])
  assert.equal(fs.files.get(`${DIR}/s-a.2.jsonl`), ownLine('s-a', 3))
})

test('R29: ningún archivo llega a 4 MiB: un evento que no cabe va al siguiente archivo; uno que solo no cabe se rechaza sin escribir', async () => {
  const fs = memFs({ [OWN]: ownLine('s-a', 0) })
  const s = mk(fs, 's-a')
  const e = await s.append('add', null, { text: 'x'.repeat(MAX_FILE_BYTES - 100) }, 1)
  const line = JSON.stringify(e) + '\n'
  // la precondición: solo cabe; junto al archivo actual, no
  assert.ok(bytes(line) < MAX_FILE_BYTES && bytes(ownLine('s-a', 0) + line) >= MAX_FILE_BYTES)
  assert.equal(fs.files.get(OWN), ownLine('s-a', 0))
  assert.equal(fs.files.get(`${DIR}/s-a.1.jsonl`), line)
  const before = new Map(fs.files)
  await assert.rejects(s.append('add', null, { text: 'x'.repeat(MAX_FILE_BYTES) }, 2), /too large/)
  assert.deepEqual(fs.files, before)
  // lo siguiente se guarda con normalidad
  assert.equal((await s.append('add', null, { text: 'chico' }, 3)).n, 2)
})

test('R31: dos procesos de la misma sesión, cada uno con su escritor, agregan a la vez y load ve todo', async () => {
  const fs = memFs()
  const p1 = mk(fs, 's-x-aaaaaaaa')
  const p2 = mk(fs, 's-x-bbbbbbbb')
  const jobs = []
  for (let i = 0; i < 5; i++) {
    jobs.push(p1.append('add', null, { text: `p1-${i}` }, i))
    jobs.push(p2.append('add', null, { text: `p2-${i}` }, i))
  }
  await Promise.all(jobs)
  assert.ok(fs.files.has(`${DIR}/s-x-aaaaaaaa.jsonl`) && fs.files.has(`${DIR}/s-x-bbbbbbbb.jsonl`))
  const events = await mk(fs, 's-x-cccccccc').load()
  assert.equal(events.length, 10)
  assert.equal(new Set(events.map((e) => e.id)).size, 10)
  const { items } = reduce(events, () => true)
  assert.deepEqual(items.map((i) => i.text).sort(), ['p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4', 'p2-0', 'p2-1', 'p2-2', 'p2-3', 'p2-4'])
})
