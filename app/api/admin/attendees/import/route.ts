import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";

async function requireAdmin() {
  try {
    const supabase = await createServerClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return false;
    const { data: staff } = await supabase
      .from("staff")
      .select("role_id")
      .eq("user_id", auth.user.id)
      .eq("active", true)
      .maybeSingle();
    if (!staff?.role_id) return false;
    const { data: role } = await supabase
      .from("roles")
      .select("name")
      .eq("role_id", staff.role_id)
      .maybeSingle();
    return role?.name === "admin";
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = await request.json();
    const rows = Array.isArray(body.rows) ? body.rows as Record<string, unknown>[] : [];
    const mapping = body.mapping as Record<string, string> | undefined;
    const resolveColumn = (field: string) => {
      if (!mapping) return undefined;
      const aliases: Record<string, string[]> = {
        ticket_id: ["ticket_id", "order_id"],
        name: ["name"],
        email: ["email", "email_id"],
        phone: ["phone"],
        company: ["company"],
        ticket_type: ["ticket_type"],
        swag_size: ["swag_size"],
      };

      for (const key of aliases[field] ?? [field]) {
        if (mapping[key]) return mapping[key];
      }
      return undefined;
    };

    const mappedTicketColumn = resolveColumn("ticket_id");
    const mappedNameColumn = resolveColumn("name");

    if (!rows.length || !mappedTicketColumn || !mappedNameColumn) {
      return NextResponse.json({ error: "A ticket/order ID column and name column are required" }, { status: 400 });
    }

    const supabase = await createServerClient();
    const { data: desks, error: deskError } = await supabase
      .from("desks")
      .select("desk_id,name,rule_type,rule_config,active")
      .eq("active", true)
      .order("desk_id");
    if (deskError) throw deskError;

    const deskList = desks ?? [];
    const fallback = deskList.find((desk) => desk.rule_type === "fallback") ?? deskList[0];

    function assignedDesk(name: string) {
      const lastName = name.trim().split(/\s+/).pop()?.toUpperCase() ?? "";
      const letter = lastName.charAt(0);
      const rangeDesk = deskList.find((desk) => {
        if (desk.rule_type !== "last_name") return false;
        const config = desk.rule_config as { from?: string; to?: string } | null;
        const from = (config?.from ?? "A").toUpperCase();
        const to = (config?.to ?? "Z").toUpperCase();
        return letter >= from && letter <= to;
      });
      return rangeDesk ?? fallback;
    }

    const value = (row: Record<string, unknown>, field: string) => {
      const column = resolveColumn(field);
      if (!column) return null;
      const raw = row[column];
      if (raw === undefined || raw === null) return null;
      const text = String(raw).trim();
      return text || null;
    };

    const unique = new Map<string, Record<string, unknown>>();
    const errors: string[] = [];
    rows.forEach((row, index) => {
      const ticketId = value(row, "ticket_id")?.trim();
      const name = value(row, "name")?.trim();
      if (!ticketId) { errors.push(`Row ${index + 2}: missing ticket ID`); return; }
      if (!name) { errors.push(`Row ${index + 2}: missing name`); return; }
      if (unique.has(ticketId)) return;

      const desk = assignedDesk(name);
      unique.set(ticketId, {
        ticket_id: ticketId,
        name,
        email: value(row, "email"),
        phone: value(row, "phone"),
        company: value(row, "company"),
        ticket_type: value(row, "ticket_type"),
        swag_size: value(row, "swag_size"),
        assigned_desk: desk?.desk_id ?? null,
        updated_at: new Date().toISOString(),
      });
    });

    const attendees = [...unique.values()];
    for (let i = 0; i < attendees.length; i += 500) {
      const batch = attendees.slice(i, i + 500);
      const { error } = await supabase
        .from("attendees")
        .upsert(batch, { onConflict: "ticket_id", ignoreDuplicates: false });
      if (error) throw error;
    }

    return NextResponse.json({
      ok: true,
      imported: attendees.length,
      skippedDuplicates: rows.length - attendees.length,
      invalidRows: errors.length,
      errors: errors.slice(0, 20),
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Import failed" }, { status: 500 });
  }
}
