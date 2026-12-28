# v8 handcam classifier candidate

Offline draft. No service changes. Based on the v7 SafeTensors weights from 6c9261b19f53eac6be34bd65c00247975edfc51a. Use the folded MobileNetV3 architecture documented at 40ac4e576de3d4ae0e20f611648661d5af67a1df and load menu_classifier.safetensors. Only classifier.3 changed. Worker labels and preprocessing are unchanged.

## Input and exclusions

Nine user-confirmed clean handcam recordings. One non-handcam clip excluded and one identical attachment counted only once. Only camera views of physical devices were used. Direct gameplay and face panels were removed. We manually calibrated perspective windows, including partial screen views when the full tablet was unavailable. This offline preparation does not fix the automatic tracker. No raw media or identifying data are included.

| Recording | 2 Hz samples after trimming | Training frames |
|---|---:|---:|
| A | 69 | 35 |
| B | 116 | 58 |
| C | 83 | 33 |
| D | 222 | 99 |
| E | 72 | 36 |
| F | 112 | 54 |
| G | 114 | 53 |
| H | 158 | 46 |
| I | 508 | 205 |
| Total | 1454 | 619 |

835 samples excluded by window selection, spacing to one frame per second, similarity filtering and visual rejection. Similarity rejection used 63-bit DCT distance at most 10 or 32×16 grayscale mean absolute difference below 10. No real cheat labels. Added 310 synthetic mod menus and 309 synthetic ESP overlays to the selected clean views, plus 120 procedurally drawn control layouts with one clean and two synthetic versions each. Total 1598 training examples. Overlay rendering used training.synth with seeds 909 and 17. Control backgrounds used seed 801.

## Method

Frozen backbone. Adam, 40 full-batch steps, learning rate 0.00018. Grouped clean logits with logsumexp. Main cross-entropy weights 1/1/1.4 for clean/menu/ESP with mean squared logit penalty 0.04 against v7. Additional procedural loss weighted 0.55 with class weights 1/1/2. ONNX and reloaded SafeTensors agreed within 0.000003 on suspicious scores across 619 real crops.

## Interpretation

Seven validation folds. A/B/C share a layout and were withheld together. Each remaining recording was withheld in turn, including all its synthetic derivatives. Cross-validation predictions come from temporary fits. The saved model uses all nine recordings. These were new to this fine-tuning workflow but previously inspected for diagnosis, so results are exploratory. Related recordings may share content. No independent real cheat recording was available. No performance claim applies to uncalibrated streams. Human review remains necessary.

## Results at threshold 0.8

| Calibrated handcam checks | v5 | v7 | v8 cross-validation | v8 fitted |
|---|---:|---:|---:|---:|
| Clean frames flagged / 619 | 71 | 76 | 15 | 11 |
| False review events across 1365 samples | 27 | 28 | 8 | 6 |
| Synthetic menu hits / 310 | 310 | 310 | 310 | 310 |
| Synthetic ESP hits / 309 | 309 | 309 | 309 | 308 |

The replay used 2 Hz time order and the worker's two-of-three MenuRule, reset between recordings and gaps. The 1365 inputs include adjacent frames dropped for training. All eight cross-validation events occurred on H and I, four each. No automatic screen gate, OCR or framing events were included. On F at 23 seconds the earlier tracker selected a narrow region covering approximately 27% of a manually outlined screen and rotated it 90 degrees. A first-frame manual calibration covered approximately 94% and removed that event even with v5. Do not attribute that correction to training.

| Additional checks | v5 | v7 | v8 fitted |
|---|---:|---:|---:|
| Procedural controls flagged / 100 | 15 | 20 | 1 |
| Procedural menu hits / 100 | 99 | 99 | 99 |
| Procedural ESP hits / 100 | 88 | 92 | 84 |
| Earlier project clean crops flagged / 84 | 0 | 0 | 0 |
| Earlier project synthetic menu hits / 84 | 84 | 84 | 84 |
| Earlier project synthetic ESP hits / 84 | 82 | 83 | 82 |

Procedural checks used new random backgrounds (seed 21114) and overlay seed 804. Earlier project recordings were previously seen during baseline development. Fewer false reviews came with reduced sensitivity on synthetic ESP stress tests. Keep this draft offline pending independent validation.
