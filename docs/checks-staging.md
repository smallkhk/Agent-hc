# Automatic Checks staging

Use a single isolated API process with CHECKS_STAGING=1 and a separate test database, Redis, OAuth callback, Discord test bot and HTTPS origin. The ordinary API entry point starts retention and session maintenance. Never point staging at production data. Run from the repository root with .venv and node_modules available. Keep the provider disabled.

Offline validation from the repository root

    .venv/bin/python -m unittest discover -s checks
    node checks/staging.test.js

The integration test starts a temporary loopback Express server and mocks Discord, login and parallel session lookup. It runs a real grayscale synthetic crop through the Python worker. It never starts production maintenance jobs.

For device validation invite a consenting test member from Automatic Checks. Check browser permission refusal, link reuse, hidden-tab camera shutdown, withdrawal, glare and rotation, and cross-server access. Use synthetic display data only. Verify no raw crops in logs, recordings or the dashboard. Confirm that starting Hand Cam during a check cannot expose private navigation before authorizing real use.

Staging state is process-local. Invitations expire after 15 minutes, active checks after one hour and submitted findings after 24 hours. A restart loses the queue. Roll back by stopping the isolated instance and unsetting CHECKS_STAGING. Base c5ce2d733fa3696cad04378d4d5dc9a6f99a1809 has no checks routes. No database migration or production restart is required.

## Optional Groq review

Run node checks/groq.test.js with redis-server installed. It uses an isolated Unix socket and simulated HTTP responses. No provider connection is made.

Only after confirming a free organization and its current limits, set GROQ_ENABLED and GROQ_FREE_CONFIRMED to true, with GROQ_API_KEY, GROQ_RPM, GROQ_TPM, GROQ_RPD and GROQ_TPD in the isolated API environment. Use a dedicated project and persistent Redis with REDIS_URL. Unknown limits disable dispatch. The API reserves 4000 tokens per request, up to two requests per rolling minute and 50 per rolling day. These are local safety limits. Billing status and external project usage are not automatically detected. Disable GROQ_ENABLED and restart staging to roll back.

On a local retry at steps 3, 4, 7, 9 or 10 the player may separately frame a single supported public label. Only the thresholded label approved in the second preview can be sent. The response is advisory. Unfamiliar private content goes to human follow-up without cloud transmission. A label cannot establish tab selection, app authenticity or cheating. Test with synthetic data before any real player session.

The VPS preview uses api/preview.js under /checks/ with CHECKS_PREVIEW=1. It reuses the existing login cookie, player search, Discord bot credentials and a SELECT for active sessions. It does not launch the normal API jobs. Use only consenting testers and synthetic screens. Do not start a parallel Hand Cam during testing. For rollback restore /etc/caddy/handcam.before-checks to /etc/caddy/handcam.caddy after checking for subsequent edits, validate and reload Caddy, then stop handcam-checks-preview. Disable the service at rollback and restore the dashboard link from .git/admin.before-checks if no subsequent edits were made.

## Guided camera preview

Run sh scripts/checks-ocr.sh to populate the dedicated preview's ocr directory. The guided service on port 3138 serves /checks/ and handles /checks/api/guided/. The older service on 3137 is retained for already-open legacy player tabs only. The two queues are separate. Rollback by restoring /etc/caddy/handcam.before-guided after inspecting for later edits and reloading Caddy.

The new flow uses local browser OCR and two consecutive page matches. It sends limited tags and timestamps for human review. Tags are client reports, not proof. It does not send images to Groq. Registration comparisons are unavailable. Only English prompts and label matching are supported. Test real devices and glare before release.
