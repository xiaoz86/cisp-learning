import { validateState } from './state.js';

export async function openStorage(validate = validateState) {
  const worker = new Worker(new URL('./db-worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 1;
  let stopped;
  let previous = Promise.resolve();

  function close(error = new Error('学习库已关闭。')) {
    stopped = error;
    worker.terminate();
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }
  worker.onerror = event => close(new Error(event.message || '数据库组件未能加载。'));
  worker.onmessageerror = () => close(new Error('无法读取数据库组件的返回值。'));
  worker.onmessage = ({ data: { id, result, error } }) => {
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    if (error) request.reject(new Error(error));
    else request.resolve(result);
  };

  function request(method, value) {
    return new Promise((resolve, reject) => {
      if (stopped) return reject(stopped);
      const id = nextId++;
      pending.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, method, value });
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  }

  // Restore includes a validation step in this thread. Keep later reads and writes behind it.
  function ordered(operation) {
    const result = previous.then(operation);
    previous = result.catch(() => {});
    return result;
  }
  function check(state) {
    if (!validate(state)) throw new Error('学习数据未通过版本或内容校验。');
    return state;
  }
  async function inspect(bytes) {
    const snapshot = await request('inspect', bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    check(snapshot.state);
    return snapshot;
  }
  try {
    await request('open');
  } catch (error) {
    close(error);
    throw error;
  }
  return {
    read: () => ordered(async () => {
      const state = await request('read');
      return state === null ? null : check(state);
    }),
    async save(state) {
      const payload = JSON.stringify(check(state));
      await ordered(() => request('save', payload));
    },
    exportDb: () => ordered(() => request('export')),
    inspectDb: bytes => ordered(() => inspect(bytes)),
    importDb: bytes => ordered(async () => {
      const { state } = await inspect(bytes);
      await request('save', JSON.stringify(state));
      return state;
    }),
    close,
  };
}
