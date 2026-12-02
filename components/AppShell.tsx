"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Building2, ClipboardCheck, ContactRound, LayoutDashboard, ScanLine, Search, Upload, Users } from "lucide-react";

const adminLinks = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/import", "Import", Upload],
  ["/staff", "Staff", Users],
  ["/reports", "Reports", ClipboardCheck],
  ["/scan", "Scan", ScanLine],
  ["/desks", "Desks", Building2],
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand-lockup" aria-label="GDG on Campus home">
          <div className="brand-mark"><span /><span /><span /><span /></div>
          <div><strong>GDG on Campus</strong><small>University Chapter</small></div>
        </Link>
        <nav>
          {adminLinks.map(([href, label, Icon]) => (
            <Link key={href} href={href} className={pathname === href ? "nav-link active" : "nav-link"}>
              <Icon size={20} strokeWidth={2} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer"><div className="avatar">SA</div><div><strong>Sara Admin</strong><small>Organizer</small></div></div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div><strong>DevFest 2026</strong><span>Check-in</span></div>
          <div className="topbar-right"><span className="connection"><i />Online</span><div className="avatar small">SA</div></div>
        </header>
        {children}
      </main>
    </div>
  );
}
