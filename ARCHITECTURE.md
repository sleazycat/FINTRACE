# FINTRACE | Architecture overview

**Problem:** Individually ordinary-looking transfers may belong to a coordinated fraud network. FINTRACE is a synthetic prototype designed to surface suspicious relationships that a simple transaction-amount check can miss.

```mermaid
flowchart LR
 A[Seeded synthetic events] --> B[120s rolling window]
 B --> C[Device and recipient-scoped network links]
 C --> D[Connected components and risk rules]
 D --> E[Case with scored evidence and transaction history]
 E --> F[Analyst dashboard and graph]
 F --> G[Same-origin Node server]
 G --> H[Google Gemini API]
 H --> F
 F --> I[Explicit simulated hold / escalate / clear]
 I --> J[Session audit trail and export]
 A --> K[Reserved synthetic ground truth]
 D --> L[Evaluation]
 K --> L
```

## Detection
- Unclassified shared devices connect source accounts across recipients. Unclassified network links are recipient-scoped to avoid using shared network IDs alone as global edges. Managed shared infrastructure is excluded from suspicious identifier links.
- Union-find builds connected components, including transitive relationships. The scoring rule evaluates account count, device and network links, timing and amount similarity. At least three separate source accounts, qualifying links and a risk score of 70 or more are required; IP-only candidates have stricter conditions. Scores cap at 100.
- Case IDs, exact evidence and audit entries track analyst review. New evidence can reopen a case. Previously detected events preserve initial alert time.
- Gemini receives filtered synthetic evidence: scored transaction IDs, amounts, times, relationships and rule contributions. The backend stores the API key server-side and in public mode recomputes risk evidence from the submitted scored window. The model returns explanation, plausible alternatives and a review recommendation. It cannot execute any banking operation.

## Validation
Independent replay: 55 runs, 1,650 synthetic events, network F1 0.80 vs amount-only 0.4874. Network recall 80%, precision 80%, FPR 2%. The suite includes false positives and known missed isolated events. This is a designed evaluation; no claim against commercial platforms or real bank populations.

## Deployment
Node 22, zero npm package dependencies, static UI and backend packaged in one container. Browser-session state is transient. Public demo uses bounded requests and Flash model discovery; production would require authenticated users, verified device inventory, persistent storage and monitoring, privacy/security review, realistic evaluation and durable quota controls.
