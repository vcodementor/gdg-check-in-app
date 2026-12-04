import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";

async function requireActiveStaff() {
  try {
    const supabase = await createServerClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return null;

    const { data: staff } = await supabase
      .from("staff")
      .select("user_id")
      .eq("user_id", auth.user.id)
      .eq("active", true)
      .maybeSingle();

    return staff ? supabase : null;
  } catch {
    return null;
  }
}

function normalizeTicketId(value: string) {
  const raw = value.trim();
  if (!raw) return "";

  try {
    const parsed = new URL(raw);
    return parsed.searchParams.get("ticket")
      || parsed.searchParams.get("order")
      || parsed.searchParams.get("order_id")
      || parsed.searchParams.get("user_id")
      || parsed.searchParams.get("id")
      || parsed.pathname.split("/").filter(Boolean).pop()
      || raw;
  } catch {
    return raw;
  }
}

export async function GET(request: Request) {
  const supabase = await requireActiveStaff();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const { searchParams } = new URL(request.url);
    const q = String(searchParams.get("q") ?? "").trim();
    const ticketParam = String(searchParams.get("ticket_id") ?? "");
    const ticketId = normalizeTicketId(ticketParam || q);
    const deskIdRaw = Number(searchParams.get("desk_id") ?? "");
    const deskId = Number.isFinite(deskIdRaw) && deskIdRaw > 0 ? deskIdRaw : null;
    const limitRaw = Number(searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 5000) : 20;

    let query = supabase
      .from("attendees")
      .select("ticket_id,name,email,phone,company,ticket_type,swag_size,assigned_desk,status,id_collected,swag_collected,checked_in_at,updated_at")
      .limit(limit);

    if (deskId) {
      query = query.eq("assigned_desk", deskId);
    }

    if (ticketParam) {
      query = query.eq("ticket_id", ticketId).order("updated_at", { ascending: false });
    } else if (q) {
      const escaped = q.replace(/,/g, " ").replace(/\./g, " ");
      query = query
        .or(`ticket_id.ilike.%${escaped}%,name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`)
        .order("name", { ascending: true });
    } else if (deskId) {
      query = query
        .order("checked_in_at", { ascending: false, nullsFirst: false })
        .order("updated_at", { ascending: false });
    } else {
      query = query.order("updated_at", { ascending: false });
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ attendees: data ?? [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Search failed" },
      { status: 500 },
    );
  }
}
