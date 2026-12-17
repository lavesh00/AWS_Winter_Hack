import { App } from "aws-cdk-lib";
import { ThodaSaStack } from "../lib/thodasa-stack";

const app = new App({ outdir: "cdk.out" });
// Region is never hardcoded: it comes from the deploying identity (CDK_DEFAULT_REGION) or AWS_REGION.
// With neither set the stack is environment-agnostic, which is enough to synth without credentials.
const region = process.env.CDK_DEFAULT_REGION ?? process.env.AWS_REGION;
const account = process.env.CDK_DEFAULT_ACCOUNT;
new ThodaSaStack(app, "ThodaSa", {
  env: account && region ? { account, region } : undefined,
  description: "Thoda Sa: Dadi's Winter Kitchen Quest (WeMakeDevs x AWS Builder Center Winter Hacks)",
  alertEmail: app.node.tryGetContext("alertEmail") as string | undefined,
  enableAi: String(app.node.tryGetContext("enableAi")) === "true",
  guardrailId: app.node.tryGetContext("guardrailId") as string | undefined,
  enableNarration: String(app.node.tryGetContext("enableNarration")) === "true",
  enableDigest: String(app.node.tryGetContext("enableDigest")) === "true",
  webUrls: (app.node.tryGetContext("webUrl") as string | undefined)?.split(","),
});
app.synth();
