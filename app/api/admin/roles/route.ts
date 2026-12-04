import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";

async function requireAdmin() {
  const supabase = await createServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: staff } = await supabase
    .from("staff")
    .select("role_id")
    .eq("user_id", auth.user.id)
    .eq("active", true)
    .maybeSingle();
  if (!staff?.role_id) return null;

  const { data: role } = await supabase
    .from("roles")
    .select("name")
    .eq("role_id", staff.role_id)
    .maybeSingle();

  return role?.name === "admin" ? supabase : null;
}

export async function GET() {
  const supabase = await requireAdmin();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { data, error } = await supabase
    .from("roles")
    .select("role_id,name,description,active,created_at")
    .order("role_id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ roles: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await requireAdmin();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json();
  const name = String(body.name ?? "").trim().toLowerCase();
  const description = String(body.description ?? "").trim();
  const active = typeof body.active === "boolean" ? body.active : true;

  if (!name) return NextResponse.json({ error: "Role name is required" }, { status: 400 });
  if (!["admin", "staff"].includes(name)) {
    return NextResponse.json({ error: "Only admin and staff roles are supported" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("roles")
    .insert({ name, description, active })
    .select("role_id,name,description,active,created_at")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ role: data });
}

export async function PUT(request: Request) {
  const supabase = await requireAdmin();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json();
  const roleId = Number(body.role_id);
  const updates: Record<string, unknown> = {};

  if (!roleId) return NextResponse.json({ error: "role_id is required" }, { status: 400 });
  if (body.name !== undefined) {
    const nextName = String(body.name).trim().toLowerCase();
    if (!["admin", "staff"].includes(nextName)) {
      return NextResponse.json({ error: "Only admin and staff roles are supported" }, { status: 400 });
    }
    updates.name = nextName;
  }
  if (body.description !== undefined) updates.description = String(body.description ?? "").trim();
  if (typeof body.active === "boolean") updates.active = body.active;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No updates provided" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("roles")
    .update(updates)
    .eq("role_id", roleId)
    .select("role_id,name,description,active,created_at")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ role: data });
}
