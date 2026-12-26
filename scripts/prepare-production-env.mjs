// Copy only approved public settings from private staging configuration.
// No provider requests, credential output, or overwrite of an existing file.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { validateDemoConfiguration } from "./check-deployment.mjs";

const [source, destination, site, ...extra] = process.argv.slice(2);
const root = fileURLToPath(new URL("../", import.meta.url));

try {
  if (!source || !destination || !site || extra.length) {
    throw new Error("Usage: node scripts/prepare-production-env.mjs <private staging.env> <new private production.env> <production HTTPS origin>");
  }
  const output = resolve(destination);
  const location = relative(root, output);
  if (!location || (!location.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) && location !== ".." && !isAbsolute(location))) {
    throw new Error("The production configuration must be outside the repository.");
  }
  const staging = parseEnv(readFileSync(source, "utf8"));
  if (validateDemoConfiguration(staging, "preview").length) {
    throw new Error("Staging configuration did not pass validation. No file was written.");
  }
  const env = {
    NOVAMART_DEPLOYMENT_PROFILE: "demo",
    NOVAMART_PUBLIC_RELEASE_APPROVED: "true",
    NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF: staging.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF,
    NOVAMART_DEMO_SUPABASE_PROJECT_REF: staging.NOVAMART_DEMO_SUPABASE_PROJECT_REF,
    NEXT_PUBLIC_SUPABASE_URL: staging.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: staging.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NOVAMART_DEMO_SITE_URL: site,
    NOVAMART_PAYMENT_CALLBACK_URL: site.replace(/\/$/, "") + "/checkout/payment",
    NOVAMART_ENABLE_ORDER_PREPARATION: "false",
    NOVAMART_ENABLE_TEST_PAYMENTS: "false",
    NOVAMART_ENABLE_TEST_INVENTORY: "false",
    NOVAMART_ENABLE_TEST_WEBHOOKS: "false",
    NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE: "false",
    NOVAMART_ENABLE_TEST_RECEIPT_EMAILS: "false",
  };
  if (validateDemoConfiguration(env, "production").length ||
      new URL(site).origin === new URL(staging.NOVAMART_DEMO_SITE_URL).origin) {
    throw new Error("Production configuration invalid or staging and production origins match. No file was written.");
  }
  writeFileSync(output, Object.entries(env).map(([name, value]) => name + "=" + value).join("\n") + "\n", {
    encoding: "utf8", flag: "wx", mode: 0o600,
  });
  console.log("PASS: private browse-only production configuration created. No credentials were printed.");
} catch (error) {
  console.error(error?.code === "EEXIST" ? "Production file already exists. Review it privately; no existing file was overwritten."
    : error?.code ? "Could not read or write the private configuration. Check the file paths and permissions."
    : error?.message);
  process.exitCode = 1;
}
