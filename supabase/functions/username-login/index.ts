import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getApiKey(keysVariable: string, legacyVariable: string) {
  const keysJson = Deno.env.get(keysVariable);
  if (keysJson) {
    const keys = JSON.parse(keysJson) as Record<string, unknown>;
    const key = keys.default ?? Object.values(keys).find((value) => typeof value === "string");
    if (typeof key === "string" && key.length > 0) return key;
    throw new Error(`No usable key found in ${keysVariable}.`);
  }

  const legacyKey = Deno.env.get(legacyVariable);
  if (legacyKey) return legacyKey;
  throw new Error(`Missing ${keysVariable}.`);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { message: "Method not allowed." });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4096) {
    return jsonResponse(413, { message: "Request is too large." });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { message: "Invalid request." });
  }

  if (!body || typeof body !== "object") {
    return jsonResponse(400, { message: "Invalid request." });
  }

  const input = body as Record<string, unknown>;
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username) || password.length === 0 || password.length > 1024) {
    return jsonResponse(401, { message: "Tên đăng nhập hoặc mật khẩu không chính xác." });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");

    const publishableKey = getApiKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
    const secretKey = getApiKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
    const clientOptions = {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    };
    const adminClient = createClient(supabaseUrl, secretKey, clientOptions);
    const authClient = createClient(supabaseUrl, publishableKey, clientOptions);

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("username", username)
      .maybeSingle();

    if (profileError) {
      console.error("Username lookup failed.", profileError.code);
      return jsonResponse(503, { message: "Username login service unavailable." });
    }
    if (!profile) {
      return jsonResponse(401, { message: "Tên đăng nhập hoặc mật khẩu không chính xác." });
    }

    const { data: userData, error: userError } = await adminClient.auth.admin.getUserById(profile.id);
    if (userError) {
      console.error("Username account lookup failed.", userError.status);
      return jsonResponse(503, { message: "Username login service unavailable." });
    }
    const email = userData.user.email;
    if (!email) return jsonResponse(401, { message: "Tên đăng nhập hoặc mật khẩu không chính xác." });

    const { data: authData, error: authError } = await authClient.auth.signInWithPassword({ email, password });
    if (authError?.status === 429) {
      return jsonResponse(429, { message: "Too many sign-in attempts." });
    }
    if (authError || !authData.session) {
      return jsonResponse(401, { message: "Tên đăng nhập hoặc mật khẩu không chính xác." });
    }

    return jsonResponse(200, {
      session: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      },
    });
  } catch (error) {
    console.error("Username login service failed.", error instanceof Error ? error.message : "Unknown error.");
    return jsonResponse(503, { message: "Username login service unavailable." });
  }
});
