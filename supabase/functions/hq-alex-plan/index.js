const origin = "https://arifabdelilah1-crypto.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const response = (body, status = 200) => Response.json(body, { status, headers });
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const relayUrl = "https://pojvaicmeighnpxaixwa.supabase.co/functions/v1/hq-gemini-relay";

function rpc(name, body) {
  return fetch(supabaseUrl + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
}

function validPlan(plan, team) {
  const names = new Set(team.map((employee) => employee.name));
  const validText = (value, allowEmpty = false) =>
    typeof value === "string" && value.length <= 1200 && (allowEmpty || value.trim().length > 0);
  return validText(plan?.review) && Array.isArray(plan.assignments) &&
    plan.assignments.length >= 1 && plan.assignments.length <= 10 && plan.assignments.every((item) =>
      item && names.has(item.owner) && validText(item.deliverable) &&
      validText(item.acceptance) && validText(item.dependency, true));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return response({ message: "Use POST" }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return response({ message: "Sign in to HQ first." }, 401);
  let runId;
  let usage;
  try {
    const auth = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: authorization },
      signal: AbortSignal.timeout(8000),
    });
    if (!auth.ok) return response({ message: "Sign in to HQ first." }, 401);
    const user = await auth.json();
    let input;
    try { input = await request.json(); } catch { return response({ message: "Invalid request." }, 400); }
    if (input?.approve !== true || input?.nonSensitive !== true || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input.missionId)) {
      return response({ message: "Choose a mission and confirm it contains only non-sensitive information." }, 400);
    }
    const provider = input.provider ?? "gemini";
    if (provider !== "gemini" && provider !== "deepseek") return response({ message: "Choose Gemini or DeepSeek." }, 400);
    const reservation = await rpc("hq_reserve_provider_run", { ceo: user.id, mission: input.missionId, selected_provider: provider });
    const context = await reservation.json();
    if (!reservation.ok) {
      const message = ["42501", "22023"].includes(context.code) ? context.message : "Could not reserve a planning run.";
      return response({ message }, reservation.status === 403 ? 403 : 409);
    }
    runId = context.id;
    const result = await fetch(relayUrl, {
      method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: runId }), signal: AbortSignal.timeout(42000),
    });
    const completion = await result.json();
    if (!result.ok) throw new Error(completion.message || "The Gemini relay failed.");
    usage = completion.usage;
    if (!completion.text) throw new Error("The model did not return a complete plan.");
    const plan = JSON.parse(completion.text);
    if (!validPlan(plan, context.team)) throw new Error("The plan failed validation.");
    plan.review = "CEO review required before dispatch or external actions. " + plan.review;
    const saved = await rpc("hq_finish_alex_run", {
      run_id: runId, proposed: plan,
      input_count: usage?.promptTokenCount ?? null, output_count: usage?.candidatesTokenCount ?? null,
    });
    if (!saved.ok) throw new Error("The plan could not be saved.");
    if (await saved.json() !== "saved") return response({ message: "The mission was closed during the run." }, 409);
    return response({ saved: true });
  } catch (error) {
    if (runId) {
      await rpc("hq_finish_alex_run", {
        run_id: runId, proposed: null,
        input_count: usage?.promptTokenCount ?? null, output_count: usage?.candidatesTokenCount ?? null,
      }).catch(() => {});
    }
    const known = ["The mission and playbook exceed the provider request limit.", "YouTube Control’s DeepSeek key could not be loaded.", "YouTube Control has no DeepSeek key configured.", "DeepSeek quota is unavailable.", "DeepSeek balance is insufficient.", "Gemini balance is insufficient.", "DeepSeek rejected the planning request.", "The provider relay could not complete the request.", "HQ did not authorize this planning run.", "The mission and playbook exceed the Gemini request limit.", "YouTube Control’s Gemini key could not be loaded.", "YouTube Control has no Gemini key configured.", "Gemini quota is unavailable.", "Gemini rejected the planning request.", "The Gemini relay could not complete the request.", "Gemini quota is unavailable. Use the rules-based planner or try again later.", "Mission and instructions are too long for a Gemini planning run.",
      "The model provider could not complete the request.", "The model did not return a complete plan.",
      "The plan failed validation.", "The plan could not be saved."];
    return response({ message: known.includes(error.message) ? error.message : "Alex’s planning request failed." }, 502);
  }
});
