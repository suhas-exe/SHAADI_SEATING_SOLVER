# Architecture

**Product:** Shaadi Seating Solver · **Last updated:** 17 Dec 2026 · **Owner:** lane A (Prateek)
Diagrams are Mermaid; they render on GitHub and in the VS Code Markdown preview.

---

## 1. Overview

A serverless web app in one AWS account, region **ap-southeast-2 (Sydney)**:

- **Amplify Hosting** serves the React single-page app, built from `main` and uploaded by `infra/deploy-frontend.ps1`.
- **API Gateway HTTP API** is the single entry point, with CORS for the Amplify URL and `http://localhost:5173`.
- **Step Functions Express** (started with `StartSyncExecution`) runs the seating workflow, **Validate → Solve → CheckRules → SavePlan**, where each step is a Python 3.12 Lambda.
- Simple reads (`/plan`, `/explain`, `/seat`) and `/lock` go straight to a Lambda.
- **DynamoDB** stores weddings and versioned plans; **S3** stores uploads and exports.
- A regex parser (P2, `/parse-rule`) turns a sentence into a rule. Bedrock is not used (ADR-008).

## 2. System context

```mermaid
flowchart LR
    planner([Planner<br/>couple, parent or wedding planner])
    coord([Family coordinator])
    guest([Guest on a phone])
    sys[Shaadi Seating Solver]

    planner -- "import guests, solve, RSVP, lock, export" --> sys
    coord -- "explain seats, plain-language rules" --> sys
    guest -- "scan QR, search name" --> sys
```

## 3. Containers and AWS services

A cleaner picture of the same thing, for the README and the submission: [`img/architecture.png`](img/architecture.png) (source [`img/architecture.mmd`](img/architecture.mmd)).

```mermaid
flowchart LR
    subgraph Client
        spa["React SPA<br/>Vite + TS, SVG hall map"]
    end

    subgraph AWS["AWS account, ap-southeast-2"]
        amp["Amplify Hosting<br/>manual deploy"]
        api["API Gateway<br/>HTTP API + CORS"]

        subgraph SFN["Step Functions Express, sync"]
            v[Validate λ] --> s[Solve λ] --> c[CheckRules λ] --> sp[SavePlan λ]
        end

        cw[create_wedding λ]
        gp[get_plan λ]
        gw[get_wedding λ]
        ex[explain λ]
        st[seat λ]
        lk[lock λ]
        pr["parse_rule λ<br/>P2, regex only"]

        wed[("DynamoDB<br/>Weddings")]
        plans[("DynamoDB<br/>Plans")]
        s3[("S3 bucket<br/>uploads, exports")]
        logs[CloudWatch Logs]
    end

    spa -- "static files" --- amp
    spa -- "HTTPS, VITE_API_URL" --> api
    api -- "POST /weddings" --> cw
    api -- "POST /solve, POST /rsvp<br/>StartSyncExecution" --> v
    api -- "GET /plan" --> gp
    api -- "GET /weddings/id" --> gw
    api -- "GET /explain" --> ex
    api -- "GET /seat" --> st
    api -- "POST /lock" --> lk
    api -- "POST /parse-rule" --> pr

    cw --> wed
    cw --> s3
    v --> wed
    v --> plans
    s --> wed
    s --> plans
    c --> wed
    sp --> plans
    sp --> wed
    sp --> s3
    gp --> plans
    gw --> wed
    ex --> wed
    ex --> plans
    st --> wed
    st --> plans
    lk --> wed
    lk --> plans
    pr --> wed
    SFN --> logs
```

`GET /weddings/{weddingId}` is agreed ([contract OQ-3](contract.md#9-open-questions)).

| Component | Owner | Tech | Notes |
|---|---|---|---|
| SPA | C | React + Vite + TS | Mocks behind `VITE_USE_MOCKS`; `?demo=offline` |
| Amplify app | A | Amplify Hosting | `amplify.yml`, env vars, SPA rewrite |
| HTTP API | A | API Gateway v2 | Routes in [`contract.md` §3](contract.md#3-api-contract) |
| State machine | A | Step Functions Express | Sync, logs at ERROR level |
| Lambda handlers | A | Python 3.12, 1024 MB, 29 s | Thin wrappers around `solver.api` |
| Solver package | B | Pure Python stdlib | Shipped inside each Lambda zip |
| Data | B | CSV + JSON | Sample wedding, 3 halls, demo late family |

## 4. Step Functions state machine

```mermaid
flowchart TD
    start([StartSyncExecution<br/>input = request body]) --> V[Validate]
    V -->|ok| S[Solve]
    S --> C[CheckRules]
    C --> P[SavePlan]
    P --> done([Succeed<br/>output = plan JSON])
    V -. error .-> F([Fail<br/>error + cause])
    S -. error .-> F
    C -. error .-> F
    P -. error .-> F
```

- **Mode:** `/solve` sends `{weddingId}`; `/rsvp` sends `{weddingId, guests}`. Validate sets `mode = "rsvp"` when `guests` is present, so both routes share one state machine and its input is just `$request.body`.
- **State payloads stay small** (the Step Functions limit is 256 KB). States pass `{weddingId, mode, hallId, newGuests?, plan?}` and each Lambda reads the full guest list from DynamoDB itself.
- **Errors:** each Task has `Catch: States.ALL → Fail` with `ErrorPath`/`CausePath` from the caught error. The sync response then has `status: "FAILED"` and the Lambda's message inside `cause`; the frontend client turns that into a plain error ([`TRD.md` §4.3](TRD.md#43-api-client)).
- **Retries:** Lambda service errors (`Lambda.ServiceException`, `Lambda.TooManyRequestsException`) retry twice with backoff; solver errors do not retry.
- **Logging:** CloudWatch log group, level `ERROR`, `IncludeExecutionData: false`.

Definition sketch (`infra/statemachine.asl.json`):

```json
{
  "StartAt": "Validate",
  "States": {
    "Validate":   {"Type": "Task", "Resource": "arn:aws:states:::lambda:invoke",
                   "Parameters": {"FunctionName": "${ValidateFn}", "Payload.$": "$"},
                   "OutputPath": "$.Payload", "Next": "Solve",
                   "Catch": [{"ErrorEquals": ["States.ALL"], "ResultPath": "$.err", "Next": "Failed"}]},
    "Solve":      {"Type": "Task", "...": "same pattern", "Next": "CheckRules"},
    "CheckRules": {"Type": "Task", "...": "same pattern", "Next": "SavePlan"},
    "SavePlan":   {"Type": "Task", "...": "same pattern", "End": true},
    "Failed":     {"Type": "Fail", "ErrorPath": "$.err.Error", "CausePath": "$.err.Cause"}
  }
}
```

## 5. Request flows

### 5.1 Create a wedding (upload or sample)

```mermaid
sequenceDiagram
    actor P as Planner
    participant UI as React SPA
    participant API as HTTP API
    participant CW as create_wedding λ
    participant DDB as DynamoDB Weddings
    participant S3 as S3

    P->>UI: Upload CSV or click Load sample wedding, pick hall
    UI->>UI: PapaParse, strip BOM, check header
    UI->>API: POST /weddings with hallId and guests, or sample true
    API->>CW: proxy event
    CW->>CW: normalise rows, collect row errors and warnings
    alt row errors
        CW-->>UI: 400 with error and detail per row
    else valid
        CW->>DDB: PutItem wedding with guestsJson
        CW->>S3: PutObject uploads/weddingId.json
        CW-->>UI: 200 with weddingId
        UI->>UI: navigate to /w/weddingId
    end
```

### 5.2 Solve

```mermaid
sequenceDiagram
    participant UI as React SPA
    participant API as HTTP API
    participant SF as Step Functions Express
    participant L as Lambdas
    participant DDB as DynamoDB

    UI->>API: POST /solve with weddingId
    API->>SF: StartSyncExecution, input is the body
    SF->>L: Validate
    L->>DDB: get wedding and latest plan
    SF->>L: Solve
    L->>L: precheck, greedy, anneal up to 8 s, restarts up to 3
    SF->>L: CheckRules
    L->>L: full rescore, add conflicts if hard breaks remain
    SF->>L: SavePlan
    L->>DDB: PutItem Plans version n+1, conditional
    SF-->>API: status SUCCEEDED, output is the plan JSON as a string
    API-->>UI: 200 sync execution result
    UI->>UI: parse output, colour tables, show score card
```

### 5.3 Late RSVP

```mermaid
sequenceDiagram
    participant UI as React SPA
    participant API as HTTP API
    participant SF as Step Functions Express
    participant L as Lambdas
    participant DDB as DynamoDB

    UI->>API: POST /rsvp with weddingId and new family
    API->>SF: StartSyncExecution
    SF->>L: Validate, mode rsvp
    SF->>L: Solve, empty seats first, then at most 5 moves
    SF->>L: CheckRules
    SF->>L: SavePlan
    L->>DDB: TransactWrite new plan version and appended guests
    SF-->>UI: plan JSON with moved list
    UI->>UI: banner X guests moved, highlight moved guests
```

### 5.4 Explain and find your seat

```mermaid
sequenceDiagram
    actor P as Planner
    actor G as Guest
    participant UI as React SPA
    participant API as HTTP API
    participant EX as explain λ
    participant ST as seat λ
    participant DDB as DynamoDB

    P->>UI: click a guest
    UI->>API: GET /explain/weddingId/guestId
    API->>EX: proxy event
    EX->>DDB: wedding and latest plan
    EX-->>UI: guestId, tableId, reasons
    G->>UI: scan QR, open /seat/weddingId, type name
    UI->>API: GET /seat/weddingId with name query
    API->>ST: proxy event
    ST->>DDB: wedding and latest plan
    ST-->>UI: list of name and tableId, at most 10
    UI->>UI: highlight the table on the map
```

## 6. Data model

```mermaid
erDiagram
    WEDDINGS ||--o{ PLANS : "has versions"
    WEDDINGS {
        string weddingId PK
        string hallId
        string guestsJson "normalised guests as a JSON string"
        int guestCount
        string source "sample or csv"
        string warningsJson
        string createdAt
    }
    PLANS {
        string weddingId PK
        int version PK "sort key"
        string planJson "plan JSON as a string"
        string reason "solve, rsvp or lock"
        string createdAt
    }
```

Hall templates are not stored in DynamoDB: they ship with the Lambda (`handlers/_data/halls/`) and with the frontend (`src/halls/`), both copied from `data/halls/`.

## 7. Deployment view

```mermaid
flowchart LR
    dev["Developer laptops<br/>Windows, PowerShell"] -- "git push, PR to main" --> gh[GitHub repo]
    dev -- "infra/deploy-frontend.ps1<br/>build, zip, upload" --> amp["Amplify Hosting<br/>manual deploy, no Git connection"]
    amp --> site["https://main.d22u2xny2qmsek.amplifyapp.com"]
    dev -- "infra/build.ps1, sam deploy" --> cfn["CloudFormation stack<br/>shaadi-seating, ap-southeast-2"]
    cfn --> res["HTTP API, Step Functions, Lambdas,<br/>DynamoDB, S3, log groups"]
    site -- "VITE_API_URL" --> res
```

- **Frontend** is deployed by lane A from `main` with `.\infra\deploy-frontend.ps1`: `npm ci`, build with `VITE_API_URL`, zip `dist` with forward-slash paths, upload to Amplify and wait for the job. A merge alone does not redeploy. The Amplify app has no Git connection because connecting it needs repo admin rights (runbook §5).
- **Backend** deploys manually by lane A with SAM from a laptop. Fallback: `aws cloudformation package/deploy`, or console-created Lambdas for the demo.
- One stack, one account (Prateek's). Suhas and Jenny are invited as team members in AWS Settings if they need console access; only Prateek deploys.

## 8. Security and IAM

| Principal | Permissions (SAM policy templates) |
|---|---|
| `create_wedding` λ | `DynamoDBCrudPolicy` on Weddings; `S3CrudPolicy` on the bucket |
| `validate`, `solve`, `check_rules` λ | `DynamoDBReadPolicy` on Weddings and Plans |
| `save_plan` λ | `DynamoDBCrudPolicy` on Weddings and Plans; `S3CrudPolicy` on the bucket |
| `get_plan`, `get_wedding`, `explain`, `seat` λ | `DynamoDBReadPolicy` on the tables they read |
| `lock` λ | `DynamoDBCrudPolicy` on Plans; `DynamoDBReadPolicy` on Weddings |
| `parse_rule` λ (P2) | Read Weddings only (regex parser, no Bedrock) |
| State machine role | `LambdaInvokePolicy` on the 4 step functions; CloudWatch Logs delivery |
| HTTP API integration role | `StepFunctionsExecutionPolicy` (`states:StartSyncExecution`) on the state machine |

Further controls:
- No auth (out of scope). Wedding ids are random (`secrets.token_hex`), so they can't be guessed.
- `/seat` returns names and table ids only, at least 2 characters per query, at most 10 results.
- CORS allows only the Amplify origin and `http://localhost:5173`.
- HTTP API default stage throttling: **PROPOSED** burst 20, rate 10 req/s ([OQ-9](contract.md#9-open-questions)).
- The S3 bucket blocks all public access and uses SSE-S3 encryption. No secrets in the repo.

## 9. Fallback architecture

The design has three switches, each a pre-agreed retreat from section 8 of the abstract:

```mermaid
flowchart LR
    ui[React SPA] -->|normal| api[HTTP API]
    api -->|normal| sfn[Step Functions Express]
    api -.->|"8.3 fallback, StartSyncExecution not working within 1 hour"| solve[solve λ<br/>validate + solve + check + save inline]
    ui -.->|"8.10 fallback, backend down while recording"| off["?demo=offline<br/>bundled offline_plan.json"]
    ui -.->|"8.11, before Fri 9 PM"| mocks["VITE_USE_MOCKS=true<br/>src/mocks/*.json"]
```

| Switch | Trigger | Change | Contract impact |
|---|---|---|---|
| Direct-Lambda solve | Step Functions integration not working within about 1 hour | Point `POST /solve` and `POST /rsvp` at the `solve` Lambda (fallback mode runs all 4 steps inline). Keep the state machine in the template for the architecture story | None: the client handles both response shapes |
| Mocks | Backend not ready yet | `VITE_USE_MOCKS=true` | None: mocks follow the contract |
| Offline demo | Backend down during recording | `?demo=offline` | None |

## 10. Repository layout and lanes

| Path | Lane | Contents |
|---|---|---|
| `infra/`, `amplify.yml`, root config, `docs/` | A (Prateek) | SAM template, ASL, build script, docs, contract |
| `backend/handlers/` | A (Prateek) | Lambda handlers |
| `backend/solver/`, `scripts/`, `data/` | B (Suhas) | Solver, tests, sample generator, halls |
| `frontend/` | C (Jenny) | React app and mocks |

## 11. Architecture decisions

Key decisions and their trade-offs are in [`DECISIONS.md`](DECISIONS.md).
