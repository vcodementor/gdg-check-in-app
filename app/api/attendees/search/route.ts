import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { resolveDeskForAttendee } from "@/utils/deskAssignment";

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
    const ticketParam = String(searchParams.get("ticket_id") ?? searchParams.get("id") ?? "");
    const ticketId = normalizeTicketId(ticketParam || q);
    const deskIdRaw = Number(searchParams.get("desk_id") ?? "");
    const deskId = Number.isFinite(deskIdRaw) && deskIdRaw > 0 ? deskIdRaw : null;
    const limitRaw = Number(searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 5000) : 20;

    const selectColumns = "id,order_id,name,email,phone,ticket_type,swag_size,assigned_desk,status,id_collected,swag_collected,checked_in_at,updated_at";

    let query = supabase
      .from("attendees")
      .select(selectColumns)
      .limit(limit);

    if (ticketParam) {
      const numericId = Number(ticketId);
      const isSafeNumericId = /^\d{1,15}$/.test(ticketId) && Number.isSafeInteger(numericId);
      if (isSafeNumericId) {
        query = query.or(`order_id.eq.${ticketId},id.eq.${numericId}`).order("updated_at", { ascending: false });
      } else {
        query = query.eq("order_id", ticketId).order("updated_at", { ascending: false });
      }
    } else if (q) {
      const escaped = q.replace(/[,()]/g, " ").trim();
      query = query
        .or(`order_id.ilike.%${escaped}%,name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`)
        .order("name", { ascending: true });
    } else if (deskId) {
      query = query
        .order("checked_in_at", { ascending: false, nullsFirst: false })
        .order("updated_at", { ascending: false });
    } else {
      query = query.order("updated_at", { ascending: false });
    }

    const [{ data, error }, { data: desks, error: deskError }] = await Promise.all([
      query,
      supabase
        .from("desks")
        .select("desk_id,name,rule_type,rule_config")
        .eq("active", true)
        .order("desk_id"),
    ]);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (deskError) return NextResponse.json({ error: deskError.message }, { status: 400 });

    const activeDesks = desks ?? [];
    const missingAssignments: { id: number; assigned_desk: number; updated_at: string }[] = [];
    const nowIso = new Date().toISOString();

    const attendees = (data ?? []).map((attendee) => {
      if (attendee.assigned_desk || !activeDesks.length) return attendee;
      const resolved = resolveDeskForAttendee(attendee, activeDesks);
      if (resolved?.desk_id) {
        missingAssignments.push({
          id: attendee.id,
          assigned_desk: resolved.desk_id,
          updated_at: nowIso,
        });
      }
      return {
        ...attendee,
        assigned_desk: resolved?.desk_id ?? null,
      };
    });

    if (missingAssignments.length) {
      void supabase
        .from("attendees")
        .upsert(missingAssignments, { onConflict: "id", ignoreDuplicates: false });
    }

    const filtered = deskId
      ? attendees.filter((attendee) => attendee.assigned_desk === deskId)
      : attendees;

    const normalized = filtered.map((attendee) => ({
      ...attendee,
      ticket_id: attendee.order_id ?? String(attendee.id),
    }));

    return NextResponse.json({ attendees: normalized });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Search failed" },
      { status: 500 },
    );
  }
}
