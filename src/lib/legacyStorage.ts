// Storage identifiers from before the DasbOS rename.
const legacyName = 'pageos';

for (const storageName of ['localStorage', 'sessionStorage'] as const) {
  try {
    const storage = window[storageName];
    const prefix = legacyName + ':';
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) {
      if (!key?.startsWith(prefix)) continue;
      const value = storage.getItem(key);
      const next = 'dasbos:' + key.slice(prefix.length);
      if (value !== null && storage.getItem(next) === null) storage.setItem(next, value);
      storage.removeItem(key);
    }
  } catch { /* Storage can be blocked by the browser. */ }
}
