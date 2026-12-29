# Automatic Checks staging

Use a single isolated API process with CHECKS_STAGING=1 and a separate test database, Redis, OAuth callback, Discord test bot and HTTPS origin. The ordinary API entry point starts retention and session maintenance. Never point staging at production data. Run from the repository root with .venv and node_modules available. Keep the provider disabled.

Offline validation from the repository root

    .venv/bin/python -m unittest discover -s checks
    node checks/staging.test.js

The integration test starts a temporary loopback Express server and mocks Discord, login and parallel session lookup. It runs a real grayscale synthetic crop through the Python worker. It never starts production maintenance jobs.

For device validation invite a consenting test member from Automatic Checks. Check browser permission refusal, link reuse, hidden-tab camera shutdown, withdrawal, glare and rotation, and cross-server access. Use synthetic display data only. Verify no raw crops in logs, recordings or the dashboard. Confirm that starting Hand Cam during a check cannot expose private navigation before authorizing real use.

Staging state is process-local. Invitations expire after 15 minutes, active checks after one hour and submitted findings after 24 hours. A restart loses the queue. Roll back by stopping the isolated instance and unsetting CHECKS_STAGING. Base c5ce2d733fa3696cad04378d4d5dc9a6f99a1809 has no checks routes. No database migration or production restart is required.
