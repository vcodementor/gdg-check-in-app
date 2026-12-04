"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Building2, ChevronDown, ClipboardCheck, LogOut, Menu, ScanLine, Upload, X } from "lucide-react";

import { createClient } from "@/utils/supabase/client";

const staffLinks = [
  ["/scan", "Scanner", ScanLine],
  ["/desk", "Desk", Building2],
] as const;

const adminLinks = [
  ["/dashboard", "Dashboard", Building2],
  ["/import", "Import", Upload],
  ["/reports", "Reports", ClipboardCheck],
  ["/scan", "Scanner", ScanLine],
  ["/desks", "Desks", Building2],
  ["/desk", "Desk", Building2],
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<{ name: string; role: string } | null>(null);
  const [allowed, setAllowed] = useState<Record<string, boolean>>({
    "/dashboard": false,
    "/import": false,
    "/reports": false,
    "/scan": false,
    "/desks": false,
    "/desk": false,
  });
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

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
      const rawRoleName = role?.name ?? "";
      const staffRoleName = rawRoleName === "scanner" || rawRoleName === "desk" ? "staff" : rawRoleName;
      setProfile({ name: staff.name, role: staffRoleName });

      if (staffRoleName === "admin") {
        setAllowed({ "/dashboard": true, "/import": true, "/reports": true, "/scan": true, "/desks": true, "/desk": true });
        return;
      }

      if (staffRoleName === "staff") {
        setAllowed({ "/dashboard": false, "/import": false, "/reports": false, "/scan": true, "/desks": false, "/desk": true });
        return;
      }
    });
  }, []);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    setProfileMenuOpen(false);
    router.replace("/login");
    router.refresh();
  };

  const role = profile?.role ?? "admin";
  const links = role === "staff"
    ? staffLinks.filter(([href]) => allowed[href])
    : role === "admin"
      ? adminLinks.filter(([href]) => allowed[href])
      : staffLinks.filter(([href]) => allowed[href]);
  const home = role === "staff" ? "/scan" : role === "admin" ? "/dashboard" : "/scan";
  const roleLabel = role === "admin" ? "Admin" : "Staff";
  const name = profile?.name ?? (role === "admin" ? "Admin" : "Staff");
  const initials = name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const activeRouteLabel = links.find(([href]) => pathname === href)?.[1] ?? "Check-in";

  return (
    <div className="app-shell">
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title-wrap">
            <button type="button" className="mobile-menu-button" aria-label="Open menu" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>
              {mobileNavOpen ? <X size={20}/> : <Menu size={20}/>}
            </button>
            <div><strong>GDG DevFest 2026</strong></div>
          </div>
          <nav className="top-route-nav" aria-label="Primary">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className={pathname === href ? "top-route-link active" : "top-route-link"}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="topbar-right">
            <span className="connection"><i />Online</span>
            <div className="profile-menu">
              <button
                type="button"
                className="profile-trigger"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
              >
                <div className="avatar small">{initials}</div>
                <div className="profile-trigger-copy"><strong>{name}</strong><small>{roleLabel}</small></div>
                <ChevronDown size={16} className={profileMenuOpen ? "chevron open" : "chevron"}/>
              </button>
              {profileMenuOpen ? (
                <div className="profile-dropdown" role="menu">
                  <div className="profile-dropdown-head">
                    <div className="avatar">{initials}</div>
                    <div><strong>{name}</strong><small>{roleLabel}</small></div>
                  </div>
                  <button type="button" className="sign-out-button" onClick={() => void handleSignOut()} disabled={signingOut} role="menuitem">
                    <LogOut size={18}/>
                    <span>{signingOut ? "Signing out…" : "Sign out"}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>
        {mobileNavOpen ? (
          <div className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)}>
            <aside className="mobile-nav-drawer" onClick={(event) => event.stopPropagation()}>
              <div className="mobile-nav-head">
                <strong>Menu</strong>
                <button type="button" className="mobile-menu-button" aria-label="Close menu" onClick={() => setMobileNavOpen(false)}>
                  <X size={20}/>
                </button>
              </div>
              <nav className="mobile-nav-links">
                {links.map(([href, label, Icon]) => (
                  <Link key={href} href={href} className={pathname === href ? "nav-link active" : "nav-link"} onClick={() => setMobileNavOpen(false)}>
                    <Icon size={20} strokeWidth={2} /><span>{label}</span>
                  </Link>
                ))}
              </nav>
            </aside>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
