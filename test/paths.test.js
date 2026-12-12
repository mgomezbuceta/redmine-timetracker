// Validación de rutas de fichero: almacén JSON y certificado de la CA.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tls = require('tls');
const { JsonFile } = require('../src/store');
const { buildCaList } = require('../src/redmine');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tt-paths-'));

test('JsonFile: guarda y lee dentro del directorio indicado', () => {
  const dir = tmp();
  const a = new JsonFile(dir, 'settings.json', { x: 1 });
  a.data.x = 2;
  a.save();
  assert.equal(a.file, path.join(dir, 'settings.json'));
  assert.equal(new JsonFile(dir, 'settings.json', { x: 1 }).data.x, 2);
});

test('JsonFile: rechaza nombres con directorios, "..", absolutos o vacíos', () => {
  const dir = tmp();
  for (const name of ['../fuera.json', 'a/b.json', '/etc/passwd', '..', '.', '', '..\\x.json', 'a\0b', '.oculto', undefined]) {
    assert.throws(() => new JsonFile(dir, name, {}), /no permitido|fuera del directorio/, String(name));
  }
});

test('JsonFile: un fichero corrupto se respalda junto al original', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'data.json'), '{roto');
  const j = new JsonFile(dir, 'data.json', { ok: true });
  assert.equal(j.data.ok, true);
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.json.corrupt-')));
});

test('CA: acepta una ruta absoluta a un certificado de CA (PEM)', () => {
  const dir = tmp();
  const file = path.join(dir, 'ca');
  fs.writeFileSync(file, tls.rootCertificates[0]);
  const list = buildCaList(file);
  assert.ok(list.includes(tls.rootCertificates[0]));
  // también a través de un enlace simbólico y con segmentos ".." que se normalizan
  const link = path.join(dir, 'enlace.pem');
  fs.symlinkSync(file, link);
  assert.ok(buildCaList(link).length > 0);
  assert.ok(buildCaList(path.join(dir, 'sub', '..', 'ca')).length > 0);
});

test('CA: rechaza rutas relativas, nulas, directorios y ficheros enormes', () => {
  const dir = tmp();
  assert.throws(() => buildCaList('certs/ca.pem'), /debe ser absoluta/);
  assert.throws(() => buildCaList('../ca.pem'), /debe ser absoluta/);
  assert.throws(() => buildCaList(path.join(dir, 'ca\0.pem')), /no es válida/);
  assert.throws(() => buildCaList(dir), /no es un fichero/);
  const big = path.join(dir, 'grande.pem');
  fs.writeFileSync(big, Buffer.alloc(2 * 1024 * 1024, 'a'));
  assert.throws(() => buildCaList(big), /demasiado grande/);
  assert.throws(() => buildCaList(path.join(dir, 'no-existe.pem')), /no existe/);
});

test('CA: un fichero que no es certificado sigue dando el error en español', () => {
  const file = path.join(tmp(), 'cualquiera.txt');
  fs.writeFileSync(file, 'esto no es un certificado');
  assert.throws(() => buildCaList(file), /no es un certificado válido/);
});
