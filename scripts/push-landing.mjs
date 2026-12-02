// Push local landing pages (data/landingPages.ts) up to Supabase so the DB
// (source of truth the build pulls from) matches local edits.
//
//   ADMIN_EMAIL=… ADMIN_PASSWORD=… npx tsx scripts/push-landing.mjs
//
// Authenticates as the admin user (RLS allows that user to write) — no
// service/secret key needed. Upserts every landing page row on `slug`.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { landingPages } from "../data/landingPages.ts";

const here = dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  try {
    const raw = readFileSync(join(here, "..", ".env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
}
loadEnv();

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;

if (!URL || !ANON || !EMAIL || !PASSWORD) {
  console.error("✗ Need NEXT_PUBLIC_SUPABASE_URL/ANON_KEY (.env.local) + ADMIN_EMAIL + ADMIN_PASSWORD env vars.");
  process.exit(1);
}

async function run() {
  const auth = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const authJson = await auth.json();
  if (!authJson.access_token) throw new Error(`login failed: ${JSON.stringify(authJson)}`);

  const rows = Object.values(landingPages).map((p, i) => ({
    slug: p.slug,
    nav_label: p.navLabel,
    eyebrow: p.eyebrow,
    meta_title: p.metaTitle,
    meta_description: p.metaDescription,
    h1_lead: p.h1Lead,
    h1_highlight: p.h1Highlight,
    lead: p.lead,
    intro: p.intro,
    benefits_heading: p.benefitsHeading,
    benefits: p.benefits,
    sector: p.sector ?? null,
    faq_heading: p.faqHeading ?? null,
    faqs: p.faqs,
    related: p.related,
    published: true,
    sort_order: i,
  }));

  const res = await fetch(`${URL}/rest/v1/sunprime_landing_pages`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${authJson.access_token}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`upsert failed: ${res.status} ${await res.text()}`);
  console.log(`✓ Pushed ${rows.length} landing pages to Supabase.`);
}

run().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
