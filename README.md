# Orchas

Graph-first agent orchestration, built with SvelteKit and persistent server-side PGlite.

## Start locally or in GitHub Codespaces

Node.js 22+ required.

    npm install
    npm run dev

Open port 5173. For a Codespaces forwarded HTTPS URL, set ORIGIN to the actual forwarded origin when running the production server; Vite development uses the incoming URL. Initial login: admin / admin. Change this bootstrap password in Settings before workspace mutations. Set ORCHAS_ADMIN_PASSWORD before first start to override it.

    npm test
    npm run build
    npm start

Production: set ORIGIN to your external HTTPS origin, use a persistent volume for ORCHAS_DATA_DIR (default ./data), and keep only one application process per database directory. Back up the database directory and vault.key together while the app is stopped. Never expose the bootstrap password to a public deployment.

## Account recovery

New accounts receive a one-time-displayed high-entropy recovery code; save it securely. The code retrieves the username or resets the password. Reset rotates the code and revokes old sessions. Admin obtains a recovery code by changing the bootstrap password. Email is an account identifier, not an SMTP recovery service. Loss of both password and code requires operator intervention.

## Models and workflows

Attach OpenAI, Anthropic, Gemini, Hugging Face or an operator-configured OpenAI-compatible endpoint to individual agents. Enter an actual provider model ID and API key. Keys are encrypted with the server vault key and never returned to the browser. Custom endpoint is configured only through ORCHAS_CUSTOM_ENDPOINT (full chat completions URL).

Workflows run agents sequentially, passing each response to the next agent, and persist intermediate results. Graph links describe agent relationships; they do not implicitly execute agents. Runs execute in the request process; interrupted runs are marked interrupted on restart. No durable background scheduler, tool execution or email delivery in this initial implementation.

## Storage and security

All account objects are scoped by authenticated user ID. Sessions are hashed and stored in PGlite. Passwords use salted scrypt. API credentials use AES-256-GCM. Default password must be changed before workspace mutations. Production deployment still requires security review, HTTPS, backups and rate-limit hardening.

## Orchestration enhancements

Workflows support sequential execution and bounded parallel fan-out (four concurrent requests per run). Parallel outputs are retained separately in configured agent order; partial success is explicitly recorded. Existing databases receive additive mode columns on startup. The graph displays sequential workflow edges only; parallel groups are visible in the workflow builder. Search and provider filters do not change persistent graph data. Auto layout persists a four-column grid. Agent duplication copies configuration but excludes credentials, conversations and links. Model testing uses the saved configuration and consumes a real provider request. Chat clearing is permanent. All actions remain user scoped. These changes have not yet passed CI.
