import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return createSupabaseClient(url, serviceKey, { auth: { persistSession: false } });
}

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
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const supabase = await createServerClient();
    const admin = adminClient();
    const [{ data: staff, error: staffError }, { data: desks, error: desksError }, { data: roles, error: rolesError }, { data: authUsers }] = await Promise.all([
      supabase.from("staff").select("user_id,name,email,role_id,desk_id,active,last_active_at,created_at").order("name"),
      supabase.from("desks").select("desk_id,name,active").order("desk_id"),
      supabase.from("roles").select("role_id,name,description,active").eq("active", true).order("role_id"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (staffError || desksError || rolesError) throw staffError ?? desksError ?? rolesError;
    const emailById = new Map((authUsers?.users ?? []).map((user) => [user.id, user.email ?? ""]));
    const roleById = new Map((roles ?? []).map((role) => [role.role_id, role]));
    return NextResponse.json({
      staff: (staff ?? []).map((member) => ({
        ...member,
        email: member.email || emailById.get(member.user_id) || "",
        roles: roleById.get(member.role_id) ?? null,
      })),
      desks: desks ?? [],
      roles: roles ?? [],
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to load staff" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json();
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role = String(body.role ?? "").trim().toLowerCase();
  const deskId = body.desk_id ? Number(body.desk_id) : null;

  if (!name || !email || !password) return NextResponse.json({ error: "Name, email and password are required" }, { status: 400 });
  if (!role || !["admin", "staff"].includes(role)) {
    return NextResponse.json({ error: "Role must be admin or staff" }, { status: 400 });
  }
  const roleLookup = await createServerClient();
  const { data: roleRow } = await roleLookup.from("roles").select("role_id,name").eq("name", role).eq("active", true).maybeSingle();
  if (!roleRow) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  if (role === "staff" && !deskId) return NextResponse.json({ error: "Staff requires a desk" }, { status: 400 });
  if (deskId) {
    const { data: desk } = await roleLookup.from("desks").select("desk_id").eq("desk_id", deskId).eq("active", true).maybeSingle();
    if (!desk) return NextResponse.json({ error: "Invalid desk" }, { status: 400 });
  }
  if (password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });

  try {
    const admin = adminClient();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw error ?? new Error("Could not create Auth user");

    const supabase = await createServerClient();
    const { error: profileError } = await supabase.from("staff").insert({
      user_id: data.user.id,
      name,
      email,
      role_id: roleRow.role_id,
      desk_id: role === "staff" ? deskId : null,
      active: true,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw profileError;
    }
    return NextResponse.json({ ok: true, user_id: data.user.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to create staff" }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json();
  const userId = String(body.user_id ?? "");
  const role = String(body.role ?? "").trim().toLowerCase();
  const hasDeskId = Object.prototype.hasOwnProperty.call(body, "desk_id");
  const deskId = hasDeskId && body.desk_id ? Number(body.desk_id) : null;
  const active = typeof body.active === "boolean" ? body.active : undefined;

  if (!userId) return NextResponse.json({ error: "Staff ID is required" }, { status: 400 });
  if (role && !["admin", "staff"].includes(role)) {
    return NextResponse.json({ error: "Role must be admin or staff" }, { status: 400 });
  }

  try {
    const supabase = await createServerClient();
    const { data: currentMember } = await supabase
      .from("staff")
      .select("role_id,desk_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!currentMember) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

    const { data: currentRole } = await supabase
      .from("roles")
      .select("name")
      .eq("role_id", currentMember.role_id)
      .maybeSingle();

    const effectiveRole = role || currentRole?.name || "";

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.name) updates.name = String(body.name).trim();

    if (hasDeskId) {
      if (body.desk_id === null) {
        if (effectiveRole === "staff") {
          return NextResponse.json({ error: "Staff requires a desk" }, { status: 400 });
        }
        updates.desk_id = null;
      } else {
        const { data: desk } = await supabase
          .from("desks")
          .select("desk_id")
          .eq("desk_id", deskId)
          .eq("active", true)
          .maybeSingle();
        if (!desk) return NextResponse.json({ error: "Invalid desk" }, { status: 400 });
        updates.desk_id = desk.desk_id;
      }
    }

    if (role) {
      const { data: validRole } = await supabase.from("roles").select("role_id").eq("name", role).eq("active", true).maybeSingle();
      if (!validRole) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      updates.role_id = validRole.role_id;
      if (role === "admin") {
        updates.desk_id = null;
      }
      if (role === "staff") {
        const resultingDesk = hasDeskId ? deskId : currentMember.desk_id;
        if (!resultingDesk) return NextResponse.json({ error: "Staff requires a desk" }, { status: 400 });
      }
    }
    if (active !== undefined) updates.active = active;

    const { error } = await supabase.from("staff").update(updates).eq("user_id", userId);
    if (error) throw error;

    if (body.password) {
      const admin = adminClient();
      if (String(body.password).length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
      const { error: passwordError } = await admin.auth.admin.updateUserById(userId, { password: String(body.password) });
      if (passwordError) throw passwordError;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to update staff" }, { status: 400 });
  }
}
