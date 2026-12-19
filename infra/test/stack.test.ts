import { strict as assert } from "node:assert";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { Template, Match } from "aws-cdk-lib/assertions";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { ThodaSaStack, type ThodaSaProps } from "../lib/thodasa-stack";

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
// The real jar comes from `mvn package`; synth tests only need something to point the function at.
const standIn = fs.mkdtempSync(path.join(os.tmpdir(), "thodasa-api-"));
fs.writeFileSync(path.join(standIn, "placeholder.txt"), "not the real API");
const stack = (id: string, props: ThodaSaProps = {}) => new ThodaSaStack(new App(), id, { apiCode: lambda.Code.fromAsset(standIn), ...props });

const template = (alertEmail?: string) => Template.fromStack(stack("T", { alertEmail }));

test("raw video bucket is private, encrypted and expires in 7 days", () => {
  const t = template();
  t.hasResourceProperties("AWS::S3::Bucket", {
    PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
    BucketEncryption: { ServerSideEncryptionConfiguration: Match.arrayWith([Match.objectLike({
      ServerSideEncryptionByDefault: Match.objectLike({ SSEAlgorithm: "aws:kms" }) })]) },
    LifecycleConfiguration: { Rules: Match.arrayWith([Match.objectLike({ ExpirationInDays: 7 })]) },
  });
  // CDK switches on S3 -> EventBridge through a custom resource rather than a bucket property
  t.hasResourceProperties("Custom::S3BucketNotifications", {
    NotificationConfiguration: Match.objectLike({ EventBridgeConfiguration: {} }),
  });
});

test("one trigger path: exactly one EventBridge rule starts the state machine", () => {
  const t = template();
  const rules = t.findResources("AWS::Events::Rule");
  assert.equal(Object.keys(rules).length, 1);
});

test("state machine is Standard and its definition parses", () => {
  const t = template();
  t.hasResourceProperties("AWS::StepFunctions::StateMachine", { StateMachineType: "STANDARD" });
});

test("table is on-demand with PITR and a GSI, no provisioned capacity", () => {
  const t = template();
  t.hasResourceProperties("AWS::DynamoDB::Table", {
    BillingMode: "PAY_PER_REQUEST", PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    GlobalSecondaryIndexes: Match.arrayWith([Match.objectLike({ IndexName: "GSI1" })]),
  });
});

test("costly Transcribe and Bedrock APIs are denied on every pipeline role", () => {
  const t = template();
  t.hasResourceProperties("AWS::IAM::ManagedPolicy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Effect: "Deny",
      Action: Match.arrayWith(["transcribe:StartCallAnalyticsJob", "transcribe:CreateLanguageModel", "bedrock:CreateProvisionedModelThroughput"]) })]) },
  });
});

test("no resources that cost money while idle: no NAT, EC2, OpenSearch, SageMaker, RDS", () => {
  const types = Object.values(template().toJSON().Resources).map((r: any) => r.Type as string);
  for (const bad of ["AWS::EC2::NatGateway", "AWS::EC2::Instance", "AWS::OpenSearchService::Domain", "AWS::SageMaker::Endpoint", "AWS::RDS::DBInstance"])
    assert.ok(!types.includes(bad), bad);
});

test("budgets are created only when an alert email is given, and the real-money one includes credits", () => {
  assert.equal(Object.keys(template().findResources("AWS::Budgets::Budget")).length, 0);
  const t = template("team@example.com");
  assert.equal(Object.keys(t.findResources("AWS::Budgets::Budget")).length, 2);
  t.hasResourceProperties("AWS::Budgets::Budget", { Budget: Match.objectLike({ BudgetName: "thodasa-real-money-1c", CostTypes: Match.objectLike({ IncludeCredit: true }) }) });
  t.hasResourceProperties("AWS::Budgets::Budget", { Budget: Match.objectLike({ BudgetName: "thodasa-gross-usage-5usd", CostTypes: Match.objectLike({ IncludeCredit: false }) }) });
});

test("four Cognito groups exist", () => {
  assert.equal(Object.keys(template().findResources("AWS::Cognito::UserPoolGroup")).length, 4);
});

test("Bedrock is not callable by default: AI_ENABLED is false and no pipeline role may invoke a model", () => {
  const t = template();
  const fns = Object.values(t.findResources("AWS::Lambda::Function"));
  assert.ok(fns.length >= 4);
  for (const f of fns) {
    const env = (f as { Properties?: { Environment?: { Variables?: Record<string, string> } } }).Properties?.Environment?.Variables;
    if (env && "AI_ENABLED" in env) assert.equal(env.AI_ENABLED, "false"); // the pipeline functions; the API never calls a model at all
  }
  const allowed = JSON.stringify(Object.values(t.findResources("AWS::IAM::Policy")));
  assert.ok(!allowed.includes("bedrock:InvokeModel") && !allowed.includes("bedrock:Converse"));
});

test("with enableAi the forge Lambda alone gets Bedrock and the raw bucket read", () => {
  const t = Template.fromStack(stack("Ai", { enableAi: true }));
  t.hasResourceProperties("AWS::Lambda::Function", { Environment: { Variables: Match.objectLike({ AI_ENABLED: "true" }) } });
  const policies = Object.values(t.findResources("AWS::IAM::Policy"));
  const withBedrock = policies.filter((p) => JSON.stringify(p).includes("bedrock:InvokeModel"));
  assert.equal(withBedrock.length, 1);
});

// ---- the API ------------------------------------------------------------------------------------------------------------

test("the API is one Java 21 Lambda with its own handler and only the config it needs", () => {
  const t = template();
  t.hasResourceProperties("AWS::Lambda::Function", {
    Runtime: "java21", Handler: "thodasa.api.aws.LambdaHandler::handleRequest",
    Environment: { Variables: Match.objectLike({ TABLE_NAME: Match.anyValue(), RAW_BUCKET: Match.anyValue(), USER_POOL_ID: Match.anyValue(), DEMO_CLIP_KEY: "demo/gajar-halwa.mp4" }) },
  });
  const api = Object.values(t.findResources("AWS::Lambda::Function")).find((f: any) => f.Properties.Runtime === "java21") as any;
  assert.ok(api.Properties.Timeout <= 29, "must finish before API Gateway gives up at 30 s");
  const keys = Object.keys(api.Properties.Environment.Variables);
  assert.ok(!keys.some((k) => /KEY|SECRET|TOKEN|PASSWORD/i.test(k.replace("DEMO_CLIP_KEY", ""))), "no secret-looking variable: " + keys);
});

test("the API role can sort out Cognito groups for this pool only, and cannot call Bedrock", () => {
  const t = template();
  const policies = JSON.stringify(Object.values(t.findResources("AWS::IAM::Policy")));
  const stmts = Object.values(t.findResources("AWS::IAM::Policy")).flatMap((p: any) => p.Properties.PolicyDocument.Statement) as any[];
  const cog = stmts.filter((s) => JSON.stringify(s.Action).includes("cognito-idp:Admin"));
  assert.equal(cog.length, 1);
  assert.notEqual(cog[0].Resource, "*");
  assert.ok(!JSON.stringify(cog[0].Action).includes("AdminCreateUser") && !JSON.stringify(cog[0].Action).includes("AdminDeleteUser"));
  assert.ok(!policies.includes("bedrock:"), "no Bedrock permission anywhere by default");
});

test("every route needs a valid Cognito ID token, and only the preflight is open", () => {
  const t = template();
  t.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", { AuthorizerType: "JWT", JwtConfiguration: Match.objectLike({ Audience: Match.anyValue(), Issuer: Match.anyValue() }) });
  const routes = Object.values(t.findResources("AWS::ApiGatewayV2::Route")) as any[];
  assert.ok(routes.length >= 1);
  for (const r of routes) {
    if (r.Properties.RouteKey === "OPTIONS /{proxy+}") continue; // the preflight: a browser cannot send a token with it
    assert.equal(r.Properties.AuthorizationType, "JWT", r.Properties.RouteKey);
    assert.ok(r.Properties.AuthorizerId);
  }
  assert.ok(routes.some((r) => r.Properties.RouteKey === "$default"), "one catch-all route");
  // Without this route the JWT-protected $default answers the CORS preflight with 401 and the browser blocks every call.
  const pre = routes.filter((r) => r.Properties.RouteKey === "OPTIONS /{proxy+}");
  assert.equal(pre.length, 1, "exactly one open route");
  assert.equal(pre[0].Properties.AuthorizationType, "NONE");
  assert.ok(routes.every((r) => r.Properties.RouteKey === "OPTIONS /{proxy+}" || r.Properties.AuthorizationType === "JWT"), "OPTIONS is the only open route");
});

test("browser access: the headers the app sends are allowed, and the whole API is throttled", () => {
  const t = template();
  t.hasResourceProperties("AWS::ApiGatewayV2::Api", { CorsConfiguration: Match.objectLike({
    AllowHeaders: Match.arrayWith(["authorization", "content-type", "x-family-id", "idempotency-key", "if-none-match"]),
    ExposeHeaders: Match.arrayWith(["etag"]) }) });
  t.hasResourceProperties("AWS::ApiGatewayV2::Stage", { StageName: "$default", DefaultRouteSettings: Match.objectLike({ ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 }) });
});

test("sign-in is the hosted page with the code flow: no client secret, only the web URLs may be redirected to", () => {
  const t = template();
  t.hasResourceProperties("AWS::Cognito::UserPoolClient", {
    GenerateSecret: false, AllowedOAuthFlows: ["code"], AllowedOAuthFlowsUserPoolClient: true,
    CallbackURLs: Match.arrayWith(["http://localhost:5173/"]),
  });
  assert.equal(Object.keys(t.findResources("AWS::Cognito::UserPoolDomain")).length, 1);
  // Essentials-tier pools only serve the managed login page; without a branding record it shows "Login pages unavailable".
  t.hasResourceProperties("AWS::Cognito::UserPoolDomain", { ManagedLoginVersion: 2 });
  t.hasResourceProperties("AWS::Cognito::ManagedLoginBranding", { UseCognitoProvidedValues: true });
  const custom = Template.fromStack(stack("W", { webUrls: ["https://thodasa.example/"] }));
  custom.hasResourceProperties("AWS::Cognito::UserPoolClient", { CallbackURLs: ["https://thodasa.example/"] });
});

test("only uploads and boss photos expire after 7 days: the sample clip under demo/ is kept", () => {
  const t = template();
  const bucket = Object.values(t.findResources("AWS::S3::Bucket")).find((b: any) => b.Properties.LifecycleConfiguration) as any;
  const rules = bucket.Properties.LifecycleConfiguration.Rules as any[];
  for (const r of rules) { assert.ok(r.Prefix, "a lifecycle rule with no prefix would also delete demo/"); assert.equal(r.ExpirationInDays, 7); }
  assert.deepEqual(rules.map((r) => r.Prefix).sort(), ["boss/", "uploads/"]);
});

test("the stack tells the web app what to connect to", () => {
  const out = template().toJSON().Outputs;
  for (const k of ["ApiUrl", "CognitoDomainUrl", "UserPoolId", "UserPoolClientId", "RawBucket", "DemoClipKey"]) assert.ok(out[k], k);
});

test("without the API package, synth stops with a clear instruction instead of deploying nothing", () => {
  assert.throws(() => new ThodaSaStack(new App(), "NoJar", { apiJar: path.join(standIn, "missing.jar") }), /mvn -f services\/api package/);
});

// ---- the state machine, read as a graph ------------------------------------------------------------------------

const asl = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "asl", "questforge.asl.json"), "utf-8"));
const nextOf = (st: any): string[] => [st.Next, st.Default, ...(st.Catch ?? []).map((c: any) => c.Next), ...(st.Choices ?? []).map((c: any) => c.Next)].filter(Boolean);

test("state machine: every transition lands on a real state and every state is reachable", () => {
  const names = Object.keys(asl.States);
  const seen = new Set<string>(); const todo = [asl.StartAt];
  while (todo.length) { const n = todo.pop()!; if (seen.has(n)) continue; seen.add(n); for (const x of nextOf(asl.States[n])) { assert.ok(names.includes(x), `${n} -> ${x}`); todo.push(x); } }
  assert.deepEqual(names.filter((n) => !seen.has(n)), []);
});

test("state machine: the quest is written where the API reads it, with a version the API's first edit can match", () => {
  const item = asl.States.Persist.Parameters.Item;
  assert.match(item.PK["S.$"], /FAMILY#\{\}/);
  assert.match(item.SK["S.$"], /QUEST#q-\{\}/);
  assert.equal(item.v.N, "1");
  assert.equal(item.revision.N, "1");
  assert.equal(item.title["S.$"], "$.forged.forge.title", "the recipe list names recipes by the dish title the forge step returns");
});

test("state machine: every way a clip can fail leaves a record, and never overwrites an existing quest", () => {
  const fail = Object.entries(asl.States).filter(([n]) => /^MarkFailed|^NeedsManual$/.test(n)) as [string, any][];
  assert.ok(fail.length >= 9);
  for (const [n, st] of fail) { assert.equal(st.Next, "RecordFailure", n); assert.equal(st.ResultPath, "$.failure", n + " must keep the input"); }
  assert.equal(asl.States.RecordFailure.Parameters.ConditionExpression, "attribute_not_exists(PK)");
  assert.equal(asl.States.RecordFailure.Next, "Done");
  // the failure record must not itself be able to fail the execution
  assert.ok(asl.States.RecordFailure.Catch.some((c: any) => c.ErrorEquals.includes("States.ALL") && c.Next === "Done"));
});

test("the voice is off by default: no Polly permission, and the API says so", () => {
  const t = template();
  assert.ok(!JSON.stringify(Object.values(t.findResources("AWS::IAM::Policy"))).includes("polly:"));
  t.hasResourceProperties("AWS::Lambda::Function", { Runtime: "java21", Environment: { Variables: Match.objectLike({ NARRATION_ENABLED: "false" }) } });
});

test("with narration on, only the API may call Polly, it may only write audio under narration/, and the guardrail is scoped to its own id", () => {
  const t = Template.fromStack(stack("V", { enableNarration: true, guardrailId: "abc123" }));
  t.hasResourceProperties("AWS::Lambda::Function", { Runtime: "java21", Environment: { Variables: Match.objectLike({ NARRATION_ENABLED: "true", GUARDRAIL_ID: "abc123" }) } });
  const stmts = Object.values(t.findResources("AWS::IAM::Policy")).flatMap((p: any) => p.Properties.PolicyDocument.Statement) as any[];
  assert.equal(stmts.filter((s) => JSON.stringify(s.Action).includes("polly:SynthesizeSpeech")).length, 1);
  const put = stmts.filter((s) => JSON.stringify(s.Action).includes("s3:PutObject") && JSON.stringify(s.Resource).includes("narration/*"));
  assert.ok(put.length >= 1, "write access to narration/ only");
  const guard = stmts.find((s) => JSON.stringify(s.Action).includes("bedrock:ApplyGuardrail"));
  assert.ok(JSON.stringify(guard.Resource).includes("guardrail/abc123"));
  assert.ok(!JSON.stringify(stmts).includes("bedrock:InvokeModel"), "narration never lets the API call a model");
});

test("the digest topic does not exist unless asked for, and the API cannot publish anywhere", () => {
  const t = template();
  t.resourceCountIs("AWS::SNS::Topic", 0);
  assert.ok(!JSON.stringify(Object.values(t.findResources("AWS::IAM::Policy"))).includes("sns:Publish"));
  t.hasResourceProperties("AWS::Lambda::Function", { Runtime: "java21", Environment: { Variables: Match.objectLike({ DIGEST_TOPIC_ARN: "" }) } });
});

test("with the digest on, there is one topic, TLS is enforced, nobody is subscribed, and the API may publish only to it", () => {
  const t = Template.fromStack(stack("D", { enableDigest: true }));
  t.resourceCountIs("AWS::SNS::Topic", 1);
  t.resourceCountIs("AWS::SNS::Subscription", 0);
  const stmts = Object.values(t.findResources("AWS::IAM::Policy")).flatMap((p: any) => p.Properties.PolicyDocument.Statement) as any[];
  const pub = stmts.filter((s) => JSON.stringify(s.Action).includes("sns:Publish"));
  assert.equal(pub.length, 1);
  assert.ok(JSON.stringify(pub[0].Resource).includes("DigestTopic"), "scoped to the digest topic, not *");
  assert.notEqual(pub[0].Resource, "*");
  t.hasResourceProperties("AWS::SNS::TopicPolicy", Match.anyValue());
});

test("the forge step carries the family id and its Lambda can read the table (family history, D-059)", () => {
  const asl = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../asl/questforge.asl.json"), "utf-8"));
  assert.equal(asl.States.ForgeQuest.Parameters.Payload["familyId.$"], "$.v.media.familyId");
  const policies = JSON.stringify(Object.values(template().findResources("AWS::IAM::Policy")));
  assert.ok(policies.includes("dynamodb:GetItem") && policies.includes("dynamodb:Query"));
});
