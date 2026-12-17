# Modelos del lector de texto

PaddleOCR (PP-OCRv5, versión para celular), de PaddlePaddle, con licencia Apache 2.0. Se usan sin cambios.

- `encontrar.onnx`: dónde hay texto. https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx
- `leer.onnx`: qué dice (alfabeto latino, con acentos y Ñ). https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx
- `letras.txt`: las letras que conoce `leer.onnx`, en orden, sacadas de su `inference.yml`.
