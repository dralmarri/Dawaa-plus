#!/usr/bin/env node
// App Store Connect helper for Dawaa+ (no dependencies).
//
//   node scripts/asc.mjs status
//       Latest store versions, builds and review submissions.
//   node scripts/asc.mjs submit <version> <build> [--confirm]
//       Create the store version if needed, set What's New from
//       release-notes/<version>/<locale>.txt, attach the build and submit it
//       for App Review. Without --confirm it only checks and prints the plan.
//
// Credentials: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, or the owner's
// ~/Keys/muslim-routine/asc.env.
import { createPrivateKey, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_ID = "6759831259"; // Dawaa+, dev.a0.apps.mymeds539
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const env = { ...process.env };
const envFile = join(homedir(), "Keys/muslim-routine/asc.env");
if (!env.ASC_KEY_ID && existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^(ASC_\w+)="?([^"]*)"?$/);
    if (m) env[m[1]] = m[2].replace("$HOME", homedir());
  }
}

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: "ES256", kid: env.ASC_KEY_ID, typ: "JWT" })}.${b64({
    iss: env.ASC_ISSUER_ID, iat: now, exp: now + 900, aud: "appstoreconnect-v1",
  })}`;
  const key = createPrivateKey(readFileSync(env.ASC_KEY_PATH));
  return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

async function api(method, path, data) {
  const res = await fetch(`https://api.appstoreconnect.apple.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: data && JSON.stringify({ data }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}\n${text}`);
  return text ? JSON.parse(text) : {};
}

async function status() {
  const versions = await api("GET", `/apps/${APP_ID}/appStoreVersions?limit=3`);
  for (const v of versions.data) console.log(`version ${v.attributes.versionString}  ${v.attributes.appVersionState}`);
  const builds = await api("GET", `/builds?filter[app]=${APP_ID}&sort=-uploadedDate&limit=4&include=preReleaseVersion`);
  for (const b of builds.data) {
    const pre = builds.included?.find((i) => i.id === b.relationships.preReleaseVersion.data?.id);
    console.log(`build   ${pre?.attributes.version} (${b.attributes.version})  ${b.attributes.processingState}  ${b.attributes.uploadedDate}`);
  }
  const subs = await api("GET", `/reviewSubmissions?filter[app]=${APP_ID}&limit=5`);
  for (const s of subs.data) console.log(`review  ${s.attributes.state}  ${s.attributes.submittedDate ?? "not submitted"}`);
}

async function submit(version, build, confirm) {
  const found = await api("GET", `/builds?filter[app]=${APP_ID}&filter[version]=${build}&filter[preReleaseVersion.version]=${version}`);
  const b = found.data[0];
  if (!b) throw new Error(`Build ${version} (${build}) is not in App Store Connect.`);
  if (b.attributes.processingState !== "VALID") throw new Error(`Build is ${b.attributes.processingState}; wait until it is VALID.`);

  const note = (locale) => {
    const file = join(ROOT, "release-notes", version, `${locale}.txt`);
    if (!existsSync(file)) throw new Error(`Missing ${file}`);
    return readFileSync(file, "utf8").trim();
  };
  const notes = { "ar-SA": note("ar-SA"), "en-US": note("en-US") };

  const all = await api("GET", `/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=10`);
  let v = all.data.find((x) => x.attributes.versionString === version);
  const editable = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];
  if (v && !editable.includes(v.attributes.appVersionState)) throw new Error(`Version ${version} is ${v.attributes.appVersionState}.`);

  console.log(`${v ? "Update" : "Create"} version ${version}, attach build ${build}, submit for App Review.`);
  for (const [locale, text] of Object.entries(notes)) console.log(`\n[${locale}]\n${text}`);
  if (!confirm) return console.log("\nDry run. Add --confirm to submit.");

  v ??= (await api("POST", "/appStoreVersions", {
    type: "appStoreVersions",
    attributes: { platform: "IOS", versionString: version, releaseType: "AFTER_APPROVAL" },
    relationships: { app: { data: { type: "apps", id: APP_ID } } },
  })).data;

  const locs = await api("GET", `/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
  for (const l of locs.data) {
    const whatsNew = notes[l.attributes.locale];
    if (!whatsNew) throw new Error(`No What's New for store language ${l.attributes.locale}.`);
    await api("PATCH", `/appStoreVersionLocalizations/${l.id}`, { type: "appStoreVersionLocalizations", id: l.id, attributes: { whatsNew } });
  }
  await api("PATCH", `/appStoreVersions/${v.id}/relationships/build`, { type: "builds", id: b.id });

  // Reuse a draft submission left by an interrupted run.
  const drafts = await api("GET", `/reviewSubmissions?filter[app]=${APP_ID}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`);
  const sub = drafts.data[0] ?? (await api("POST", "/reviewSubmissions", {
    type: "reviewSubmissions",
    attributes: { platform: "IOS" },
    relationships: { app: { data: { type: "apps", id: APP_ID } } },
  })).data;
  const items = await api("GET", `/reviewSubmissions/${sub.id}/items`);
  if (!items.data.length) {
    await api("POST", "/reviewSubmissionItems", {
      type: "reviewSubmissionItems",
      relationships: {
        reviewSubmission: { data: { type: "reviewSubmissions", id: sub.id } },
        appStoreVersion: { data: { type: "appStoreVersions", id: v.id } },
      },
    });
  }
  const done = await api("PATCH", `/reviewSubmissions/${sub.id}`, { type: "reviewSubmissions", id: sub.id, attributes: { submitted: true } });
  console.log(`\nSubmitted: ${done.data.attributes.state}`);
}

const [cmd, version, build, flag] = process.argv.slice(2);
try {
  if (cmd === "status") await status();
  else if (cmd === "submit" && version && build) await submit(version, build, flag === "--confirm");
  else throw new Error("Usage: asc.mjs status | submit <version> <build> [--confirm]");
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
