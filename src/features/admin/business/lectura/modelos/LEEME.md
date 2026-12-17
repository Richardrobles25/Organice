# Modelos del lector de texto

PaddleOCR (PP-OCRv5, versión para celular), de PaddlePaddle, con licencia Apache 2.0. Se usan sin cambios.

- `encontrar.onnx`: dónde hay texto. https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx
- `leer.onnx`: qué dice (alfabeto latino, con acentos y Ñ). https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx
- `letras.txt`: las letras que conoce `leer.onnx`, en orden, sacadas de su `inference.yml`.

# Modelo para comparar rostros

- `rostro.onnx`: SFace en 8 bits, de OpenCV Zoo, con licencia Apache 2.0, sin cambios. https://huggingface.co/opencv/face_recognition_sface

Se eligió midiendo (16/12/2026) 87 retratos de dominio público de 30 personas, unos degradados como la foto de una credencial, contra los demás: 171 parejas de la misma persona y 5,247 de personas distintas.

| | Reconoce a la misma | Confunde a otra |
|---|---|---|
| Antes (face-api, distancia 0.5) | 131 de 171 | 4 de 5,247 |
| SFace, parecido 0.42 | 157 de 171 | 5 de 5,247 |

Los 14 que faltan son de dos personas: fotos casi de perfil o con muchos años entre una y otra. AuraFace (260 MB) no mejoró el resultado. Falta medir con identificaciones reales.
