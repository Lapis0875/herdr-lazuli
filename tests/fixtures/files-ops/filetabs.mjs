// sys/filetabs.js for tests/files-ops.test.mjs: records each renamed(...) call on globalThis.__lazuliRenamed, so the
// test reads them whichever module instance made them. No tab follows, so it answers 0.
export function renamed(...args) {
  (globalThis.__lazuliRenamed ??= []).push(args);
  return 0;
}
