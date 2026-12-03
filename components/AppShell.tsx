"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Building2, ClipboardCheck, LayoutDashboard, ScanLine, ShieldCheck, Upload, Users } from "lucide-react";

import { createClient } from "@/utils/supabase/client";

const adminLinks = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/import", "Import", Upload],
  ["/staff", "Staff", Users],
  ["/reports", "Reports", ClipboardCheck],
  ["/scan", "Scan", ScanLine],
  ["/roles", "Roles & Permissions", ShieldCheck],
] as const;

const scannerLinks = [["/scan", "Scan", ScanLine]] as const;
const deskLinks = [["/desk", "Desk", Building2]] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [profile, setProfile] = useState<{ name: string; role: string } | null>(null);
  const [allowed, setAllowed] = useState<Record<string, boolean>>({
    "/dashboard": false,
    "/import": false,
    "/staff": false,
    "/roles": false,
    "/reports": false,
    "/scan": false,
    "/desks": false,
    "/desk": false,
  });

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data: staff } = await supabase
        .from("staff").select("name, role_id")
        .eq("user_id", user.id).eq("active", true).maybeSingle();
      if (!staff) return;

      const { data: role } = await supabase
        .from("roles")
        .select("name")
        .eq("role_id", staff.role_id)
        .maybeSingle();
      const staffRoleName = role?.name ?? "";
      setProfile({ name: staff.name, role: staffRoleName });

      const roleRow = staff.role_id ? { role_id: staff.role_id } : null;

      if (staffRoleName === "admin") {
        setAllowed({ "/dashboard": true, "/import": true, "/staff": true, "/roles": true, "/reports": true, "/scan": true, "/desks": true, "/desk": true });
        return;
      }

      if (!roleRow) return;
      const { data: mappings } = await supabase
        .from("role_permissions").select("permission_id, permissions(key)").eq("role_id", roleRow.role_id);
      const keys = new Set((mappings ?? []).map((item) => {
        const permission = item.permissions as unknown as { key: string } | null;
        return permission?.key;
      }).filter(Boolean));
      setAllowed({
        "/dashboard": keys.has("dashboard.view"),
        "/import": keys.has("attendees.import"),
        "/staff": keys.has("staff.manage"),
        "/roles": keys.has("staff.manage"),
        "/reports": keys.has("reports.export"),
        "/scan": keys.has("attendees.search") || keys.has("checkin.confirm"),
        "/desks": keys.has("desks.manage"),
        "/desk": keys.has("desk.handover"),
      });
    });
  }, []);

  const role = profile?.role ?? "admin";
  const links = role === "scanner"
    ? scannerLinks.filter(([href]) => allowed[href])
    : role === "desk"
      ? deskLinks.filter(([href]) => allowed[href])
      : adminLinks.filter(([href]) => allowed[href]);
  const home = role === "scanner" ? "/scan" : role === "desk" ? "/desk" : "/dashboard";
  const roleLabel = role === "admin" ? "Organizer" : role === "scanner" ? "Scanner" : "Desk staff";
  const name = profile?.name ?? (role === "scanner" ? "Scanner" : role === "desk" ? "Desk staff" : "Organizer");
  const initials = name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href={home} className="brand-lockup" aria-label="GDG on Campus home">
          <div className="brand-mark"><span /><span /><span /><span /></div>
          <div><strong>GDG on Campus</strong><small>University Chapter</small></div>
        </Link>
        <nav>
          {links.map(([href, label, Icon]) => (
            <Link key={href} href={href} className={pathname === href ? "nav-link active" : "nav-link"}>
              <Icon size={20} strokeWidth={2} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer"><div className="avatar">{initials}</div><div><strong>{name}</strong><small>{roleLabel}</small></div></div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div><strong>DevFest 2026</strong><span>Check-in</span></div>
          <div className="topbar-right"><span className="connection"><i />Online</span><div className="avatar small">{initials}</div></div>
        </header>
        {children}
      </main>
    </div>
  );
}
