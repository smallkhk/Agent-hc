# v7 experimental two-recording candidate

Offline only. Initialized from recovered v5 (40ac4e576de3d4ae0e20f611648661d5af67a1df). Use the fused MobileNetV3 loader on that branch with this directory's SafeTensors file. Only classifier.3 weights and bias changed. The original four outputs and worker preprocessing are retained.

## Sampling and supervision

At 2 Hz, earlier sections supplied training images and later sections supplied evaluation images. Times below are seconds. Both recordings were previously used for v5. No independent recording or real positive examples were available.

| Recording | Sampled | Train | Evaluate | Excluded | Train window | Evaluation window |
|---|---:|---:|---:|---:|---|---|
| A (UI) | 735 | 40 | 55 | 640 | before 182.5 | from 237.5 |
| B (gameplay) | 1231 | 105 | 29 | 1097 | before 405 | from 465 |

Exclusions in order across both recordings were 318 from temporal gaps and omitted scenes, 65 unavailable screen crops, 1069 spacing skips, 262 similarity rejections and 23 visual exclusions. Retained frames had pairwise 63-bit DCT hash distance above 10 and mean grayscale difference at least 10/255 at 32 by 16. No shared base frames between sets. Visual screening assigned presumed clean labels without independent adjudication. A used worker crops for training. Later A and all B used fixed regions after rotation to include gameplay missed by framing. These are classifier checks, not end-to-end event rates.

Each real frame also supplied one synthetic mod menu and one synthetic ESP example using training.synth.render (seeds 17 train and 83 evaluation). Training used 435 examples, 24 full-batch Adam steps at 0.0001, grouped clean logits and a 0.08 mean squared logit penalty against initialization. Evaluation used 252 examples.

## Worker MenuClassifier scores at 0.8

Counts are frames with either suspicious class reaching threshold.

| Model | Presumed clean | Synthetic menu | Synthetic ESP |
|---|---:|---:|---:|
| v5 | 0/84 | 84/84 | 82/84 |
| v6 | 0/84 | 84/84 | 83/84 |
| v7 | 0/84 | 84/84 | 83/84 |

Reloaded SafeTensors and worker ONNX maximum absolute suspicious-score difference was below 0.000001 on all 252 inputs. These results do not establish generalization or improved real-world detection. Framing, OCR and human review are unchanged.
