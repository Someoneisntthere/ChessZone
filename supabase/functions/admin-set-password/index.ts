// Deploy as the Supabase Edge Function: admin-set-password
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in as an administrator first." }, 401);
    const token = authorization.slice(7);
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json({ error: "Password service is missing its Supabase environment configuration." }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

    const { data: role, error: roleError } = await userClient.rpc("cz_my_staff_role");
    if (roleError) return json({ error: "Could not verify administrator permissions. Run the latest supabase-admin-setup.sql." }, 403);
    if (role !== "admin") return json({ error: "Only a full Admin can change another user's password." }, 403);

    const body = await req.json();
    const targetUser = typeof body.target_user === "string" ? body.target_user : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUser)) {
      return json({ error: "Choose a valid player account." }, 400);
    }
    if (targetUser === userData.user.id) return json({ error: "Use account settings to change your own password." }, 400);
    if (password.length < 8 || password.length > 72) return json({ error: "Password must be between 8 and 72 characters." }, 400);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: updateError } = await adminClient.auth.admin.updateUserById(targetUser, { password });
    if (updateError) return json({ error: updateError.message }, 400);
    return json({ success: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected password service error." }, 500);
  }
});
