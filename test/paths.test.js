// Validación de rutas de fichero: almacén JSON y certificado de la CA.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tls = require('tls');
const { JsonFile } = require('../src/store');
const { buildCaList } = require('../src/redmine');

// CA de prueba autofirmada (solo el certificado público; no está en las raíces integradas).
const CA_PRUEBA = `-----BEGIN CERTIFICATE-----
MIIBnDCCAUOgAwIBAgIUH3dFsASOJvZgXWU3kDJpU8D4zxowCgYIKoZIzj0EAwIw
IzEhMB8GA1UEAwwYQ0EgZGUgcHJ1ZWJhIHRpbWV0cmFja2VyMCAXDTI2MTIxMjE1
NTE0MloYDzIxMjYxMTE4MTU1MTQyWjAjMSEwHwYDVQQDDBhDQSBkZSBwcnVlYmEg
dGltZXRyYWNrZXIwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAAQvKjF+bZqFr0gK
0uAiJpSRxAQvLxtj5P9xZ2BLedvbXhE/0evW47tuszhqxoHdlvrJT1eyP2xdX2Cd
/q5LGi1po1MwUTAdBgNVHQ4EFgQUI8uMLpxo/q+YAubyDms/Gf46gtEwHwYDVR0j
BBgwFoAUI8uMLpxo/q+YAubyDms/Gf46gtEwDwYDVR0TAQH/BAUwAwEB/zAKBggq
hkjOPQQDAgNHADBEAiAG0CroVh5hduI7PqYGyvUxFxYIUX2tzwt7FIrjGto8uwIg
TqN97Xrwh0NQG3cEcXG5Pez9su4Tbh0xIXt33YvuYLM=
-----END CERTIFICATE-----`;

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
  const backup = fs.readdirSync(dir).find(f => f.startsWith('data.json.corrupt-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), '{roto');
});

test('JsonFile: rechaza ficheros del almacén que sean enlaces simbólicos', { skip: process.platform === 'win32' }, () => {
  const dir = tmp();
  const fuera = path.join(tmp(), 'fuera.json');
  fs.writeFileSync(fuera, '{"x":9}');
  fs.symlinkSync(fuera, path.join(dir, 'data.json'));
  assert.throws(() => new JsonFile(dir, 'data.json', {}), /Enlace simbólico/);
  const dir2 = tmp();
  fs.symlinkSync(fuera, path.join(dir2, 'data.json.tmp'));
  const j = new JsonFile(dir2, 'data.json', {});
  assert.throws(() => j.save(), /Enlace simbólico/);
  assert.equal(fs.readFileSync(fuera, 'utf8'), '{"x":9}');
});

test('CA: acepta una ruta absoluta a un certificado de CA (PEM)', () => {
  const dir = tmp();
  const file = path.join(dir, 'ca');
  fs.writeFileSync(file, CA_PRUEBA);
  assert.ok(!tls.rootCertificates.includes(CA_PRUEBA));
  const list = buildCaList(file);
  assert.ok(list.includes(CA_PRUEBA));
  // también a través de un enlace simbólico y con segmentos ".." que se normalizan
  const link = path.join(dir, 'enlace.pem');
  fs.symlinkSync(file, link);
  assert.ok(buildCaList(link).includes(CA_PRUEBA));
  assert.ok(buildCaList(path.join(dir, 'sub', '..', 'ca')).includes(CA_PRUEBA));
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
