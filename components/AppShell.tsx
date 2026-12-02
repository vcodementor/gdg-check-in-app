"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Building2, ClipboardCheck, LayoutDashboard, ScanLine, Upload, Users } from "lucide-react";

import { createClient } from "@/utils/supabase/client";

const adminLinks = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/import", "Import", Upload],
  ["/staff", "Staff", Users],
  ["/reports", "Reports", ClipboardCheck],
  ["/scan", "Scan", ScanLine],
  ["/desks", "Desks", Building2],
] as const;

const scannerLinks = [["/scan", "Scan", ScanLine]] as const;
const deskLinks = [["/desk", "Desk", Building2]] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [profile, setProfile] = useState<{ name: string; role: "admin" | "scanner" | "desk" } | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data: staff } = await supabase
        .from("staff")
        .select("name, role")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (staff) setProfile(staff as { name: string; role: "admin" | "scanner" | "desk" });
    });
  }, []);

  const role = profile?.role ?? "admin";
  const links = role === "scanner" ? scannerLinks : role === "desk" ? deskLinks : adminLinks;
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
