// The demo's front page: one button that makes the real requests (402, pay, 200) and shows them.
// Server-rendered, no framework, one inline script under a CSP nonce. The script talks to this Worker only.
import { FAUCET_SATS } from "./faucet";

const REPO = "https://github.com/Spider333/cashu-paywall";

const CSS = `
:root{color-scheme:light dark;--bg:#eaf0ec;--ink:#10231a;--soft:#4c6156;--line:#bccbc2;--accent:#08724a;--on:#fff;--bad:#a3260f;--code:#dde7e0}
@media (prefers-color-scheme:dark){:root{--bg:#0e1a14;--ink:#e6efe9;--soft:#9db2a6;--line:#2d4338;--accent:#4fcf95;--on:#07140d;--bad:#ff9a80;--code:#182a21}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main,footer{max-width:70rem;margin:0 auto;padding:0 1.5rem}
a{color:inherit;text-underline-offset:.2em;text-decoration-thickness:1px}a:hover{color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.86em;overflow-wrap:anywhere}
h1{font-size:clamp(2.2rem,4.2vw,3.2rem);line-height:1.05;letter-spacing:-.03em;margin:0 0 1.2rem;text-wrap:balance}h1 span{display:block}
h2{font-size:1.65rem;line-height:1.2;letter-spacing:-.02em;margin:0 0 .8rem}
p{margin:0 0 1rem;max-width:36rem}.soft{color:var(--soft)}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:3rem;align-items:start;padding:4.5rem 0 3rem}
.status{font-weight:800;font-size:clamp(8rem,23vw,17rem);line-height:1;font-variant-numeric:tabular-nums;display:flex;height:1em;transition:color .3s ease-out}
.d{overflow:hidden;height:1em;padding-right:.02em;margin-right:-.03em}.d:last-child{margin:0}.d span{display:block;height:1em;transition:transform .55s cubic-bezier(.2,.8,.2,1)}
.d:nth-child(2) span{transition-delay:.06s}.d:nth-child(3) span{transition-delay:.12s}
.paid .status{color:var(--accent)}.paid .d span{transform:translateY(-100%)}
.under{min-height:5.6rem;margin-top:1rem;font-size:1.2rem}.under strong{display:block;font-size:1.35rem;line-height:1.3}
.acts{display:flex;flex-wrap:wrap;gap:.75rem;margin:1.6rem 0 1.8rem}
button{font:inherit;font-weight:650;min-height:3rem;padding:.6rem 1.3rem;border-radius:.5rem;border:2px solid var(--accent);background:var(--accent);color:var(--on);cursor:pointer;transition:transform .15s ease-out,opacity .15s ease-out}
button:active{transform:scale(.97)}button:disabled{opacity:.55;cursor:default}
button.alt{background:transparent;color:var(--ink);border-color:var(--line)}button.alt:hover:enabled{border-color:var(--accent)}
.sats{display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.7rem}
.sats i{width:.9rem;height:.9rem;border-radius:50%;border:2px solid var(--line);transition:transform .25s ease-out,background-color .25s ease-out,border-color .25s ease-out}
.sats .yours{border-color:var(--accent);background:var(--accent)}.sats .api{border-color:var(--ink);background:var(--ink);transform:scale(.8)}.sats .fee{border-color:var(--soft);transform:scale(.45)}
.steps{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.steps li{display:grid;grid-template-columns:minmax(0,15rem) minmax(0,1fr) 5rem;gap:.3rem 1.5rem;padding:1rem 0;border-bottom:1px solid var(--line);color:var(--soft);transition:color .25s ease-out}
.steps li.on{color:var(--ink)}.steps b{font-weight:650}.steps code{display:block}.steps .t{text-align:right;font-variant-numeric:tabular-nums}
.steps li.bad .r{color:var(--bad)}.enter{animation:in .25s ease-out}@keyframes in{from{opacity:0;transform:translateY(8px)}}
section{padding:3.5rem 0 0}.two{display:grid;grid-template-columns:1fr 1fr;gap:3rem}.two>div{min-width:0}
pre{background:var(--code);padding:1.1rem 1.2rem;border-radius:.6rem;margin:0 0 1rem;white-space:pre-wrap;line-height:1.6}
footer{padding-top:4rem;padding-bottom:3rem;display:flex;flex-wrap:wrap;gap:.6rem 1.6rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[hidden]{display:none!important}
@media (max-width:760px){.hero{grid-template-columns:minmax(0,1fr);gap:1.8rem;padding:2.5rem 0 1rem}.two{grid-template-columns:minmax(0,1fr)}.status{font-size:42vw}.sats{max-width:12.8rem}h2{margin-top:1rem}.steps li{grid-template-columns:minmax(0,1fr) auto}.steps .r{grid-column:1/-1;grid-row:2}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

// Plain browser JavaScript. No backticks or template placeholders in here: it sits inside a template string.
const SCRIPT = `
(() => {
  const $ = (id) => document.getElementById(id);
  const price = Number(document.body.dataset.price), given = Number(document.body.dataset.given);
  const cut = (s, n) => (s.length > n ? s.slice(0, n) + "\\u2026" : s);
  let key = null, spent = 0, fee = 0, left = 0; // spent and fee: by this page only; left: always from the server

  const dots = [];
  for (let i = 0; i < given; i++) dots.push($("sats").appendChild(document.createElement("i")));
  let unsure = false, back = false;
  const paint = (text) => {
    dots.forEach((d, i) => (d.className = i < left ? "yours" : i < left + spent ? "api" : i < left + spent + fee ? "fee" : ""));
    // The key works outside this page too, so the rest is named, not guessed at.
    const other = given - left - spent - fee;
    const rest = other > 0 ? ", " + other + (unsure ? " unaccounted for" : " used elsewhere") : other < 0 ? ", " + -other + " added elsewhere" : "";
    $("legend").textContent = text || left + (back ? " back in your hands, " : " left, ") + spent + " paid to the API, " + fee + " in fees to the mint" + rest;
  };

  const row = (title, idle) => {
    const li = document.createElement("li");
    const b = document.createElement("b"), r = document.createElement("div"), t = document.createElement("span");
    b.textContent = title; r.className = "r"; t.className = "t"; r.textContent = idle || "";
    li.append(b, t, r); li.insertBefore(r, t);
    $("steps").append(li);
    return {
      start() { li.className = "on"; r.textContent = "\\u2026"; },
      done(lines, ms) {
        li.className = "on"; r.textContent = "";
        lines.forEach((l) => { const c = document.createElement("code"); c.textContent = l; r.append(c); });
        t.textContent = ms + " ms";
      },
      fail(msg) { li.className = "on bad"; r.textContent = msg; },
      enter() { li.classList.add("enter"); return this; },
    };
  };
  const call = async (path, init) => {
    const t0 = performance.now();
    let res;
    try { res = await fetch(path, Object.assign({ cache: "no-store" }, init)); }
    catch (e) { throw new Error("No connection to the demo server. Check your network and try again."); }
    const body = await res.json().catch(() => ({}));
    return { res, body, ms: Math.round(performance.now() - t0) };
  };
  const expect = (r, status) => {
    if (r.res.status !== status) throw Object.assign(new Error(r.body.error || "The server answered " + r.res.status + "."), { code: r.body.code });
    return r;
  };

  let rows;
  const reset = () => {
    key = null; spent = fee = left = 0; unsure = back = false;
    $("steps").textContent = "";
    rows = [
      row("Ask without paying", "The server names its price."),
      row("Get test money", "The demo hands you " + given + " test sats."),
      row("Ask again, with ecash", "The payment travels in the request itself."),
    ];
    document.body.classList.remove("paid");
    $("sr").textContent = "";
    $("answer").hidden = true; $("rest").hidden = false;
    $("again").hidden = $("refund").hidden = $("agent").hidden = true;
    paint("You start with nothing");
  };
  const show = (fact) => {
    $("fact").textContent = "NUT-" + String(fact.nut).padStart(2, "0") + ": " + fact.title;
    $("facturl").href = fact.url;
    $("answer").hidden = false; $("rest").hidden = true;
  };
  const buttons = (canAct) => {
    $("again").hidden = !canAct || left < price; $("refund").hidden = !canAct || left < 2;
    $("agent").hidden = !canAct || left < price;
  };
  let busy = false;
  const run = async (btn, label, work) => {
    if (busy) return;
    busy = true;
    const all = [$("pay"), $("again"), $("refund")], old = btn.textContent;
    all.forEach((b) => (b.disabled = true)); btn.textContent = label;
    let next = old;
    try { next = (await work()) || old; }
    finally {
      busy = false; all.forEach((b) => (b.disabled = false)); btn.textContent = next;
      (btn.hidden ? $("pay") : btn).focus({ preventScroll: true });
    }
  };

  $("pay").addEventListener("click", () => run($("pay"), "Paying\\u2026", async () => {
    reset();
    let at = rows[0];
    try {
      at.start();
      const ask = expect(await call("/api/nut-fact"), 402);
      at.done(["GET /api/nut-fact", "402 Payment Required, " + ask.body.price_sats + " sats", "X-Cashu: " + cut(ask.res.headers.get("X-Cashu") || "", 44)], ask.ms);
      at = rows[1]; at.start();
      const got = expect(await call("/demo/token", { method: "POST" }), 200);
      const token = got.body.token;
      at.done([got.body.amount_sats + " test sats from testnut", cut(token, 44)], got.ms);
      left = got.body.amount_sats; paint(left + " test sats, all yours");
      at = rows[2]; at.start();
      const ok = expect(await call("/api/nut-fact", { headers: { "X-Cashu": token } }), 200);
      key = ok.res.headers.get("X-Ecash-Key");
      left = Number(ok.res.headers.get("X-Ecash-Balance")); spent = price; fee = got.body.amount_sats - left - spent;
      at.done(["GET /api/nut-fact", "X-Cashu: " + cut(token, 44), "200 OK, " + left + " sats of change on a new key"], ok.ms);
      document.body.classList.add("paid");
      show(ok.body); paint(); buttons(true);
      $("cmd").textContent = "claude mcp add --transport http nut-facts " + location.origin + "/mcp --header \\"Authorization: Bearer " + key + "\\"";
      $("sr").textContent = "Paid. The server answered 200.";
      return "Start over";
    } catch (e) { at.fail(e.message); $("sr").textContent = e.message; return "Try again"; }
  }));

  $("again").addEventListener("click", () => run($("again"), "Asking\\u2026", async () => {
    const at = row("Spend the change").enter();
    at.start();
    try {
      const r = expect(await call("/api/nut-fact", { headers: { Authorization: "Bearer " + key } }), 200);
      left = Number(r.res.headers.get("X-Ecash-Balance")); spent += price;
      at.done(["GET /api/nut-fact", "Authorization: Bearer " + cut(key, 14), "200 OK, " + left + " sats left, no call to the mint"], r.ms);
      show(r.body); paint(); buttons(true);
      $("sr").textContent = "Paid again. " + left + " sats left.";
    } catch (e) { at.fail(e.message); $("sr").textContent = e.message; }
  }));

  $("refund").addEventListener("click", () => run($("refund"), "Refunding\\u2026", async () => {
    const at = row("Refund the rest").enter();
    at.start();
    try {
      const r = expect(await call("/ecash/refund", { method: "POST", headers: { Authorization: "Bearer " + key } }), 200);
      at.done(["POST /ecash/refund", "A fresh token worth " + r.body.amount_sats + " sats", cut(r.body.token, 44)], r.ms);
      left = r.body.amount_sats; fee += r.body.fee_sats; back = true; unsure = false;
      paint();
      buttons(false);
      $("sr").textContent = left + " sats refunded.";
    } catch (e) {
      let msg = e.message;
      const now = await call("/ecash/balance", { headers: { Authorization: "Bearer " + key } }).catch(() => null);
      if (e.code === "ECASH_NOTHING_TO_REFUND") {
        if (!unsure) msg = "Nothing to refund: this key is empty. It was spent or refunded elsewhere.";
      } else if (!now || now.res.status !== 200 || now.body.balance_sats < left) {
        // The reply may be lost, or the mint may have dropped out halfway. The page cannot tell which.
        unsure = true;
        msg += " The outcome of this refund is unknown. If it did not go through, a recovery job puts the sats back on your key, usually within half an hour.";
      }
      if (now && now.res.status === 200) left = now.body.balance_sats;
      paint(); buttons(true);
      if (unsure) $("agent").hidden = false; // keeps the key on screen
      at.fail(msg); $("sr").textContent = msg;
    }
  }));

  reset();
})();
`;

export function demoPage(origin: string, priceSats: number): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>cashu-paywall: pay for one API call</title>
<meta name="description" content="Buy one API answer for ${priceSats} test sats in ecash. No account, no card.">
<style nonce="${nonce}">${CSS}</style></head>
<body data-price="${priceSats}" data-given="${FAUCET_SATS}"><main>
<div class="hero">
<div>
<h1><span>Pay for one API call.</span> <span>No account, no card.</span></h1>
<p>This API sells facts about the Cashu protocol for ${priceSats} sats each. Press the button and your browser pays for one in ecash.</p>
<div class="acts"><button id="pay" type="button">Pay ${priceSats} test sats</button>
<button id="again" type="button" class="alt" hidden>Ask again</button>
<button id="refund" type="button" class="alt" hidden>Refund the rest</button></div>
<div id="sats" class="sats" aria-hidden="true"></div>
<p id="legend" class="soft"></p>
<noscript><p>The button needs JavaScript. Without it, try <code>curl -i ${origin}/api/nut-fact</code></p></noscript>
</div>
<div>
<div class="status" aria-hidden="true"><div class="d"><span>4</span><span>2</span></div><div class="d"><span>0</span><span>0</span></div><div class="d"><span>2</span><span>0</span></div></div>
<div class="under"><p id="rest">Payment Required. An HTTP status code reserved since the 1990s, now with a way to pay.</p>
<p id="answer" hidden><strong id="fact"></strong><a id="facturl" href="${REPO}">Read the spec</a></p></div>
</div>
</div>
<p id="sr" class="sr" role="status"></p>
<h2>What your browser sends</h2>
<ol id="steps" class="steps"></ol>

<section id="agent" hidden><h2>Give the rest to your AI agent</h2>
<p>The change sits on a key that also works over MCP. Add it to Claude Code and ask for a nut fact.</p>
<pre id="cmd"></pre></section>

<section class="two">
<div><h2>Put a price on your own API</h2>
<p>Wrap a route on Cloudflare Workers. MCP tools work the same way.</p>
<pre>npm install cashu-paywall

paywall.protect(handler, { priceSats: ${priceSats} })</pre></div>
<div><h2>Built for the bad day</h2>
<p>Every payment is written down before the mint is called. If the server crashes or the mint drops out halfway, a recovery job finishes the payment later.</p>
<p><a href="${REPO}/blob/main/docs/how-it-works.md">How recovery works</a></p></div>
</section>
</main>
<footer class="soft"><a href="${REPO}">GitHub</a><a href="https://www.npmjs.com/package/cashu-paywall">npm</a><a href="/ecash">Top-up page</a><span>Test sats only, worth nothing. The library is not audited.</span></footer>
<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      Vary: "Accept",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
