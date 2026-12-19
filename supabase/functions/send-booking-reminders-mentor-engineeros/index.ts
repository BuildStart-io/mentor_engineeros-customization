import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_KIND_REMINDER_TEMPLATE =
  "Hi 🥰❤️ ,kind reminder your {{service_name}} booked for {{booking_date}}. The cost is {{total_price}}/-, and we'll need 1.5 days to complete the job. Please Hand over the vehicle around 8.30 a.m on booking date. Thanks for choosing Mentor Engineers. Let us know if you have any questions.\n<Team Mentor🚘>\nMentor Engineers https://share.google/1OgQibCnA5dp7JoXl";

function getSriLankaDateString(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().split("T")[0];
}

function formatDayMonth(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

function formatPrice(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey, {
    db: { schema: "mentor_engineeros_customization" },
  });

  const todayStr = getSriLankaDateString();
  const targetDates = [todayStr, addDays(todayStr, 1), addDays(todayStr, 2)];
  const sentSummary: Array<{ orderId: string; phone: string; bookingDate: string }> = [];

  try {
    const { data: orders, error: ordersErr } = await supabase
      .from("orders")
      .select("id, user_id, customer_name, customer_phone, whatsapp_phone, total_amount, status, custom_fields")
      .in("status", ["pending", "confirmed"]);

    if (ordersErr) throw ordersErr;

    // Cache templates & sessions per user
    const templateCache = new Map<string, string>();
    const sessionCache = new Map<string, string | null>();

    for (const order of orders || []) {
      const cf = (order.custom_fields || {}) as Record<string, any>;
      const bookingDate = String(cf.booking_date || "").trim();
      if (!targetDates.includes(bookingDate)) continue;

      const sentDates: string[] = Array.isArray(cf.reminder_sent_dates) ? cf.reminder_sent_dates : [];
      if (sentDates.includes(todayStr)) continue; // Already reminded today

      const toPhone = order.whatsapp_phone || order.customer_phone;
      if (!toPhone) continue;

      const userId = order.user_id as string;

      if (!templateCache.has(userId)) {
        const { data: tplSetting } = await supabase
          .from("settings")
          .select("value")
          .eq("user_id", userId)
          .eq("key", "whatsapp_templates")
          .maybeSingle();
        templateCache.set(userId, tplSetting?.value?.kind_reminder || DEFAULT_KIND_REMINDER_TEMPLATE);
      }

      if (!sessionCache.has(userId)) {
        const { data: sessionRow } = await supabase
          .from("user_wsender_sessions")
          .select("session_api_key, session_id")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        sessionCache.set(userId, sessionRow?.session_api_key || sessionRow?.session_id || null);
      }

      const sessionApiKey = sessionCache.get(userId);
      if (!sessionApiKey) continue;

      const serviceName = cf.service_package || "Interior detailing";
      const template = templateCache.get(userId) || DEFAULT_KIND_REMINDER_TEMPLATE;
      const rendered = template
        .replace(/\{\{service_name\}\}/g, serviceName)
        .replace(/\{\{booking_date\}\}/g, formatDayMonth(bookingDate))
        .replace(/\{\{total_price\}\}/g, formatPrice(order.total_amount));

      const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp-mentor-engineeros`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: toPhone,
          message: rendered,
          sessionApiKey,
        }),
      });

      if (!res.ok) {
        console.error(`[booking-reminders] Failed for order ${order.id} (${toPhone}):`, await res.text());
        continue;
      }

      await supabase.from("conversations").insert({
        user_id: userId,
        phone_number: toPhone,
        message: rendered,
        direction: "outbound",
        message_type: "text",
        metadata: { type: "booking_kind_reminder", order_id: order.id, booking_date: bookingDate },
      });

      await supabase
        .from("orders")
        .update({
          custom_fields: {
            ...cf,
            reminder_sent_dates: [...sentDates, todayStr],
          },
        })
        .eq("id", order.id);

      sentSummary.push({ orderId: order.id, phone: toPhone, bookingDate });
    }

    console.log(`[booking-reminders] Completed for ${todayStr}. Sent ${sentSummary.length} reminders.`);
    return new Response(
      JSON.stringify({ success: true, date: todayStr, targetDates, sent: sentSummary.length, details: sentSummary }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[booking-reminders] Error:", (err as Error).message);
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
