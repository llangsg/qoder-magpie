import { afterEach, test } from "node:test"
import assert from "node:assert/strict"
import { _internal } from "./index.mjs"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("claims the Pro upgrade only after upstream eligibility is true", async () => {
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify(calls.length === 1 ? { eligible: true } : { success: true }), { status: 200 })
  }
  const result = await _internal.proUpgrade({ openapi: "https://openapi.qoder.sh", web: "https://qoder.com" }, { access: "job-token" })
  assert.deepEqual(result, { state: "claimed", credit: 1800 })
  assert.equal(calls.length, 2)
  assert.match(calls[0].url, /pro-upgrade\/eligibility$/)
  assert.match(calls[1].url, /pro-upgrade\/claim$/)
  assert.equal(calls[1].init.method, "POST")
  assert.equal(calls[1].init.headers.Authorization, "Bearer job-token")
  assert.equal(calls[1].init.headers.Origin, "https://qoder.com")
  assert.equal(calls[1].init.headers.Referer, "https://qoder.com/")
  assert.equal(calls[1].init.body, "{}")
})

test("does not claim when upstream eligibility is false", async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return new Response(JSON.stringify({ eligible: false }), { status: 200 })
  }
  const result = await _internal.proUpgrade({ openapi: "https://openapi.qoder.sh", web: "https://qoder.com" }, { access: "job-token" })
  assert.deepEqual(result, { state: "ineligible" })
  assert.equal(calls, 1)
})

test("treats an already-claimed response as idempotent", async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return calls === 1
      ? new Response(JSON.stringify({ eligible: true }), { status: 200 })
      : new Response(JSON.stringify({ message: "ALREADY_CLAIMED" }), { status: 409 })
  }
  const result = await _internal.proUpgrade({ openapi: "https://openapi.qoder.sh", web: "https://qoder.com" }, { access: "job-token" })
  assert.deepEqual(result, { state: "already" })
})

test("treats an unavailable eligibility endpoint as inactive", async () => {
  globalThis.fetch = async () => new Response("", { status: 404 })
  const result = await _internal.proUpgrade({ openapi: "https://openapi.qoder.sh", web: "https://qoder.com" }, { access: "job-token" })
  assert.deepEqual(result, { state: "inactive" })
})

test("does not report a rejected claim as successful", async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return calls === 1
      ? new Response(JSON.stringify({ eligible: true }), { status: 200 })
      : new Response(JSON.stringify({ success: false, message: "not eligible" }), { status: 200 })
  }
  const result = await _internal.proUpgrade({ openapi: "https://openapi.qoder.sh", web: "https://qoder.com" }, { access: "job-token" })
  assert.equal(result.state, "failed")
  assert.match(result.message, /not eligible/)
})
