import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { resolveDeskForAttendee } from "@/utils/deskAssignment";

async function getDbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createSupabaseClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return createServerClient();
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = String(searchParams.get("email") ?? "").trim().toLowerCase();

  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Please enter your full email address." }, { status: 400 });
  }

  const supabase = await getDbClient();
  const [{ data: attendeeRows, error }, { data: desks, error: deskError }] = await Promise.all([
    supabase
      .from("attendees")
      .select("id,order_id,name,email,ticket_type,swag_size,assigned_desk,status,checked_in_at")
      .ilike("email", `%${email}%`)
      .order("id", { ascending: true }),
    supabase
      .from("desks")
      .select("desk_id,name,rule_type,rule_config")
      .eq("active", true)
      .order("desk_id"),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (deskError) return NextResponse.json({ error: deskError.message }, { status: 400 });
  const exactRows = (attendeeRows ?? []).filter(
    (row) => row.email?.trim().toLowerCase() === email
  );
  if (exactRows.length === 0) {
    return NextResponse.json({ error: "No registration found for this email address." }, { status: 404 });
  }

  const activeDesks = desks ?? [];
  const tickets = exactRows.map((attendee) => {
    const resolvedDesk =
      activeDesks.find((d) => d.desk_id === attendee.assigned_desk) ??
      resolveDeskForAttendee(attendee, activeDesks);

    return {
      attendee: {
        id: attendee.id,
        ticket_id: attendee.order_id ?? String(attendee.id),
        name: attendee.name,
        email: attendee.email,
        ticket_type: attendee.ticket_type,
        swag_size: attendee.swag_size,
        assigned_desk: resolvedDesk?.desk_id ?? attendee.assigned_desk,
        status: attendee.status,
        checked_in_at: attendee.checked_in_at,
      },
      desk: resolvedDesk ? { desk_id: resolvedDesk.desk_id, name: resolvedDesk.name } : null,
    };
  });

  return NextResponse.json({ tickets });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: string; attendeeId?: number };
  const email = String(body.email ?? "").trim().toLowerCase();
  const attendeeId = Number(body.attendeeId);

  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Please enter your full email address." }, { status: 400 });
  }

  const supabase = await getDbClient();
  let attendeeQuery = supabase
    .from("attendees")
    .select("id,order_id,name,email,ticket_type,swag_size,assigned_desk,status,checked_in_at")
    .ilike("email", `%${email}%`);

  if (Number.isFinite(attendeeId) && attendeeId > 0) {
    attendeeQuery = attendeeQuery.eq("id", attendeeId);
  }

  const [{ data: attendee, error }, { data: desks, error: deskError }] = await Promise.all([
    attendeeQuery.limit(1).maybeSingle(),
    supabase
      .from("desks")
      .select("desk_id,name,rule_type,rule_config")
      .eq("active", true)
      .order("desk_id"),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (deskError) return NextResponse.json({ error: deskError.message }, { status: 400 });
  if (!attendee) {
    return NextResponse.json({ error: "No registration found for this email address." }, { status: 404 });
  }

  const activeDesks = desks ?? [];
  const resolvedDesk =
    activeDesks.find((d) => d.desk_id === attendee.assigned_desk) ??
    resolveDeskForAttendee(attendee, activeDesks);

  if (attendee.status === "checked_in" || attendee.status === "completed") {
    return NextResponse.json({
      alreadyCheckedIn: true,
      attendee: {
        id: attendee.id,
        ticket_id: attendee.order_id ?? String(attendee.id),
        name: attendee.name,
        email: attendee.email,
        ticket_type: attendee.ticket_type,
        swag_size: attendee.swag_size,
        assigned_desk: resolvedDesk?.desk_id ?? attendee.assigned_desk,
        status: attendee.status,
        checked_in_at: attendee.checked_in_at,
      },
      desk: resolvedDesk ? { desk_id: resolvedDesk.desk_id, name: resolvedDesk.name } : null,
    });
  }

  const now = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    status: "checked_in",
    checked_in_at: attendee.checked_in_at ?? now,
    updated_at: now,
  };
  if (resolvedDesk?.desk_id) {
    updatePayload.assigned_desk = resolvedDesk.desk_id;
  }

  const { error: updateError } = await supabase
    .from("attendees")
    .update(updatePayload)
    .eq("id", attendee.id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 400 });
  }

  await supabase.from("activity_log").insert({
    attendee_id: attendee.id,
    action: "checked_in",
    details: { source: "self_checkin", assigned_desk: resolvedDesk?.name ?? null },
  });

  return NextResponse.json({
    alreadyCheckedIn: false,
    attendee: {
      id: attendee.id,
      ticket_id: attendee.order_id ?? String(attendee.id),
      name: attendee.name,
      email: attendee.email,
      ticket_type: attendee.ticket_type,
      swag_size: attendee.swag_size,
      assigned_desk: resolvedDesk?.desk_id ?? attendee.assigned_desk,
      status: "checked_in",
      checked_in_at: String(updatePayload.checked_in_at),
    },
    desk: resolvedDesk ? { desk_id: resolvedDesk.desk_id, name: resolvedDesk.name } : null,
  });
}
