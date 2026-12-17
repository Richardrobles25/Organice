// Bloque B1 · RF-085 · El detector de caras espera estar en una página. En un proceso aparte se le da lo
// poco que usa: lienzos. Se importa antes que todo lo demás.
class Nada {}
Object.assign(globalThis, {
  window: globalThis,
  document: {
    createElement: (tipo: string) => {
      if (tipo !== 'canvas') throw new Error(`Aquí no hay ${tipo}`)
      return new OffscreenCanvas(1, 1)
    },
  },
  HTMLCanvasElement: OffscreenCanvas,
  CanvasRenderingContext2D: OffscreenCanvasRenderingContext2D,
  HTMLImageElement: Nada,
  HTMLVideoElement: Nada,
})
