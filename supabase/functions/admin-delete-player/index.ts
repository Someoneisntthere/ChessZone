// Deploy as the Supabase Edge Function: admin-delete-player
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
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
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return json({ error: "Deletion service is missing Supabase environment configuration." }, 500);

    const caller = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await caller.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

    const { data: role, error: roleError } = await caller.rpc("cz_my_staff_role");
    if (roleError || role !== "admin") return json({ error: "Only a full Admin can permanently delete accounts." }, 403);

    const body = await req.json().catch(() => ({}));
    const targetId = typeof body.target_user === "string" ? body.target_user : "";
    const confirmation = typeof body.confirmation === "string" ? body.confirmation : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) {
      return json({ error: "Invalid player account ID." }, 400);
    }
    if (targetId === authData.user.id) return json({ error: "You cannot delete your own account from the Admin panel." }, 400);

    const { data: users, error: listError } = await caller.rpc("cz_admin_list_users");
    if (listError) return json({ error: "Could not verify the target player. Run the current admin SQL setup." }, 500);
    const target = Array.isArray(users) ? users.find((entry: { id?: string }) => entry.id === targetId) : null;
    if (!target) return json({ error: "Player account was not found or is already deleted." }, 404);
    if (target.role === "admin") return json({ error: "For safety, this tool cannot delete another full Admin account." }, 403);
    if (confirmation !== target.username) return json({ error: "Username confirmation did not match." }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    // Delete dependent online-match rows before Auth. These tables contain
    // RESTRICT foreign keys to auth.users / cz_games and would otherwise make
    // deleteUser return a generic 500.
    const { data: activeGames, error: gamesReadError } = await admin
      .from("cz_games").select("id").or(`white_id.eq.${targetId},black_id.eq.${targetId}`);
    if (gamesReadError) return json({ error: "Could not locate the player's active games: " + gamesReadError.message }, 500);
    const gameIds = Array.isArray(activeGames) ? activeGames.map((g: { id: string }) => g.id) : [];

    const dependentCleanup = [
      admin.from("cz_invites").delete().or(`from_id.eq.${targetId},to_id.eq.${targetId}`),
      admin.from("cz_draw_offers").delete().eq("offered_by", targetId),
    ];
    if (gameIds.length) {
      dependentCleanup.push(admin.from("cz_invites").delete().in("game_id", gameIds));
      dependentCleanup.push(admin.from("cz_games").delete().in("id", gameIds));
    }
    for (const result of await Promise.all(dependentCleanup)) {
      if (result.error && result.error.code !== "42P01") {
        return json({ error: "Could not remove online-game references: " + result.error.message }, 500);
      }
    }

    // Remove saved history, friendships, staff and ban records.
    const cleanups = [
      admin.from("cz_game_history").delete().eq("user_id", targetId),
      admin.from("cz_friends").delete().or(`user_low.eq.${targetId},user_high.eq.${targetId}`),
      admin.from("cz_user_bans").delete().eq("user_id", targetId),
      admin.from("cz_staff_roles").delete().eq("user_id", targetId),
      admin.from("cz_profiles").delete().eq("id", targetId),
    ];
    for (const result of await Promise.all(cleanups)) {
      if (result.error && result.error.code !== "42P01") {
        return json({ error: "Could not clean up player data: " + result.error.message }, 500);
      }
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
    if (deleteError) return json({ error: "ChessZone data was cleaned, but Auth account deletion failed: " + deleteError.message }, 500);
    return json({ success: true, deleted_username: target.username });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected account deletion error." }, 500);
  }
});
