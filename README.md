# FINTRACE · Coordinated fraud intelligence

**Gemini Sprints · Finance track · v1.2**
Node.js 22+ · Browser dashboard · Synthetic transactions · Simulated analyst actions

Six accounts can send modest payments to the same recipient in seconds. An amount threshold may miss every payment. FINTRACE shows how the transfers relate, which signals triggered a case, and what an analyst should verify before acting.

On the included synthetic replay, FINTRACE flagged **120 of 150 suspicious transfers**. A ₹12,000 amount rule flagged 58. Each rule also flagged 30 legitimate transfers. [Reproduce the comparison](#reproducible-benchmark).

![FINTRACE live monitor showing six synthetic accounts linked to one recipient through shared devices and a network](docs/screenshots/monitor.png)

## Problem and approach

A shared recipient alone tells an analyst little. Customers often pay the same merchant. FINTRACE looks for stronger evidence by connecting accounts through shared devices and recipient-specific network identifiers in a rolling 120-second window.

A case requires at least three source accounts, qualifying links and **70 heuristic risk points**. Network-only links have additional conditions. Scores cap at 100 and do not represent fraud probabilities. The dashboard shows the contributing rules, linked transfers, score history and graph so an analyst can inspect the alert independently of Gemini.

## Run locally

Use Node.js 22.15 or later and npm. The project has no third-party npm dependencies or build step. From the repository root, create the local configuration if it does not already exist.

```bash
cp -n .env.example .env
chmod 600 .env
npm start
```

Open [the dashboard](http://127.0.0.1:8080). The simulator, detection, review actions, exports and benchmarks run without an API key.

For Gemini, obtain a key from [Google AI Studio](https://aistudio.google.com/apikey), set `GEMINI_API_KEY` in your local `.env` and restart the server. Keep the key out of source files, screenshots and submissions. Only the blank `.env.example` belongs in Git.

## Judge walkthrough

1. In **Live monitor**, inject the legitimate scenario. Wait for all six events. The common merchant alone should produce no case.
2. Inject the coordinated scenario. After the queue empties, pause the stream and select **Open investigation**.
3. Compare the threshold marker with the risk components. Follow the transfers and score updates in **Risk progression**, then select a graph node to inspect its connections.
4. Select **Run Gemini investigation**. Check the evidence citations and benign explanations against the linked transactions.
5. Apply a simulated hold, inspect the ledger, then clear or escalate the case. Check **Audit trail** and export the evidence before refreshing.
6. In **Model evaluation**, run the benchmark and export the result as JSON. Inspect the shared-terminal and isolated-payment scenarios to see where the detector fails.

## Architecture

```mermaid
flowchart LR
  S[Seeded browser simulator] --> W[120-second window]
  W --> D[Connected components and rules]
  D --> C[Case evidence and score history]
  C --> U[Analyst dashboard]
  U -->|Selected case| N[Node.js server]
  N -->|Filtered evidence| G[Gemini API]
  G -->|Investigation| N
  N -->|Report| U
  U --> A[Simulated decisions and audit exports]
  S -->|Ground truth| B[Benchmark]
  D -->|Alerts| B
```

| Component | Responsibility |
| --- | --- |
| [Detection engine](dist/engine.mjs) | Generates traffic, links accounts, records evidence, reopens cases and tracks review decisions. |
| [Dashboard](dist/app.mjs) and [report renderer](dist/report.mjs) | Present the graph, risk timeline and collapsible report. Escape model text before applying supported Markdown formatting. |
| [HTTP server](server.mjs) and [Gemini client](gemini.mjs) | Serve the UI, discover models, validate requests and call Gemini with a server-side key. |
| [Replay suite](dist/benchmark.mjs) | Runs the same deterministic comparison in the browser and CLI. Ground truth is reserved for evaluation. |

See the [architecture notes](ARCHITECTURE.md) for graph construction and case handling.

## Gemini integration

![Investigation FT-001 showing the Gemini summary, simulated analyst actions and the risk score breakdown against the 70-point threshold](docs/screenshots/investigation.png)

The dashboard discovers available models through `GET /api/gemini/models`. An analyst starts generation through `POST /api/gemini/investigate`. The server sends synthetic transaction IDs, amounts, timestamps, account and infrastructure relationships, scored IDs and rule contributions. Simulator truth labels stay out of the model input.

Gemini returns an investigation summary, fraud evidence, alternative explanations, missing evidence and a recommended analyst response. The dashboard records the selected model and measured request duration. The interface and Gemini input use Asia/Kolkata (IST). Evidence exports retain the original UTC transaction timestamps.

The detector opens cases independently. Gemini cannot change a score, place a hold or execute a payment. Verify model claims against the evidence, especially when shared infrastructure could explain the alert.

## Reproducible benchmark

![Model evaluation comparing the network detector and amount rule across 1,650 synthetic transfers, with F1 scores of 80% and 48.7% respectively](docs/screenshots/evaluation.png)

```bash
npm run benchmark
```

Each of 11 scenarios runs independently with five fixed seeds. Each run contains 24 background and six scenario transfers. The aggregate covers **55 runs and 1,650 transfers** including 150 suspicious and 1,500 legitimate examples. The scenario breakdown counts only scenario transfers. The baseline flags individual amounts of ₹12,000 or more.

| Metric | Amount-only baseline | Network detector |
|---|---:|---:|
| TP / FP / TN / FN | 58 / 30 / 1470 / 92 | 120 / 30 / 1470 / 30 |
| Precision | 65.91% | 80.00% |
| Recall | 38.67% | 80.00% |
| F1 | 48.74% | 80.00% |
| False-positive rate | 2.00% | 2.00% |
| Accuracy | 92.61% | 96.36% |
| Mean simulated first-alert delay (true positives) | 0 s | 1.25 s |

Both rules produce 30 false positives, on different transactions. The network detector flags 30 legitimate payments from unclassified shared terminals and misses 30 isolated suspicious payments. The delay measures simulated event time until the first alert for true positives. It excludes processing time and Gemini latency.

## Automated tests

| Command | Coverage |
| --- | --- |
| `npm test` | Detection, window expiry, case actions, evidence filtering, benchmark reproducibility, HTTP routes and public-demo checks. Gemini responses are mocked in server tests. |
| `npm run test:live` | Discovers a model, generates a real report and checks simulated hold and clear. Run in a second terminal with the configured server on port 8080. Uses Gemini quota and prints the report. |

## Deployment guide

The included [Dockerfile](Dockerfile) packages the UI and Node server together. To preview public-demo behavior locally with Docker and a configured `.env`, run the following with port 8080 free.

```bash
docker build -t fintrace .
docker run --rm -p 127.0.0.1:8080:8080 --env-file .env -e HOST=0.0.0.0 -e PORT=8080 -e FINTRACE_PUBLIC_DEMO=1 fintrace
```

### Cloud Run

These instructions are for a future deployment. The example creates a **private** service and can incur charges.

1. Select a billing-enabled Google Cloud project in the authenticated gcloud CLI. Follow the [source deployment prerequisites](https://docs.cloud.google.com/run/docs/deploying-source-code) for APIs and build permissions.
2. Create a dedicated runtime service account named `fintrace-runtime`. Store a demo key as version 1 of `gemini-api-key` in Secret Manager. Grant the runtime account Secret Manager Secret Accessor on that secret and ensure the deployer can use the account. See [Cloud Run secret configuration](https://docs.cloud.google.com/run/docs/configuring/services/secrets).
3. Check `gcloud meta list-files-for-upload` for private files. Review the project, region, service identity and secret version before running the [deployment command](https://docs.cloud.google.com/sdk/gcloud/reference/run/deploy).

```bash
PROJECT_ID="$(gcloud config get-value project)"
gcloud run deploy fintrace --source . --project "$PROJECT_ID" \
  --region asia-south1 --no-allow-unauthenticated \
  --service-account "fintrace-runtime@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-secrets GEMINI_API_KEY=gemini-api-key:1 \
  --set-env-vars FINTRACE_PUBLIC_DEMO=1,FINTRACE_GENERATION_CAP=60 \
  --max-instances=1
```

4. Use authenticated access to check `/api/health`, then verify a full case investigation. A configured key alone does not establish that generation works. Review access separately before sharing a judge URL.

## Limitations

- The scenarios are designed tests with synthetic infrastructure metadata. Their prevalence and measured accuracy cannot predict real banking performance. The amount rule is a simple comparator.
- Session data lives in browser memory. Refreshing clears cases and the audit history. Export anything needed for review first.
- All actions are simulated. There are no bank connections, real funds, durable audit records or built-in user accounts.
- Public-demo mode restricts models to Flash, recomputes scored evidence and limits requests. Its generation counter resets on restart and applies per process. Set provider quotas and monitor costs before granting access. Use synthetic data only.
