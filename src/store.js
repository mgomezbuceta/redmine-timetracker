// Persistencia en JSON dentro de ~/.config/<app>/ con escritura atómica.
const fs = require('fs');
const path = require('path');

// Solo se aceptan nombres de fichero simples (sin directorios ni "..") y se resuelven dentro de
// `dir`, que lo fija la aplicación (userData), nunca el usuario.
// Rechaza enlaces simbólicos (si existe algo en esa ruta) para no escribir fuera de userData.
function noSymlink(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink()) throw new Error(`Enlace simbólico no permitido en el almacén: ${p}`);
}

class JsonFile {
  constructor(dir, name, defaults) {
    if (typeof name !== 'string' || !/^[\w][\w.-]*$/.test(name) || name.includes('..')) {
      throw new Error(`Nombre de fichero no permitido: ${name}`);
    }
    const base = path.resolve(dir);
    const file = path.join(base, name);
    if (path.dirname(file) !== base) throw new Error(`Ruta fuera del directorio de datos: ${name}`);
    this.file = file;
    this.data = structuredClone(defaults);
    noSymlink(file);
    try {
      Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        // Fichero corrupto: se guarda copia y se empieza limpio.
        try { fs.copyFileSync(file, file + '.corrupt-' + Date.now()); } catch {}
      }
    }
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    noSymlink(this.file);
    noSymlink(tmp);
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { JsonFile };
