// Password gate. Runs before every request, page files included.
// Needs two Cloudflare secrets: CHECKLIST_PASSWORD and SESSION_SECRET (see README.md).

const COOKIE = "__Host-checklist";
const DAYS = 400; // the longest a browser keeps a cookie. Renewed on every visit, so the login does not run out in practice
// The page keeps its script and styles inline, and uses Google Fonts and the Open-Meteo weather service.
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; connect-src 'self' https://api.open-meteo.com; img-src 'self' data:; " +
  "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const enc = new TextEncoder();

// Files the login screen itself needs. Nothing here says anything about the lists.
const isPublic = (p) => ["/handover.js", "/login.css", "/robots.txt"].includes(p);

const hmacKey = (text) =>
  crypto.subtle.importKey("raw", enc.encode(text), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (s) => (/^[0-9a-f]{64}$/.test(s) ? Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16)) : null);

// The key depends on the password too, so changing the password signs every device out.
const sessionKey = (env) => hmacKey(env.SESSION_SECRET + "\n" + env.CHECKLIST_PASSWORD);

async function newSession(env) {
  const expires = String(Date.now() + DAYS * 864e5);
  return expires + "." + toHex(await crypto.subtle.sign("HMAC", await sessionKey(env), enc.encode(expires)));
}

async function hasSession(request, env) {
  const cookie = (request.headers.get("Cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!cookie) return false;
  const [expires, sig] = cookie.slice(COOKIE.length + 1).split(".");
  const bytes = fromHex(sig || "");
  if (!bytes || !/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  return crypto.subtle.verify("HMAC", await sessionKey(env), bytes, enc.encode(expires));
}

async function passwordMatches(given, env) {
  // Comparing signatures instead of text keeps the timing independent of the password.
  const key = await hmacKey(env.SESSION_SECRET);
  const right = await crypto.subtle.sign("HMAC", key, enc.encode(env.CHECKLIST_PASSWORD));
  return crypto.subtle.verify("HMAC", key, right, enc.encode(given));
}

function secure(response) {
  const r = new Response(response.body, response);
  r.headers.set("Content-Security-Policy", CSP);
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("Referrer-Policy", "no-referrer");
  r.headers.set("X-Robots-Tag", "noindex, nofollow");
  return r;
}

const setCookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;

function loginPage(message = "", status = 200) {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#000000">
<title>My Checklist Dashboard</title>
<script src="/handover.js"></script><link rel="stylesheet" href="/login.css">
</head><body><main>
<h1>Checklist</h1>
<form method="post" action="/login">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus${message ? ' aria-invalid="true" aria-describedby="error"' : ""}>
${message ? `<p id="error" role="alert">${message}</p>` : ""}
<button>Open the checklist</button>
</form></main></body></html>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function handle({ request, env, next }) {
  const { pathname } = new URL(request.url);
  if (!env.CHECKLIST_PASSWORD || !env.SESSION_SECRET) {
    return new Response("The checklist is locked because its password is not set up in Cloudflare.", { status: 503 });
  }
  const redirect = (to, cookie) =>
    new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", ...(cookie && { "Set-Cookie": cookie }) } });

  if (isPublic(pathname)) return next();

  if (pathname === "/login") {
    if (request.method !== "POST") return redirect("/");
    const form = await request.formData().catch(() => null);
    const given = form && form.get("password");
    if (typeof given === "string" && given.length < 200 && (await passwordMatches(given, env))) {
      return redirect("/", setCookie(await newSession(env), DAYS * 86400));
    }
    await new Promise((done) => setTimeout(done, 1000)); // slows down guessing
    return loginPage("That password is not right. Try again.", 401);
  }

  if (pathname === "/logout" && request.method === "POST") return redirect("/", setCookie("", 0));

  if (!(await hasSession(request, env))) {
    const wantsPage = (request.headers.get("Accept") || "").includes("text/html");
    return wantsPage ? loginPage("", 401) : new Response("Password required", { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const page = await next();
  const response = new Response(page.body, page);
  response.headers.set("Cache-Control", "private, no-cache"); // never kept by shared caches
  if (pathname === "/") response.headers.append("Set-Cookie", setCookie(await newSession(env), DAYS * 86400));
  return response;
}

export async function onRequest(context) {
  return secure(await handle(context));
}
