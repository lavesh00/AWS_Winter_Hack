import * as fs from "fs";
import * as path from "path";
import { Aws, CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from "aws-cdk-lib";
import * as apigw from "aws-cdk-lib/aws-apigatewayv2";
import * as authorizers from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as kms from "aws-cdk-lib/aws-kms";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sns from "aws-cdk-lib/aws-sns";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import { Construct } from "constructs";

export interface ThodaSaProps extends StackProps {
  /** Where AWS Budgets alerts go. Budgets are skipped when this is not set. */
  alertEmail?: string;
  /**
   * Off by default. When true the forge Lambda is allowed to call Bedrock (Nova) and AI_ENABLED=true is set.
   * Bedrock calls cost money, so deploy with `-c enableAi=true` only after the team has approved spend.
   */
  enableAi?: boolean;
  /** Optional Bedrock Guardrail id to attach to every Nova call, and to narrated text when narration is on. */
  guardrailId?: string;
  /**
   * Off by default. When true the API may call Amazon Polly (Kajal, neural) to read a step aloud, capped at 5,000 characters per
   * family per day. Polly bills per character, so deploy with `-c enableNarration=true` only after the team has approved spend.
   */
  enableNarration?: boolean;
  /**
   * Off by default. When true there is one SNS topic for the family digest and the API may publish to THAT topic only. Nobody is
   * subscribed by the stack: each person subscribes their own email and confirms it, which is how they opt in.
   */
  enableDigest?: boolean;
  /**
   * The Java 21 API as a Lambda deployment package. Default: services/api/target/thodasa-api.jar (build it with
   * `mvn -f services/api package`). Tests pass a stand-in so they do not need the jar.
   */
  apiCode?: lambda.Code;
  /** Path of the API jar, when it is not at the default place. */
  apiJar?: string;
  /** Where the web app is served from. Cognito sign-in only redirects back to these. Default: the local dev server. */
  webUrls?: string[];
  /** Origins the API answers to from a browser. Default "*": the API uses bearer tokens, not cookies. */
  corsOrigins?: string[];
  /** Key of the team's own sample clip in the raw bucket, used by "run the sample" in the app. */
  demoClipKey?: string;
}

/** Walk up from this file until `rel` exists, so it works from lib/ and from dist/lib/. */
function findUp(rel: string): string {
  let dir = __dirname;
  for (let i = 0; i < 6; i++, dir = path.dirname(dir)) {
    const candidate = path.join(dir, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`cannot find ${rel} above ${__dirname}`);
}

export const GROUPS = ["KEEPER", "LEARNER", "FAMILY_ADMIN", "JUDGE_DEMO"] as const;
export const VOCAB_NAME = "thodasa-hi-v1";
export const DEFAULT_DEMO_CLIP_KEY = "demo/gajar-halwa.mp4";
export const API_JAR = "services/api/target/thodasa-api.jar";

/** APIs that must never run in this account: they cost money and nothing here needs them. */
export const DENIED_ACTIONS = [
  "transcribe:StartCallAnalyticsJob", "transcribe:StartMedicalTranscriptionJob", "transcribe:CreateLanguageModel",
  "transcribe:StartStreamTranscription", "transcribe:StartStreamTranscriptionWebSocket",
  "bedrock:CreateProvisionedModelThroughput",
];

export class ThodaSaStack extends Stack {
  constructor(scope: Construct, id: string, props: ThodaSaProps = {}) {
    super(scope, id, props);

    const key = new kms.Key(this, "DataKey", { enableKeyRotation: true, removalPolicy: RemovalPolicy.DESTROY });

    // ---- storage -----------------------------------------------------------------------------
    // Raw family video is private, KMS-encrypted and gone after 7 days. Processed media is a separate bucket.
    const raw = new s3.Bucket(this, "RawVideo", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true,
      encryption: s3.BucketEncryption.KMS, encryptionKey: key, bucketKeyEnabled: true,
      // Only what families upload expires. The team's own sample clip under demo/ must outlive 7 days.
      lifecycleRules: [
        { id: "expire-uploads-after-7-days", prefix: "uploads/", expiration: Duration.days(7), abortIncompleteMultipartUploadAfter: Duration.days(1) },
        { id: "expire-boss-photos-after-7-days", prefix: "boss/", expiration: Duration.days(7), abortIncompleteMultipartUploadAfter: Duration.days(1) },
      ],
      eventBridgeEnabled: true, // the ONE trigger path: S3 -> EventBridge -> Step Functions
      cors: [{ allowedMethods: [s3.HttpMethods.PUT], allowedOrigins: ["*"], allowedHeaders: ["*"], maxAge: 600 }],
      removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true,
    });
    const processed = new s3.Bucket(this, "ProcessedMedia", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true, encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true,
    });

    const table = new dynamodb.Table(this, "Table", {
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST, timeToLiveAttribute: "ttl",
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES, removalPolicy: RemovalPolicy.DESTROY,
    });
    table.addGlobalSecondaryIndex({ // family leaderboard: read from here, never Scan
      indexName: "GSI1", partitionKey: { name: "GSI1PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI1SK", type: dynamodb.AttributeType.NUMBER },
    });

    // ---- feature flags and caps (SSM Parameter Store) ---------------------------------------
    const flag = (name: string, value: string) =>
      new ssm.StringParameter(this, `Flag${name}`, { parameterName: `/thodasa/${name}`, stringValue: value });
    flag("ENABLE_AI", props.enableAi ? "true" : "false"); flag("ENABLE_NARRATION", props.enableNarration ? "true" : "false"); flag("ENABLE_SONIC", "false"); flag("ENABLE_APPSYNC", "false");
    flag("KILL_SWITCH", "false"); flag("TRANSCRIPTION_BACKEND", "transcribe");
    flag("MONTHLY_SECONDS_CAP_TRANSCRIBE", "6000"); flag("DAILY_JOB_CAP", "40");

    // ---- identity ------------------------------------------------------------------------------
    const pool = new cognito.UserPool(this, "Users", {
      selfSignUpEnabled: true, signInAliases: { email: true }, autoVerify: { email: true },
      passwordPolicy: { minLength: 10 }, removalPolicy: RemovalPolicy.DESTROY,
    });
    for (const g of GROUPS) new cognito.CfnUserPoolGroup(this, `Group${g}`, { userPoolId: pool.userPoolId, groupName: g });
    const webUrls = props.webUrls ?? ["http://localhost:5173/", "http://localhost:5174/"];
    const client = pool.addClient("Web", {
      generateSecret: false, authFlows: { userSrp: true },
      // Hosted sign-in with the authorization-code flow + PKCE: the browser never handles a password or a client secret.
      oAuth: { flows: { authorizationCodeGrant: true }, scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: webUrls, logoutUrls: webUrls },
      idTokenValidity: Duration.hours(1), refreshTokenValidity: Duration.days(7), preventUserExistenceErrors: true,
    });
    const domainPrefix = `thodasa-${Aws.ACCOUNT_ID}`;
    // The pool is on the Essentials tier, where the classic hosted sign-in page answers "Login pages unavailable" (403).
    // Managed login is the page that works, and it needs a branding record for the client. Cognito's own default styling is used.
    // NOTE: the live stack got both of these through the Cognito API first (2026-12-18). Before the first `cdk deploy` that includes
    // this block, delete that API-created branding (DeleteManagedLoginBranding), or CloudFormation fails with "already exists".
    const domain = pool.addDomain("HostedUi", { cognitoDomain: { domainPrefix }, managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN });
    new cognito.CfnManagedLoginBranding(this, "HostedUiBranding", {
      userPoolId: pool.userPoolId, clientId: client.userPoolClientId, useCognitoProvidedValues: true,
    });

    // ---- pipeline Lambdas (Python 3.12) --------------------------------------------------------
    const denyCosts = new iam.ManagedPolicy(this, "DenyCostlyApis", {
      statements: [new iam.PolicyStatement({ effect: iam.Effect.DENY, actions: DENIED_ACTIONS, resources: ["*"] })],
    });
    const code = lambda.Code.fromAsset(findUp("services/pipeline"), {
      exclude: ["tests", "**/__pycache__", ".pytest_cache", "*.ini", "*.txt"],
    });
    const env = {
      TABLE_NAME: table.tableName, PROCESSED_BUCKET: processed.bucketName, TRANSCRIBE_VOCAB_NAME: VOCAB_NAME,
      TRANSCRIPTION_BACKEND: "transcribe", TRANSCRIPTION_FALLBACK_CHAIN: "transcribe,manual",
      MAX_MEDIA_SECONDS: "180", MAX_UPLOAD_BYTES: "104857600", MONTHLY_SECONDS_CAP_TRANSCRIBE: "6000", DAILY_JOB_CAP: "40",
      KILL_SWITCH: "false", // the Region is supplied by the Lambda runtime, never set here
      AI_ENABLED: props.enableAi ? "true" : "false",
      BEDROCK_INFERENCE_PROFILE: "global.amazon.nova-2-lite-v1:0", // unverified until Gate 0 smoke test
      GUARDRAIL_ID: props.guardrailId ?? "", GUARDRAIL_VERSION: "DRAFT", // screens the words the model writes (not the video call)
    };
    // No reservedConcurrentExecutions yet: a new account may have a total quota of 10, and AWS requires 10 to stay unreserved.
    const fn = (name: string, handler: string, timeout = 30, memory = 512) => {
      const f = new lambda.Function(this, name, {
        runtime: lambda.Runtime.PYTHON_3_12, handler: `thodasa.handlers.${handler}`, code,
        timeout: Duration.seconds(timeout), memorySize: memory, environment: env,
      });
      f.role!.addManagedPolicy(denyCosts);
      return f;
    };
    const validateFn = fn("ValidateFn", "validate_media");
    const costGuardFn = fn("CostGuardFn", "cost_guard");
    const parseFn = fn("ParseFn", "parse_transcript", 60);
    const forgeFn = fn("ForgeFn", "forge_quest", 120, 1024);

    raw.grantRead(validateFn);
    table.grantReadWriteData(costGuardFn);
    processed.grantReadWrite(parseFn);
    processed.grantReadWrite(forgeFn);
    table.grantReadData(forgeFn); // the family's verified amounts and katori size, read-only, for the amount estimator (D-059)
    if (props.enableAi) {
      // The forge Lambda reads the raw clip to send it to Nova, and may call the model. Nothing else may.
      raw.grantRead(forgeFn);
      forgeFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ["bedrock:InvokeModel", "bedrock:Converse"], resources: ["*"] })); // narrow to the profile ARN after Gate 0
      if (props.guardrailId) forgeFn.addToRolePolicy(new iam.PolicyStatement({ actions: ["bedrock:ApplyGuardrail"], resources: ["*"] }));
    }

    // ---- the API: Java 21, one Lambda behind an HTTP API with a Cognito JWT authorizer -------------
    let apiCode = props.apiCode;
    if (!apiCode) {
      let found = props.apiJar && fs.existsSync(props.apiJar) ? props.apiJar : undefined;
      if (!props.apiJar) for (let dir = __dirname, i = 0; i < 6 && !found; i++, dir = path.dirname(dir)) {
        const candidate = path.join(dir, API_JAR);
        if (fs.existsSync(candidate)) found = candidate;
      }
      if (!found) throw new Error(`The API is not built. Run: mvn -f services/api package   (expected ${API_JAR})`);
      apiCode = lambda.Code.fromAsset(found);
    }
    const demoClipKey = props.demoClipKey ?? DEFAULT_DEMO_CLIP_KEY;
    const digestTopic = props.enableDigest ? new sns.Topic(this, "DigestTopic", { enforceSSL: true, displayName: "Thoda Sa family digest" }) : undefined;
    const apiFn = new lambda.Function(this, "ApiFn", {
      runtime: lambda.Runtime.JAVA_21, handler: "thodasa.api.aws.LambdaHandler::handleRequest", code: apiCode,
      timeout: Duration.seconds(20), memorySize: 1536, // Java cold starts are memory-bound; API Gateway gives up at 30 s
      logGroup: new logs.LogGroup(this, "ApiLogs", { retention: logs.RetentionDays.ONE_WEEK, removalPolicy: RemovalPolicy.DESTROY }),
      environment: { TABLE_NAME: table.tableName, RAW_BUCKET: raw.bucketName, USER_POOL_ID: pool.userPoolId, DEMO_CLIP_KEY: demoClipKey,
        NARRATION_ENABLED: props.enableNarration ? "true" : "false", NARRATION_BUCKET: processed.bucketName,
        GUARDRAIL_ID: props.enableNarration ? props.guardrailId ?? "" : "", GUARDRAIL_VERSION: "DRAFT",
        DIGEST_TOPIC_ARN: digestTopic?.topicArn ?? "",
        JAVA_TOOL_OPTIONS: "-XX:+TieredCompilation -XX:TieredStopAtLevel=1" },
    });
    apiFn.role!.addManagedPolicy(denyCosts);
    table.grantReadWriteData(apiFn);   // includes the GSI1 leaderboard query and TransactWriteItems
    raw.grantReadWrite(apiFn);         // presign upload/boss photo, check it arrived, delete on revoke, copy the sample clip
    processed.grantRead(apiFn);        // read the quest QuestForge wrote
    if (props.enableNarration) {
      // Audio is cached under narration/ in the processed bucket; nothing else in that bucket may be written by the API.
      processed.grantPut(apiFn, "narration/*");
      apiFn.addToRolePolicy(new iam.PolicyStatement({ actions: ["polly:SynthesizeSpeech"], resources: ["*"] }));
      if (props.guardrailId) apiFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ["bedrock:ApplyGuardrail"], resources: [`arn:${Aws.PARTITION}:bedrock:${Aws.REGION}:${Aws.ACCOUNT_ID}:guardrail/${props.guardrailId}`] }));
    }
    digestTopic?.grantPublish(apiFn);  // publish to this one topic and nothing else
    apiFn.addToRolePolicy(new iam.PolicyStatement({ // keep the Cognito group in step with the family role, for this pool only
      actions: ["cognito-idp:AdminAddUserToGroup", "cognito-idp:AdminRemoveUserFromGroup"], resources: [pool.userPoolArn] }));

    const issuer = pool.userPoolProviderUrl;
    const authorizer = new authorizers.HttpJwtAuthorizer("Cognito", issuer, { jwtAudience: [client.userPoolClientId] });
    const httpApi = new apigw.HttpApi(this, "Api", {
      createDefaultStage: false,
      defaultAuthorizer: authorizer,
      defaultIntegration: new integrations.HttpLambdaIntegration("Java", apiFn),
      corsPreflight: {
        allowOrigins: props.corsOrigins ?? ["*"],
        allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.PUT, apigw.CorsHttpMethod.PATCH, apigw.CorsHttpMethod.DELETE],
        allowHeaders: ["authorization", "content-type", "x-family-id", "idempotency-key", "if-none-match"],
        exposeHeaders: ["etag", "x-request-id"], maxAge: Duration.hours(1),
      },
    });
    // A browser's CORS preflight carries no token. With only the JWT-protected $default route, API Gateway answers it with
    // 401 and the browser then blocks every real call ("Could not reach the server"). This one open route lets API Gateway's
    // CORS configuration answer the preflight itself; it is OPTIONS only, so no data route is open.
    httpApi.addRoutes({
      path: "/{proxy+}", methods: [apigw.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration("Preflight", apiFn), authorizer: new apigw.HttpNoneAuthorizer(),
    });
    new apigw.HttpStage(this, "ApiStage", {
      httpApi, stageName: "$default", autoDeploy: true,
      throttle: { rateLimit: 20, burstLimit: 40 }, // a cost and abuse ceiling for the whole API
    });

    // ---- QuestForge state machine --------------------------------------------------------------
    const aslPath = findUp("infra/asl/questforge.asl.json");
    const definition = fs.readFileSync(aslPath, "utf-8");
    JSON.parse(definition); // fail at synth time on a syntax error
    const machine = new sfn.StateMachine(this, "QuestForge", {
      stateMachineType: sfn.StateMachineType.STANDARD,
      definitionBody: sfn.DefinitionBody.fromString(definition),
      definitionSubstitutions: {
        ValidateFn: validateFn.functionArn, CostGuardFn: costGuardFn.functionArn, ParseFn: parseFn.functionArn,
        ForgeFn: forgeFn.functionArn, TableName: table.tableName, ProcessedBucket: processed.bucketName, VocabName: VOCAB_NAME,
      },
      tracingEnabled: true, timeout: Duration.minutes(20),
    });
    machine.role.addManagedPolicy(denyCosts);
    for (const f of [validateFn, costGuardFn, parseFn, forgeFn]) f.grantInvoke(machine);
    table.grantWriteData(machine);
    // Transcribe reads the media and writes its result using the caller's permissions.
    raw.grantRead(machine);
    processed.grantReadWrite(machine);
    key.grantDecrypt(machine);
    machine.addToRolePolicy(new iam.PolicyStatement({
      actions: ["transcribe:StartTranscriptionJob", "transcribe:GetTranscriptionJob"], resources: ["*"] }));

    // The single trigger: an object lands under uploads/ -> start QuestForge.
    new events.Rule(this, "OnUpload", {
      eventPattern: {
        source: ["aws.s3"], detailType: ["Object Created"],
        detail: { bucket: { name: [raw.bucketName] }, object: { key: [{ prefix: "uploads/" }] } },
      },
      targets: [new targets.SfnStateMachine(machine)],
    });

    // ---- spend guards --------------------------------------------------------------------------
    if (props.alertEmail) {
      const sub = [{ subscriptionType: "EMAIL", address: props.alertEmail }];
      const notify = (type: string, threshold: number) => ({
        notification: { notificationType: type, comparisonOperator: "GREATER_THAN", threshold, thresholdType: "PERCENTAGE" },
        subscribers: sub,
      });
      // gross usage tripwire: excludes credits, so it fires even while credits cover the bill
      new budgets.CfnBudget(this, "GrossUsageBudget", { budget: {
        budgetName: "thodasa-gross-usage-5usd", budgetType: "COST", timeUnit: "MONTHLY",
        budgetLimit: { amount: 5, unit: "USD" },
        costTypes: { includeCredit: false, includeRefund: false, includeSupport: false },
      }, notificationsWithSubscribers: [
        { ...notify("ACTUAL", 20) }, { ...notify("ACTUAL", 50) }, { ...notify("ACTUAL", 100) }, { ...notify("FORECASTED", 100) }] });
      // real-money tripwire: includes credits, so ANY alert means a card is being charged: stop
      new budgets.CfnBudget(this, "RealMoneyBudget", { budget: {
        budgetName: "thodasa-real-money-1c", budgetType: "COST", timeUnit: "MONTHLY",
        budgetLimit: { amount: 0.01, unit: "USD" },
        costTypes: { includeCredit: true },
      }, notificationsWithSubscribers: [{ ...notify("ACTUAL", 100) }] });
    }

    if (digestTopic) new CfnOutput(this, "DigestTopicArn", { value: digestTopic.topicArn, description: "Subscribe your own email to this topic to receive the family digest" });
    new CfnOutput(this, "RawBucket", { value: raw.bucketName });
    new CfnOutput(this, "ProcessedBucketName", { value: processed.bucketName });
    new CfnOutput(this, "TableName", { value: table.tableName });
    new CfnOutput(this, "StateMachineArn", { value: machine.stateMachineArn });
    new CfnOutput(this, "UserPoolId", { value: pool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: client.userPoolClientId });
    new CfnOutput(this, "ApiUrl", { value: httpApi.apiEndpoint, description: "VITE_API_URL" });
    new CfnOutput(this, "CognitoDomainUrl", { value: domain.baseUrl(), description: "VITE_COGNITO_DOMAIN" });
    new CfnOutput(this, "DemoClipKey", { value: demoClipKey, description: "Upload the team's own sample clip to this key in the raw bucket" });
  }
}
