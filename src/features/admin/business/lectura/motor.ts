// Bloque B1 · RF-085 · El motor que corre los modelos (ONNX Runtime) dentro del navegador.
import * as ort from 'onnxruntime-web/wasm'
import motor from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

ort.env.wasm.wasmPaths = { wasm: new URL(motor, self.location.href).href }
ort.env.wasm.numThreads = 1

export type Modelo = (datos: Float32Array, forma: number[]) => Promise<ort.Tensor>

/** Baja un modelo de la propia app y lo deja listo. */
export async function abrirModelo(url: string): Promise<Modelo> {
  const sesion = await ort.InferenceSession.create(new URL(url, self.location.href).href, {
    logSeverityLevel: 3,
  })
  const [entra, sale] = [sesion.inputNames[0], sesion.outputNames[0]]
  return async (datos, forma) =>
    (await sesion.run({ [entra]: new ort.Tensor('float32', datos, forma) }))[sale]
}
