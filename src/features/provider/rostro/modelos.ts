import type { FaceApi } from './caras'
import caraJson from '@vladmandic/face-api/model/tiny_face_detector_model-weights_manifest.json?url'
import caraBin from '@vladmandic/face-api/model/tiny_face_detector_model.bin?url'
import puntosJson from '@vladmandic/face-api/model/face_landmark_68_model-weights_manifest.json?url'
import puntosBin from '@vladmandic/face-api/model/face_landmark_68_model.bin?url'
import ssdJson from '@vladmandic/face-api/model/ssd_mobilenetv1_model-weights_manifest.json?url'
import ssdBin from '@vladmandic/face-api/model/ssd_mobilenetv1_model.bin?url'
import rasgosJson from '@vladmandic/face-api/model/face_recognition_model-weights_manifest.json?url'
import rasgosBin from '@vladmandic/face-api/model/face_recognition_model.bin?url'

const MODELOS = {
  tinyFaceDetector: [caraJson, caraBin],
  faceLandmark68Net: [puntosJson, puntosBin],
  ssdMobilenetv1: [ssdJson, ssdBin],
  faceRecognitionNet: [rasgosJson, rasgosBin],
} as const

async function bajar(dir: string): Promise<Response> {
  const r = await fetch(dir)
  if (!r.ok) throw new Error('No se pudo bajar el modelo')
  return r
}

/** Baja un modelo de la propia app (viene en el paquete) y lo deja listo para usarse. */
export async function cargarModelo(api: FaceApi, nombre: keyof typeof MODELOS) {
  const red = api.nets[nombre]
  if (red.isLoaded) return
  const [lista, pesos] = await Promise.all(MODELOS[nombre].map(bajar))
  const [{ weights }] = await lista.json()
  red.loadFromWeightMap(api.tf.io.decodeWeights(await pesos.arrayBuffer(), weights))
}
