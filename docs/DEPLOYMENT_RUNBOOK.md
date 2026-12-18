# Deployment Runbook

**Owner:** Prateek (lane A) · **Others:** read sections 1, 3 and 9 · **Last updated:** 17 Dec 2026
**Account:** Prateek's only · **Region:** `ap-southeast-2` everywhere · **Stack:** `shaadi-seating`

All commands are **Windows PowerShell**. Where bash differs, it's noted. Never paste AWS keys into an AI chat or commit them.

---

## 1. Order of operations

| # | When | Step | Section |
|---|---|---|---|
| 1 | Thu, before any code | AWS Builder Center student verification (all 3 people) | 2.1 |
| 2 | Thu | $5 budget alert | 2.2 |
| 3 | Thu | IAM users for Suhas and Jenny | 2.3 |
| 4 | Thu | Local tools on each laptop | 3 |
| 5 | Thu | Amplify "hello" page live → note the Amplify URL | 5 |
| 6 | Fri morning | SAM skeleton deployed (handlers return mock data) | 4 |
| 7 | Fri 2 PM | Solver inside the `solve` Lambda; `POST /solve` returns a real plan | 6 |
| 8 | Fri afternoon | Step Functions Express wired (or the 8.3 fallback after 1 hour) | 4.5 |
| 9 | Fri 9 PM | `VITE_API_URL` set in Amplify + redeploy; mocks off | 5.3 |
| 10 | Sun, before recording | Pre-warm | 7 |
| 11 | After judging | Teardown | 10 |

---

## 2. AWS account setup (day 1)

### 2.1 Student verification
Each person completes AWS Builder Center student verification **before writing code**. It's mandatory for prize eligibility.

### 2.2 Budget alert
Console → **Billing and Cost Management → Budgets → Create budget → Monthly cost budget**, amount **$5**, alerts at 50% and 100% of actual cost to Prateek's email. Also turn on **Free Tier usage alerts** in Billing preferences.

### 2.3 IAM users for teammates
Console → IAM → **User groups → Create group** `shaadi-team` with `ReadOnlyAccess` and `CloudWatchLogsReadOnlyAccess`. Create users `suhas` and `jenny` with console access and **MFA**, add them to the group. Only Prateek deploys. If someone must deploy, give them temporary access keys and delete the keys after the hackathon.

### 2.4 CLI credentials
```powershell
aws configure set region ap-southeast-2
aws login               # browser sign-in; no access keys (new AWS experience, ADR-011)
aws sts get-caller-identity   # check: right account?
```
Never commit `~/.aws/` or `.env*` files.

---

## 3. Local tools (every laptop)

| Tool | Install (PowerShell) | Check |
|---|---|---|
| Git | `winget install Git.Git` | `git --version` |
| Python 3.12 | `winget install Python.Python.3.12` | `py -3.12 --version` |
| Node 20 LTS | `winget install CoreyButler.NVMforWindows`, then `nvm install 20; nvm use 20` | `node -v` → v20.x |
| AWS CLI v2 | `winget install Amazon.AWSCLI` | `aws --version` |
| AWS SAM CLI (lane A) | `winget install Amazon.SAM-CLI` (or the MSI), then **restart the terminal** | `sam --version` |
| Python dev tools | `py -3.12 -m pip install black ruff pytest` | `ruff --version` |

> **Node version note:** the abstract fixes Node 20. Node 20 reached end-of-life in April 2026. If Vite or Amplify refuse it, switch **both** local and Amplify to Node 22 LTS. What matters is that they match.

> **Line endings:** `.gitattributes` with `* text=auto eol=lf` must be committed before other files. If it's added later, run `git add --renormalize .`.

Python virtual environment (optional, solver work):
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1        # bash: source .venv/Scripts/activate
```
If activation is blocked: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

---

## 4. Backend: SAM

### 4.1 Template outline (`infra/template.yaml`)

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Transform: AWS::Serverless-2016-10-31
Parameters:
  AmplifyOrigin: {Type: String, Default: "http://localhost:5173"}
Globals:
  Function:
    Runtime: python3.12          # 8.1: use python3.11 if that's what is installed
    MemorySize: 1024
    Timeout: 29                  # default is 3 s (8.4)
    CodeUri: ../backend/
    Environment:
      Variables:
        WEDDINGS_TABLE: !Ref WeddingsTable
        PLANS_TABLE: !Ref PlansTable
        BUCKET: !Ref FilesBucket
        ALLOWED_ORIGIN: !Ref AmplifyOrigin
        SOLVER_TIME_LIMIT_S: "8"
        SOLVER_MAX_STEPS: "20000"
Resources:
  HttpApi:
    Type: AWS::Serverless::HttpApi
    Properties:
      CorsConfiguration:
        AllowOrigins: [!Ref AmplifyOrigin, "http://localhost:5173"]
        AllowMethods: [GET, POST, OPTIONS]
        AllowHeaders: [content-type]
      DefaultRouteSettings: {ThrottlingBurstLimit: 20, ThrottlingRateLimit: 10}
  WeddingsTable:        # AWS::DynamoDB::Table, PAY_PER_REQUEST, PK weddingId (S)
  PlansTable:           # AWS::DynamoDB::Table, PAY_PER_REQUEST, PK weddingId (S), SK version (N)
  FilesBucket:          # AWS::S3::Bucket, block all public access, SSE-S3
  CreateWeddingFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: handlers.create_wedding.handler
      Policies:
        - DynamoDBCrudPolicy: {TableName: !Ref WeddingsTable}
        - S3CrudPolicy: {BucketName: !Ref FilesBucket}
      Events:
        Api: {Type: HttpApi, Properties: {ApiId: !Ref HttpApi, Path: /weddings, Method: POST}}
  # Same pattern: GetPlanFunction (GET /plan/{weddingId}), GetWeddingFunction (GET /weddings/{weddingId}),
  # ExplainFunction (GET /explain/{weddingId}/{guestId}), SeatFunction (GET /seat/{weddingId}),
  # LockFunction (POST /lock), ParseRuleFunction (POST /parse-rule, P2)
  # Step functions with no Events: ValidateFunction, SolveFunction, CheckRulesFunction, SavePlanFunction
  SeatingStateMachine:
    Type: AWS::Serverless::StateMachine
    Properties:
      Type: EXPRESS
      DefinitionUri: statemachine.asl.json
      DefinitionSubstitutions:
        ValidateFn: !GetAtt ValidateFunction.Arn
        SolveFn: !GetAtt SolveFunction.Arn
        CheckRulesFn: !GetAtt CheckRulesFunction.Arn
        SavePlanFn: !GetAtt SavePlanFunction.Arn
      Logging:
        Level: ERROR
        IncludeExecutionData: false
        Destinations: [{CloudWatchLogsLogGroup: {LogGroupArn: !GetAtt StateMachineLogs.Arn}}]
      Policies:
        - LambdaInvokePolicy: {FunctionName: !Ref ValidateFunction}
        # ... one per step function, plus the CloudWatch Logs delivery actions
        #     (logs:CreateLogDelivery, GetLogDelivery, UpdateLogDelivery, DeleteLogDelivery,
        #      ListLogDeliveries, PutResourcePolicy, DescribeResourcePolicies, DescribeLogGroups)
  ApiToSfnRole:         # IAM role assumable by apigateway.amazonaws.com with states:StartSyncExecution on the state machine
  SolveIntegration:
    Type: AWS::ApiGatewayV2::Integration
    Properties:
      ApiId: !Ref HttpApi
      IntegrationType: AWS_PROXY
      IntegrationSubtype: StepFunctions-StartSyncExecution
      CredentialsArn: !GetAtt ApiToSfnRole.Arn
      RequestParameters:
        StateMachineArn: !Ref SeatingStateMachine
        Input: $request.body
      PayloadFormatVersion: "1.0"
  SolveRoute:
    Type: AWS::ApiGatewayV2::Route
    Properties: {ApiId: !Ref HttpApi, RouteKey: "POST /solve", Target: !Sub "integrations/${SolveIntegration}"}
  RsvpRoute:
    Type: AWS::ApiGatewayV2::Route
    Properties: {ApiId: !Ref HttpApi, RouteKey: "POST /rsvp", Target: !Sub "integrations/${SolveIntegration}"}
Outputs:
  ApiUrl: {Value: !Sub "https://${HttpApi}.execute-api.${AWS::Region}.amazonaws.com"}
  BucketName: {Value: !Ref FilesBucket}
  StateMachineArn: {Value: !Ref SeatingStateMachine}
```

### 4.2 Build

`infra/build.ps1` copies the data the Lambdas need, then builds **without containers** (8.1):

```powershell
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force backend\handlers\_data\halls | Out-Null
Copy-Item data\sample_wedding.csv backend\handlers\_data\
Copy-Item data\halls\*.json backend\handlers\_data\halls\
sam build -t infra\template.yaml        # never --use-container
```
Run it from the repo root: `.\infra\build.ps1`. SAM may warn that `requirements.txt` is missing. That's expected: the solver has no dependencies and `boto3` is in the Lambda runtime.

### 4.3 First deploy

```powershell
sam deploy --guided
```
Answers: stack name `shaadi-seating`; region `ap-southeast-2`; parameter `AmplifyOrigin` = the Amplify URL from Thursday (e.g. `https://main.d1abc.amplifyapp.com`, no trailing slash); confirm changes `Y`; allow SAM to create IAM roles `Y`; "may not have authorization defined" `Y` for each function (there's no auth, by design); save to `samconfig.toml` `Y`.

`samconfig.toml` holds no secrets by default and can be committed. Check it before committing.

### 4.4 Later deploys and outputs

```powershell
.\infra\build.ps1; if ($?) { sam deploy }
aws cloudformation describe-stacks --stack-name shaadi-seating --region ap-southeast-2 `
  --query "Stacks[0].Outputs" --output table
```
(bash: use `&&` instead of `; if ($?) {}`, and `\` instead of the backtick for line continuation.)

### 4.5 Step Functions time box (8.3)
Start a timer when you start wiring `StartSyncExecution`. If `POST /solve` doesn't return a plan through the state machine within **about 1 hour**:
1. Change `SolveRoute` and `RsvpRoute` to target the `SolveFunction` with a normal `HttpApi` event (set `FALLBACK_INLINE=true` so it runs validate → solve → check → save inline).
2. Keep `SeatingStateMachine` in the template for the architecture story; call it from the Lambda later only if time allows.
3. No frontend change is needed: the client accepts both response shapes.

---

## 5. Amplify hosting

### 5.1 Create the app (Thursday)
Console → **Amplify → Create new app → GitHub** → this repo, branch `main` → tick **"My app is a monorepo"**, root `frontend`. Amplify sets `AMPLIFY_MONOREPO_APP_ROOT=frontend`.

### 5.2 Build spec (`amplify.yml` at the repo root)
```yaml
version: 1
applications:
  - appRoot: frontend
    frontend:
      phases:
        preBuild:
          commands:
            - nvm use 20 || nvm install 20
            - npm ci
        build:
          commands:
            - npm run build          # npm also runs "prebuild": copies ../data/halls into src/halls
      artifacts:
        baseDirectory: dist
        files: ['**/*']
      cache:
        paths: ['node_modules/**/*']
```

### 5.3 Environment variables
**App settings → Environment variables:**

| Name | Value |
|---|---|
| `VITE_API_URL` | Stack output `ApiUrl` (no trailing slash) |
| `VITE_USE_MOCKS` | `true` until Fri 9 PM, then `false` |

Vite bakes these in at **build time**: after any change, **Redeploy this version** (8.8).

### 5.4 SPA rewrite (deep links such as `/seat/w_123`)
**Hosting → Rewrites and redirects → Add**, placed above any 404 rule:

| Source | Target | Type |
|---|---|---|
| `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>` | `/index.html` | 200 (Rewrite) |

### 5.5 Manual deploy fallback
If the Amplify build stays red:
```powershell
cd frontend; npm ci; npm run build
```
Then **Amplify → Deploy without Git** and drag in the `frontend\dist` folder. Remember: env vars come from `frontend\.env.production.local` in this case.

---

## 6. Integration checkpoints

**Fri 2 PM: solver inside Lambda**
1. Merge the `lane-b-solver` PR into `main`; pull.
2. `.\infra\build.ps1; sam deploy`.
3. Run the smoke tests in [`TEST_PLAN.md` §7](TEST_PLAN.md#7-api-smoke-tests-lane-a-powershell): API-01 then API-03 must return a plan with `hardBreaks = 0`.
4. Share the `ApiUrl` in the team chat.

**Fri 9 PM: frontend on the real API**
1. All routes deployed; API-01…08 and API-10 pass.
2. Amplify env: `VITE_API_URL` = `ApiUrl`, `VITE_USE_MOCKS=false` → **Redeploy**.
3. Run E2E-01…05 on the Amplify URL. Check the browser console for CORS errors.

---

## 7. Before recording (Sunday)

1. Call `POST /weddings` (sample) and `POST /solve` once, and open `/explain` and `/seat`, to warm every Lambda (cold starts, 8.4).
2. Create a fresh wedding for the recording and keep its URL.
3. Open the seat page on the phone once, so the QR scan is fast.
4. Keep `?demo=offline` ready in a second tab (8.10).

---

## 8. Monitoring

- **Lambda logs:** `sam logs -n SolveFunction --stack-name shaadi-seating --tail --region ap-southeast-2`
- **State machine:** CloudWatch log group of `SeatingStateMachine` (level ERROR); Step Functions console → executions.
- **Cost:** Billing → Free Tier; the budget alert email.

---

## 9. Troubleshooting (abstract section 8, by symptom)

### 9.1 Local setup (Windows)
| Symptom | Fix / fallback |
|---|---|
| SAM build says runtime not found | Install Python 3.12 and make sure `py -3.12` works; or set the Lambda runtime to the installed version (3.11 is fine) |
| `sam` not recognised | Install the AWS SAM CLI MSI; restart the terminal. Fallback: `aws cloudformation package/deploy`, or create the Lambdas by hand in the console for the demo |
| `sam build` error about containers | Don't use `--use-container`; the solver is stdlib only |
| Odd script errors | CRLF: add `.gitattributes` with `* text=auto eol=lf`; `git add --renormalize .` |
| Vite build fails | Node 20 LTS locally and in Amplify (or Node 22 on both) |

### 9.2 AWS account and permissions
| Symptom | Fix / fallback |
|---|---|
| `Unable to locate credentials` or expired session | `aws login` again (sessions last 12 h, renewable for 90 days) |
| `AccessDenied` in CloudWatch logs | Add the right SAM policy template (`DynamoDBCrudPolicy`, `StepFunctionsExecutionPolicy`, `S3CrudPolicy`); never `*` on everything |
| Resources "not found" | Wrong region: use `ap-southeast-2` in SAM config, the frontend env and the console |
| Bill alert | On-demand DynamoDB; check for runaway invocations; delete the stack after judging |
| Can't win | Student verification not done: do it on day 1 |

### 9.3 API Gateway, CORS and Step Functions
| Symptom | Fix / fallback |
|---|---|
| Browser "blocked by CORS policy" but curl works | `CorsConfiguration` must list the exact Amplify URL (no trailing slash) and `http://localhost:5173`; methods GET/POST/OPTIONS; header `content-type`. Lambda proxy responses also send `Access-Control-Allow-Origin` |
| 503/504 on `/solve` | Solver time-boxed to 8 s; Lambda timeout 29 s; if still slow, cut steps to 10,000 |
| Frontend gets `{"output":"{...}"}` | Expected with the sync integration: `JSON.parse(res.output)`; check `status === "SUCCEEDED"`, otherwise show `error`/`cause` |
| `StartSyncExecution` not working within about 1 hour | Fallback: §4.5 (direct `solve` Lambda) |
| Can't debug the workflow | State machine logging at level ERROR to CloudWatch |

### 9.4 Lambda
| Symptom | Fix / fallback |
|---|---|
| `Runtime.ImportModuleError` | `Handler` must match `CodeUri` + module (`handlers.solve.handler` with `CodeUri: ../backend/`); `solver/` must sit inside `backend/` |
| `Task timed out after 3.00 seconds` | `Timeout: 29`, `MemorySize: 1024` in `Globals` |
| First call slow while recording | Pre-warm (§7); retake the clip |
| `KeyError: 'body'` | Handlers accept both shapes: `json.loads(event["body"])` if present, else `event` |

### 9.5 DynamoDB and S3
| Symptom | Fix / fallback |
|---|---|
| `TypeError: Float types are not supported` | Store the plan as the `planJson` string; or `Decimal(str(x))` |
| `ValidationException: Item size has exceeded` | Store the JSON in S3 and keep the key in DynamoDB |
| Old plan shown | Query with `ScanIndexForward=False, Limit=1` |
| Version overwritten | Conditional put `attribute_not_exists(version)`; re-read and retry once |
| CORS error on S3 upload | Not applicable: rows are sent as JSON to `POST /weddings` (no browser → S3) |

### 9.6 Data import
| Symptom | Fix / fallback |
|---|---|
| First header is `\ufeffguest_id`, garbled names | Strip the BOM; `utf-8-sig`, fall back to `cp1252`; PapaParse in the browser |
| Crash on missing or extra columns | Validate the header; list missing columns; ignore unknown ones |
| Wrong rules from `Yes`, `Y`, blank | Normalise (yes/y/true/1); blank = default; per-row warnings |
| `KeyError` on `keep_apart_with` | Ignore the link and warn |
| Solver can't place everyone | Validate stops early: "420 guests, 400 seats. Add 2 tables of 10" |
| Upload broken before recording | Use "Load sample wedding" (bundled on the server) |

### 9.7 Solver
See [`RISK_REGISTER.md`](RISK_REGISTER.md) rows R-SOL-*: too slow → incremental scoring, fewer steps, return the best when time is up; stuck with hard breaks → up to 3 restarts then `conflicts`; infeasible input → detect upfront; RSVP moves > 5 → hard cap and "Add 1 table"; different results → fixed seed; scoring bugs → tiny-case unit tests.

### 9.8 Frontend and Amplify
| Symptom | Fix / fallback |
|---|---|
| Calls go to `undefined/solve` | Set `VITE_API_URL` in Amplify, then **redeploy** |
| Deep link 404 or XML error | The rewrite rule in §5.4 |
| Red Amplify build | App root `frontend`, `npm ci && npm run build`, artifacts `dist`; fallback §5.5 |
| Laggy map | Draw tables only; names on hover or in the side panel |
| Drag and drop fiddly | "Move to table" dropdown |
| QR points at localhost | Build the URL from `window.location.origin` on the deployed site |
| Mobile layout broken | Side panel stacks below 768 px; test on a phone Saturday |

### 9.9 Bedrock (P2)
| Symptom | Fix / fallback |
|---|---|
| `AccessDeniedException` / model not found | Request model access in the console, or call Bedrock in `us-east-1` from the Lambda; fallback: regex parser for "keep X away from Y" / "keep X with Y" |
| Bad JSON from the model | Ask for JSON only, validate against the rule schema, always show the rule for confirmation |

---

## 10. Teardown (after judging)

```powershell
$bucket = aws cloudformation describe-stacks --stack-name shaadi-seating --region ap-southeast-2 `
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text
aws s3 rm "s3://$bucket" --recursive       # a non-empty bucket blocks stack deletion
sam delete --stack-name shaadi-seating --region ap-southeast-2
```
Then delete the Amplify app (console), the `suhas`/`jenny` IAM users and any access keys. Keep the budget alert.
