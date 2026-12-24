import { createClient } from "npm:@supabase/supabase-js@2.33.0";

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
      note,
    } = body;

    if (
      !type ||
      !["request", "accepted", "rejected"].includes(type) ||
      !leagueId ||
      !recipientId ||
      !initiatorPlayer ||
      !receiverPlayer
    ) {
      return new Response(JSON.stringify({ error: "Invalid notification payload" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRole, {
      auth: { persistSession: false },
    });

    // Verify both caller and recipient belong to the target league
    const { data: members, error: memErr } = await admin
      .from("league_members")
      .select("user_id")
      .eq("league_id", leagueId)
      .in("user_id", [caller.id, recipientId]);

    if (memErr) {
      return new Response(JSON.stringify({ error: memErr.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const memberSet = new Set((members || []).map((m) => m.user_id));
    if (!memberSet.has(caller.id) || !memberSet.has(recipientId)) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    const [{ data: recipientRow }, { data: callerRow }, { data: leagueRow }] =
      await Promise.all([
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
        admin
          .from("leagues")
          .select("league_name")
          .eq("league_id", leagueId)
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

    const actorName = callerRow?.manager_name || "A leaguemate";
    const leagueName = leagueRow?.league_name || "SF6 Fantasy League";
    const cleanNote = note ? String(note).trim().slice(0, 120) : "";

    let subject = "";
    let summary = "";
    if (type === "request") {
      subject = `[${leagueName}] New trade offer from ${actorName}`;
      summary = `${actorName} offered you ${initiatorPlayer} in exchange for ${receiverPlayer}.`;
    } else if (type === "accepted") {
      subject = `[${leagueName}] ${actorName} accepted your trade!`;
      summary = `${actorName} accepted your trade (${initiatorPlayer} for ${receiverPlayer}).`;
    } else {
      subject = `[${leagueName}] ${actorName} declined your trade offer`;
      summary = `${actorName} declined your trade (${initiatorPlayer} for ${receiverPlayer}).`;
    }

    const text = cleanNote
      ? `${summary}\n\nNote: "${cleanNote}"\n\nOpen SF6 Fantasy League to view details.`
      : `${summary}\n\nOpen SF6 Fantasy League to view details.`;

    const html = `
      <div style="font-family: Arial, sans-serif; color: #111827; max-width: 520px;">
        <h2 style="margin: 0 0 12px;">${escapeHtml(leagueName)}</h2>
        <p style="margin: 0 0 12px;">${escapeHtml(summary)}</p>
        ${
          cleanNote
            ? `<blockquote style="margin: 0 0 12px; padding: 8px 12px; border-left: 3px solid #6366f1; background: #f3f4f6;">"${escapeHtml(cleanNote)}"</blockquote>`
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
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
