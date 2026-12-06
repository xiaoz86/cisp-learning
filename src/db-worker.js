import initSqlite from '@sqlite.org/sqlite-wasm';
import wasmUrl from '@sqlite.org/sqlite-wasm/sqlite3.wasm?url';

const applicationId = 0x43495350; // CISP
const version = 1;
const schema = 'CREATE TABLE learning_state (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL, saved_at TEXT NOT NULL, exported_at TEXT) STRICT';
const busyMessage = '学习库已在另一窗口打开。请关闭该窗口后重试。';
let sqlite;
let db;

function verifySchema(connection) {
  if (connection.selectValue('PRAGMA application_id') !== applicationId ||
      connection.selectValue('PRAGMA user_version') !== version) {
    throw new Error('文件不是此助理支持的学习库版本。');
  }
  const objects = connection.selectObjects('SELECT sql FROM sqlite_schema');
  if (objects.length !== 1 || objects[0].sql !== schema) {
    throw new Error('学习库的表结构与备份格式不符。');
  }
}

async function open() {
  if (!navigator.storage?.getDirectory || !self.FileSystemFileHandle?.prototype.createSyncAccessHandle) {
    throw new Error('当前浏览器环境无法使用本地数据库。请从 HTTPS 或本机 localhost，在普通浏览窗口打开。');
  }
  if (navigator.locks) {
    await new Promise((resolve, reject) => {
      navigator.locks.request('cisp-learning-db', { ifAvailable: true }, lock => {
        if (!lock) {
          reject(new Error(busyMessage));
          return;
        }
        resolve();
        // The browser releases the lock when this dedicated worker terminates.
        return new Promise(() => {});
      }).catch(reject);
    });
  }
  sqlite = await initSqlite({ locateFile: () => wasmUrl });
  let pool;
  try {
    pool = await sqlite.installOpfsSAHPoolVfs({ directory: '.cisp-learning' });
  } catch (error) {
    if (error.name === 'NoModificationAllowedError') throw new Error(busyMessage);
    throw new Error('无法打开设备上的学习库，请检查浏览器的存储权限和可用空间。' + error.message);
  }
  db = new pool.OpfsSAHPoolDb('/learning.db');
  db.exec('PRAGMA trusted_schema=OFF');
  db.transaction(() => {
    if (db.selectValue('PRAGMA application_id') === 0 &&
        db.selectValue('PRAGMA user_version') === 0 &&
        db.selectValue('SELECT count(*) FROM sqlite_schema') === 0) {
      db.exec(schema);
      db.exec(`PRAGMA application_id=${applicationId}; PRAGMA user_version=${version}`);
    }
    verifySchema(db);
  });
}

function readRow(connection) {
  const row = connection.selectObject('SELECT payload, saved_at, exported_at FROM learning_state WHERE id=1');
  return row ? { state: JSON.parse(row.payload), savedAt: row.saved_at, exportedAt: row.exported_at } : null;
}

function save(payload) {
  db.transaction(() => db.exec({
    sql: 'INSERT INTO learning_state VALUES (1, ?, ?, NULL) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, saved_at=excluded.saved_at, exported_at=NULL',
    bind: [payload, new Date().toISOString()],
  }));
}

function exportDb() {
  if (!db.selectValue('SELECT 1 FROM learning_state')) throw new Error('尚无可备份的学习记录。');
  db.transaction(() => db.exec({
    sql: 'UPDATE learning_state SET exported_at=? WHERE id=1',
    bind: [new Date().toISOString()],
  }));
  return sqlite.capi.sqlite3_js_db_export(db.pointer);
}

function inspectDb(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 100 ||
      new TextDecoder().decode(bytes.subarray(0, 16)) !== 'SQLite format 3\0') {
    throw new Error('请选择通过本助理导出的 SQLite .db 备份文件。');
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rawPageSize = header.getUint16(16);
  const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
  if (pageSize * header.getUint32(28) !== bytes.length) throw new Error('备份长度不完整或格式有误。');

  // Inspect a read-only copy in RAM; the imported file never replaces the live SQLite schema.
  const candidate = new sqlite.oo1.DB(':memory:', 'c');
  let pointer;
  try {
    pointer = sqlite.wasm.allocFromTypedArray(bytes);
    candidate.checkRc(sqlite.capi.sqlite3_deserialize(candidate.pointer, 'main', pointer,
      bytes.length, bytes.length, sqlite.capi.SQLITE_DESERIALIZE_READONLY));
    candidate.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
    verifySchema(candidate);
    if (candidate.selectValue('PRAGMA integrity_check(1)') !== 'ok' ||
        candidate.selectValue('SELECT count(*) FROM learning_state') !== 1) {
      throw new Error('备份未通过数据库完整性校验。');
    }
    const row = readRow(candidate);
    if (!row || !Number.isFinite(Date.parse(row.savedAt)) ||
        (row.exportedAt !== null && !Number.isFinite(Date.parse(row.exportedAt)))) {
      throw new Error('备份缺少有效的学习记录或保存日期。');
    }
    return row;
  } finally {
    candidate.close();
    if (pointer) sqlite.wasm.dealloc(pointer);
  }
}

self.onmessage = async ({ data: { id, method, value } }) => {
  try {
    let result;
    switch (method) {
      case 'open': await open(); break;
      case 'read': result = readRow(db)?.state ?? null; break;
      case 'save': save(value); break;
      case 'export': result = exportDb(); break;
      case 'inspect': result = inspectDb(value); break;
      default: throw new Error('未知的数据库操作。');
    }
    self.postMessage({ id, result }, result instanceof Uint8Array ? [result.buffer] : []);
  } catch (error) {
    self.postMessage({ id, error: error.message || String(error) });
  }
};
