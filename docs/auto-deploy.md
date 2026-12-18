# Auto-deploy: push to `main`, and it goes live

Two workflows live in [`.github/workflows`](../.github/workflows):

| File | When it runs | What it does |
|---|---|---|
| `ci.yml` | every push to any branch except `main`, and every pull request | the four test suites: web (types, tests, build), pipeline (Python), API (Java 21 with DynamoDB Local), infra (CDK) |
| `deploy.yml` | every push to `main` (or the **Run workflow** button) | runs `ci.yml` first. Only if every test passes: deploys AWS with CDK, and publishes the website to Vercel |

A failing test stops the deploy. The deploy jobs run one at a time per branch and are never cancelled half way.

**Nothing secret is in the repository.** Each deploy job checks for the team's own credentials first. If they are not set it prints a
notice ("AWS deploy skipped: set ...") and does nothing, so a fork or a fresh clone can push safely. Costs: GitHub Actions is free
for a public repository, and the deploy only runs `cdk deploy` on a stack that is already there, so it adds no AWS service.

## One-time setup (about ten minutes)

Everything below is in the GitHub repository: **Settings → Secrets and variables → Actions**.

### 1. The website (Vercel)

Add three **secrets** (the *Secrets* tab):

| Secret | Where to get it |
|---|---|
| `VERCEL_TOKEN` | vercel.com → Account Settings → Tokens → Create |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | the `.vercel/project.json` file in the folder the site was first linked from (`vercel link` writes it) |

Add three **variables** (the *Variables* tab). They are the same values the live site is built with; read them from the stack outputs:

```powershell
aws cloudformation describe-stacks --stack-name ThodaSa --query "Stacks[0].Outputs" --output table
```

| Variable | Stack output |
|---|---|
| `VITE_API_URL` | the HTTP API address |
| `VITE_COGNITO_DOMAIN` | the hosted sign-in address |
| `VITE_COGNITO_CLIENT_ID` | the app client id |

*No token wanted?* The other way is Vercel's own GitHub integration (Vercel dashboard → the project → Git → connect this repository,
root directory `apps/web`, the three `VITE_` values as environment variables). Then Vercel builds on every push and you do not need
the three secrets. Use one way or the other, not both.

### 2. AWS (CDK, with no stored key)

GitHub proves who it is to AWS with a short-lived token (OpenID Connect), so **no access key is ever created or stored**.
The template [`infra/github-oidc.yml`](../infra/github-oidc.yml) creates one IAM role that

- can be assumed only by this repository's `production` environment,
- can do nothing itself except hand off to the roles `cdk bootstrap` already made (`cdk-*`),
- and, if you leave `CreateOidcProvider=true`, creates the GitHub identity provider (use `false` if the account already has one).

Creating an IAM role is a change to the account, so the team does it once, on purpose:

```powershell
aws cloudformation deploy --template-file infra/github-oidc.yml --stack-name thodasa-github-oidc --capabilities CAPABILITY_NAMED_IAM --region ap-southeast-2
aws cloudformation describe-stacks --stack-name thodasa-github-oidc --query "Stacks[0].Outputs[0].OutputValue" --output text
```

Then add these **variables**:

| Variable | Value |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | the role ARN printed above |
| `AWS_REGION` | `ap-southeast-2` |
| `GUARDRAIL_ID` | the Bedrock guardrail id (optional; leaves the guardrail off if empty) |
| `WEB_URL` | the website address(es) allowed to sign in, comma separated (optional) |
| `ALERT_EMAIL` | the address for budget alerts (optional) |

### 3. Optional: a human gate

Settings → Environments → **production** → *Required reviewers*. The deploy jobs then wait for a team member to press
Approve before anything is changed. This is the way to keep "nothing changes in AWS without a person saying yes".

## What a push looks like

1. `git push` to `main`.
2. Actions → **Deploy**: `test` (four suites in parallel, about three minutes).
3. `aws` builds the API jar and runs `cdk deploy ThodaSa` (about 90 seconds).
4. `web` builds the site against the live API and publishes it (about one minute).

Pull requests only get step 2's tests. To redeploy without a code change use **Actions → Deploy → Run workflow**.

## If something goes wrong

- **A deploy job says "skipped"**: the setup step above for that job is not done yet. Nothing was changed.
- **`cdk deploy` fails on a role**: the stack's roles come from `cdk bootstrap`. Run `npx cdk bootstrap` once from `infra/` with your own credentials.
- **The site did not change**: check that all three `VITE_` variables are set; without them the build is the offline sandbox.
- **Roll back**: Vercel → Deployments → *Promote* an older one. For AWS, revert the commit and push; the stack redeploys the older code.
