import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

async function requireAdmin() {
  const supabase = await createClient();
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
  const [rolesResult, permissionsResult, mappingsResult] = await Promise.all([
    supabase.from("roles").select("role_id,name,description,active").order("role_id"),
    supabase.from("permissions").select("permission_id,key,description,active").order("permission_id"),
    supabase.from("role_permissions").select("role_id,permission_id"),
  ]);
  if (rolesResult.error || permissionsResult.error || mappingsResult.error) {
    return NextResponse.json({ error: "Apply the roles and permissions migration first" }, { status: 500 });
  }
  return NextResponse.json({ roles: rolesResult.data ?? [], permissions: permissionsResult.data ?? [], mappings: mappingsResult.data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await requireAdmin();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json();
  const name = String(body.name ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  const description = String(body.description ?? "").trim();
  if (!name) return NextResponse.json({ error: "Role name is required" }, { status: 400 });
  const { data, error } = await supabase.from("roles").insert({ name, description, active: true }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ role: data });
}

export async function PUT(request: Request) {
  const supabase = await requireAdmin();
  if (!supabase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json();
  const roleId = Number(body.role_id);
  const permissionId = Number(body.permission_id);
  const granted = Boolean(body.granted);
  if (!roleId || !permissionId) return NextResponse.json({ error: "Role and permission are required" }, { status: 400 });

  const error = granted
    ? (await supabase.from("role_permissions").insert({ role_id: roleId, permission_id: permissionId })).error
    : (await supabase.from("role_permissions").delete().eq("role_id", roleId).eq("permission_id", permissionId)).error;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
