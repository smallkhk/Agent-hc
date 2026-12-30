#!/bin/sh
set -eu
deps=$(mktemp -d)
npm install --prefix "$deps" --ignore-scripts --no-audit --no-fund tesseract.js@6.0.1 @tesseract.js-data/eng@1.0.0
mkdir -p ocr
install -m 644 "$deps/node_modules/tesseract.js/dist/tesseract.min.js" "$deps/node_modules/tesseract.js/dist/worker.min.js" "$deps/node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js" "$deps/node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz" ocr/
npm install --prefix "$deps" --ignore-scripts --no-audit --no-fund onnxruntime-web@1.20.1
mkdir -p ort
for file in ort.wasm.min.js ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm; do
  install -m 644 "$deps/node_modules/onnxruntime-web/dist/$file" ort/
done
