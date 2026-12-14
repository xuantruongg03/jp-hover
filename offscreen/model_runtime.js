import { env, pipeline } from './vendor/transformers.web.min.js';

function configureRuntimeEnv() {
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.useBrowserCache = true;
  // Disable duplicate CacheStorage copy for local extension .wasm files
  env.useWasmCache = false;
  // Transformers.js sets high-performance by default. Chrome on Windows
  // ignores that hint, so let the browser select the adapter.
  if (env.backends?.onnx?.webgpu) delete env.backends.onnx.webgpu.powerPreference;

  if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
    const vendorBase = (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function')
      ? chrome.runtime.getURL('offscreen/vendor/')
      : new URL('./vendor/', import.meta.url).href;

    env.backends.onnx.wasm.wasmPaths = {
      mjs: `${vendorBase}ort-wasm-simd-threaded.asyncify.mjs`,
      wasm: `${vendorBase}ort-wasm-simd-threaded.asyncify.wasm`
    };
    // Single-threaded WASM avoids crossOriginIsolated/SharedArrayBuffer requirement in MV3
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;
  }
}

configureRuntimeEnv();
export { pipeline };
