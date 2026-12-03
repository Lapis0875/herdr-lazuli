// Module-resolution hooks for tests/files-ops.test.mjs: views/files-ops.js gets the herdr.mjs stub for `herdr` and the
// filetabs.mjs stub for `../sys/filetabs.js`; every other import resolves as usual.
const STUBS = { herdr: new URL('./herdr.mjs', import.meta.url).href, '../sys/filetabs.js': new URL('./filetabs.mjs', import.meta.url).href };
export async function resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/mods/lazuli/views/files-ops.js') && Object.hasOwn(STUBS, specifier)) return { url: STUBS[specifier], shortCircuit: true };
  return next(specifier, context);
}
