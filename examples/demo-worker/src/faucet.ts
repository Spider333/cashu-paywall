// Free test sats for the demo page: mints a small testnut token. testnut's Lightning is fake (its invoices pay
// themselves), so the token is worth nothing. Refuses to run against any other mint.
import { Mint, MintQuoteState, Wallet, getEncodedToken } from "@cashu/cashu-ts";
// cashu-ts's own transport asks for redirect: "error", which Workers refuse. Reuse the library's (not a public export).
import { createMintRequest } from "../../../src/core/mint-request";
import type { Env } from "./paywall";

const TESTNUT = "https://testnut.cashu.space";
export const FAUCET_SATS = 20;
const WAIT_MS = 15_000;

const fail = (status: number, error: string, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** The limiter's key is an HMAC, so no raw IP reaches it (as in the library). */
async function limiterKey(env: Env, ip: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(env.ECASH_KEY_PEPPER),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`faucet:${ip}`)));
  return `faucet:${Array.from(mac.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export const faucetEnabled = (mints: readonly string[]) => mints.includes(TESTNUT);

export async function faucet(request: Request, env: Env, mints: readonly string[]): Promise<Response> {
  if (!faucetEnabled(mints)) return fail(404, "No test sats here: this server does not accept the testnut mint.");
  if (request.method !== "POST") return fail(405, "Use POST.", { Allow: "POST" });
  if (env.ECASH_RL) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const { success } = await env.ECASH_RL.limit({ key: await limiterKey(env, ip) });
    if (!success)
      return fail(429, "Too many test tokens from your network. Try again in a minute.", { "Retry-After": "60" });
  }
  try {
    const wallet = new Wallet(new Mint(TESTNUT, { customRequest: createMintRequest(fetch) }), {
      denominationTarget: 1,
    });
    await wallet.loadMint();
    const quote = await wallet.createMintQuoteBolt11(FAUCET_SATS);
    const started = Date.now();
    while ((await wallet.checkMintQuoteBolt11(quote.quote)).state === MintQuoteState.UNPAID) {
      if (Date.now() - started > WAIT_MS) throw new Error("testnut did not pay its own invoice in time");
      await new Promise((r) => setTimeout(r, 500));
    }
    const proofs = await wallet.mintProofsBolt11(FAUCET_SATS, quote.quote);
    const token = getEncodedToken({ mint: TESTNUT, proofs, unit: "sat" });
    return Response.json({ token, amount_sats: FAUCET_SATS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.log(JSON.stringify({ event: "demo_faucet_failed", error: e instanceof Error ? e.name : "unknown" }));
    return fail(503, "The test mint did not answer. Try again in a moment.", { "Retry-After": "30" });
  }
}
