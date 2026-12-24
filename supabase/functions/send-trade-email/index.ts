import { createClient } from "npm:@supabase/supabase-js@2.33.0";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEDUPE_WINDOW_MS = 60 * 1000;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_EMAILS_PER_WINDOW = 5;

const recentDedupe = new Map<string, number>();
const callerBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneCaches(now: number): void {
  if (recentDedupe.size > 500) {
    for (const [key, expiresAt] of recentDedupe) {
      if (expiresAt <= now) recentDedupe.delete(key);
    }
  }
  if (callerBuckets.size > 500) {
    for (const [key, bucket] of callerBuckets) {
      if (bucket.resetAt <= now) callerBuckets.delete(key);
    }
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

interface TradeEmailPayload {
  type?: "request" | "accepted" | "rejected";
  league_id?: string;
  recipient_id?: string;
  initiator_player?: string;
  receiver_player?: string;
  note?: string | null;
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const expectedSecret = Deno.env.get("TRADE_EMAIL_SECRET");
    if (expectedSecret) {
      const provided = req.headers.get("x-trade-email-secret") || "";
      if (!provided || !timingSafeEqual(provided, expectedSecret)) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRole) {
      return new Response(
        JSON.stringify({ error: "Missing Supabase environment variables" }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const {
      data: { user: caller },
      error: authErr,
    } = await callerClient.auth.getUser();
    if (authErr || !caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = (await req.json().catch(() => ({}))) as TradeEmailPayload;
    const {
      type,
      league_id: leagueId,
      recipient_id: recipientId,
      initiator_player: initiatorPlayer,
      receiver_player: receiverPlayer,
    } = body;

    if (
      !type ||
      !["request", "accepted", "rejected"].includes(type) ||
      typeof leagueId !== "string" ||
      !UUID_RE.test(leagueId) ||
      typeof recipientId !== "string" ||
      !UUID_RE.test(recipientId) ||
      typeof initiatorPlayer !== "string" ||
      !initiatorPlayer.trim() ||
      initiatorPlayer.length > 64 ||
      typeof receiverPlayer !== "string" ||
      !receiverPlayer.trim() ||
      receiverPlayer.length > 64 ||
      recipientId === caller.id
    ) {
      return new Response(JSON.stringify({ error: "Invalid notification payload" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const now = Date.now();
    pruneCaches(now);

    const cleanInit = initiatorPlayer.trim();
    const cleanRecv = receiverPlayer.trim();
    const dedupeKey = `${caller.id}:${recipientId}:${type}:${cleanInit}:${cleanRecv}`;
    const existingExpiry = recentDedupe.get(dedupeKey) || 0;
    if (existingExpiry > now) {
      return new Response(JSON.stringify({ sent: false, skipped: "duplicate" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    let bucket = callerBuckets.get(caller.id);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    }
    if (bucket.count >= MAX_EMAILS_PER_WINDOW) {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRole, {
      auth: { persistSession: false },
    });

    const nowIso = new Date(now).toISOString();
    const [{ data: members, error: memErr }, { data: leagueState }, { data: activeWindows }] =
      await Promise.all([
        admin
          .from("league_members")
          .select("user_id")
          .eq("league_id", leagueId)
          .in("user_id", [caller.id, recipientId]),
        admin
          .from("leagues")
          .select("league_name, draft_complete")
          .eq("league_id", leagueId)
          .maybeSingle(),
        admin
          .from("trade_windows")
          .select("id")
          .lte("start_date", nowIso)
          .gte("end_date", nowIso)
          .limit(1),
      ]);

    if (memErr) {
      return new Response(JSON.stringify({ error: "Failed to verify membership" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const memberSet = new Set((members || []).map((m) => m.user_id));
    if (
      !memberSet.has(caller.id) ||
      !memberSet.has(recipientId) ||
      !leagueState?.draft_complete ||
      !activeWindows ||
      activeWindows.length === 0
    ) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Verify trade authenticity directly against DB state instead of trusting caller strings blindly
    let verifiedNote = "";
    if (type === "request") {
      const { data: reqRow } = await admin
        .from("trade_requests")
        .select("note")
        .eq("league_id", leagueId)
        .eq("initiator_id", caller.id)
        .eq("receiver_id", recipientId)
        .eq("initiator_player", cleanInit)
        .eq("receiver_player", cleanRecv)
        .maybeSingle();
      if (!reqRow) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      verifiedNote = reqRow.note ? String(reqRow.note).trim().slice(0, 120) : "";
    } else if (type === "accepted") {
      const cutoffIso = new Date(now - 5 * 60 * 1000).toISOString();
      const { data: tradeRows } = await admin
        .from("trades")
        .select("note")
        .eq("league_id", leagueId)
        .eq("initiator_id", recipientId)
        .eq("receiver_id", caller.id)
        .eq("initiator_player", cleanInit)
        .eq("receiver_player", cleanRecv)
        .gte("completed_at", cutoffIso)
        .order("completed_at", { ascending: false })
        .limit(1);
      if (!tradeRows || tradeRows.length === 0) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      verifiedNote = tradeRows[0].note ? String(tradeRows[0].note).trim().slice(0, 120) : "";
    } else {
      // For reject: request was already deleted before notifying; verify rosters and never echo arbitrary body.note
      const { data: teams } = await admin
        .from("teams")
        .select("team_id, team_owner")
        .eq("league_id", leagueId)
        .in("team_owner", [caller.id, recipientId]);
      const initTeam = (teams || []).find((t) => t.team_owner === recipientId)?.team_id;
      const recvTeam = (teams || []).find((t) => t.team_owner === caller.id)?.team_id;
      if (!initTeam || !recvTeam) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      const { data: rosterMatches } = await admin
        .from("team_players")
        .select("team_id, player_name")
        .is("left_at", null)
        .in("team_id", [initTeam, recvTeam]);
      const hasInit = (rosterMatches || []).some(
        (r) => r.team_id === initTeam && r.player_name === cleanInit,
      );
      const hasRecv = (rosterMatches || []).some(
        (r) => r.team_id === recvTeam && r.player_name === cleanRecv,
      );
      if (!hasInit || !hasRecv) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      verifiedNote = "";
    }

    const [{ data: recipientRow }, { data: callerRow }] = await Promise.all([
      admin
        .from("managers")
        .select("manager_name, trade_email_opt_in")
        .eq("user_id", recipientId)
        .maybeSingle(),
      admin
        .from("managers")
        .select("manager_name")
        .eq("user_id", caller.id)
        .maybeSingle(),
    ]);

    if (recipientRow?.trade_email_opt_in === false) {
      return new Response(JSON.stringify({ sent: false, skipped: "opted_out" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      return new Response(JSON.stringify({ sent: false, skipped: "unconfigured" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: userData, error: userErr } = await admin.auth.admin.getUserById(
      recipientId,
    );
    const recipientEmail = userData?.user?.email;
    if (userErr || !recipientEmail) {
      return new Response(JSON.stringify({ sent: false, skipped: "no_email" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    recentDedupe.set(dedupeKey, now + DEDUPE_WINDOW_MS);
    bucket.count += 1;
    callerBuckets.set(caller.id, bucket);

    const actorName = callerRow?.manager_name || "A leaguemate";
    const leagueName = leagueState.league_name || "SF6 Fantasy League";

    let subject = "";
    let summary = "";
    if (type === "request") {
      subject = `[${leagueName}] New trade offer from ${actorName}`;
      summary = `${actorName} offered you ${cleanInit} in exchange for ${cleanRecv}.`;
    } else if (type === "accepted") {
      subject = `[${leagueName}] ${actorName} accepted your trade!`;
      summary = `${actorName} accepted your trade (${cleanInit} for ${cleanRecv}).`;
    } else {
      subject = `[${leagueName}] ${actorName} declined your trade offer`;
      summary = `${actorName} declined your trade (${cleanInit} for ${cleanRecv}).`;
    }

    const text = verifiedNote
      ? `${summary}\n\nNote: "${verifiedNote}"\n\nOpen SF6 Fantasy League to view details.`
      : `${summary}\n\nOpen SF6 Fantasy League to view details.`;

    const html = `
      <div style="font-family: Arial, sans-serif; color: #111827; max-width: 520px;">
        <h2 style="margin: 0 0 12px;">${escapeHtml(leagueName)}</h2>
        <p style="margin: 0 0 12px;">${escapeHtml(summary)}</p>
        ${
          verifiedNote
            ? `<blockquote style="margin: 0 0 12px; padding: 8px 12px; border-left: 3px solid #6366f1; background: #f3f4f6;">"${escapeHtml(verifiedNote)}"</blockquote>`
            : ""
        }
        <p style="font-size: 12px; color: #6b7280;">You can manage trade email notifications in Settings inside SF6 Fantasy League.</p>
      </div>
    `;

    const fromAddress =
      Deno.env.get("TRADE_EMAIL_FROM") ||
      "SF6 Fantasy League <onboarding@resend.dev>";

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [recipientEmail],
        subject,
        text,
        html,
      }),
    });

    if (!resendRes.ok) {
      const errBody = await resendRes.text();
      console.error("Resend API error:", errBody);
      return new Response(
        JSON.stringify({ sent: false, error: "Email delivery failed" }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ sent: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
