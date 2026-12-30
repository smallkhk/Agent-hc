# Automatic Checks • 22-page staging candidate

This is a private staging worktree. Do not switch public traffic yet. The live camera application and gameplay models are separate.

## Local scorer
Run sh scripts/checks-ocr.sh in an isolated staging checkout, then use the dedicated api/preview.js service and isolated credentials. The static runtime serves /ort and /ocr locally. Do not commit generated dependencies. Keep GROQ_ENABLED off unless a verified free organization, quotas, and Redis are available. This flow has no Gemini route. Only separately approved single labels go to Groq. A response never authorizes advancement or a penalty.

checks/build_landmarks.py without arguments constructs web/landmarks.onnx from the original checks/pages.onnx projections plus hand-set scores. No fitting was done on the VPS. Tesseract runs in the phone browser. Page gates require multiple cues or structured visual patterns. Expected order is checked after classification. Results are untrusted client observations. A 3-match gate, motion filtering and bounded retry logic precede advancement. Unclear pages are marked incomplete. The camera stops before the Hidden Apps and launch/authentication transitions. Pause manually before any other login or authentication. Date checking currently only targets today and an explicit current-device label. The local UID comparison needs a trusted registration reference on the device, which is not provisioned by this update. No raw identifier is submitted.

## Dataset and evaluation
Use the private redacted bundle. Read its manifest, source notes and metrics before reuse. Development screenshots are not an independent benchmark. Redaction is intentionally destructive. Hold out whole independent device and session groups. Never assign separate frames from a single recording to both training and test. Include neighboring UI negatives and unknowns. Do not capture authentication. Require documented consent and review redaction before exporting numeric features.

Offline training only on the separate cloud trainer. Use the same pages, feature order and vector() in web/landmarks.js to produce JSONL with features, label, session, source (second_camera), split (train or test), consent and redacted. Call python checks/build_landmarks.py camera.jsonl from repository root. It checks for complete training coverage and a separate test session. It writes checks/candidate.onnx and does not replace the baseline. Keep test rows out of tuning and measure per-session page errors and field failures on the held-out clips before promotion. The development data alone does not qualify.

For offline audit, checks/audit_landmarks.mjs accepts RapidOCR rows with text, blocks, label metadata and a directory of 1024x768 RGBA buffers named IMAGE.png.rgba. Redirect stdout to features.jsonl and run python checks/report_landmarks.py DATA_DIR. Do not keep OCR transcripts in the dataset. This is a single-frame proxy, not the full browser camera path. Use the separately supplied per-frame and per-page reports.

## Rollback
No database changes. Discard the isolated preview or revert to f73bf3c and its previous assets as a unit. Never mix old camera JS with the new API step order. Keep the live route on the previous version until validation is complete.
