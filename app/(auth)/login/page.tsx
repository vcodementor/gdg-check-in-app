"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, LockKeyhole, Mail, UserCheck } from "lucide-react";
import { createClient } from "@/utils/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const queryError = new URLSearchParams(window.location.search).get("error");
    if (queryError === "not_staff") {
      setError("This account is authenticated but no active staff profile is linked. Ask an admin to add it.");
    } else if (queryError === "auth") {
      setError("Authentication failed. Try signing in again.");
    }
  }, []);

  async function handleLogin() {
    if (loading) return;

    const normalizedEmail = email.trim();

    if (!normalizedEmail || !password) {
      setError("Enter both email and password.");
      return;
    }

    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (signInError || !data.session || !data.user) {
      setError(signInError?.message ?? "Login failed. Check your email and password.");
      setLoading(false);
      return;
    }

    const { data: staff, error: staffError } = await supabase
      .from("staff")
      .select("role_id")
      .eq("user_id", data.user.id)
      .eq("active", true)
      .maybeSingle();

    if (staffError) {
      const missingTable = staffError.code === "PGRST205";
      setError(missingTable
        ? "Database setup is incomplete: public.staff was not found. Run both Supabase migrations, then refresh."
        : `Could not load staff profile: ${staffError.message}`);
      setLoading(false);
      await supabase.auth.signOut();
      return;
    }

    if (!staff) {
      setError("This account exists, but no active staff profile is linked to it. Ask an admin to add it.");
      setLoading(false);
      await supabase.auth.signOut();
      return;
    }

    let staffRole = "";
    if (staff?.role_id) {
      const { data: role } = await supabase
        .from("roles")
        .select("name")
        .eq("role_id", staff.role_id)
        .maybeSingle();
      const rawRole = role?.name ?? "";
      staffRole = rawRole === "scanner" || rawRole === "desk" ? "staff" : rawRole;
    }

    if (!staffRole) {
      setError("Your staff account does not have a valid role. Ask an admin to assign one.");
      setLoading(false);
      await supabase.auth.signOut();
      return;
    }

    setEmail("");
    setPassword("");
    setLoading(false);
    window.location.assign(staffRole === "admin" ? "/dashboard" : "/scan");
  }

  return (
    <main className="login-page">
      <section className="login-art" aria-label="GDG on Cloud Toronto brand panel">
        <div className="brand-lockup login-brand">
          <div className="brand-mark">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>Google Developer Group</strong>
            <small>Cloud Toronto</small>
          </div>
        </div>
        <div className="login-illustration">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="ticket-card">
            <div className="qr">▦</div>
            <div>
              <small>CHECK-IN PASS</small>
              <strong>DEVFEST 2026</strong>
            </div>
          </div>
          <div className="float-pill blue">✓</div>
          <div className="float-pill green">ID</div>
        </div>
        <p className="login-quote">
          Fast entry. Friendly desks. <strong>Zero fuss.</strong>
        </p>
      </section>
      <section className="login-form-wrap">
        <div className="login-form">
          <div className="mobile-brand">
            <div className="brand-mark">
              <span />
              <span />
              <span />
              <span />
            </div>
            <strong>GDG Cloud Toronto</strong>
          </div>
          <p className="eyebrow">DevFest 2026 · Staff portal</p>
          <h1>
            Welcome back<span>.</span>
          </h1>
          <p className="subtitle">Sign in to manage the check-in experience.</p>
          <label>
            Email
            <div className="input-wrap">
              <Mail size={18} />
              <input
                type="email"
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="please enter your email"
                aria-label="Staff email"
              />
            </div>
          </label>
          <label>
            Password
            <div className="input-wrap">
              <LockKeyhole size={18} />
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void handleLogin();
                }}
                placeholder="••••••••"
                aria-label="Password"
              />
            </div>
          </label>
          {error ? (
            <p style={{ color: "#EA4335", fontSize: 13, fontWeight: 700 }}>{error}</p>
          ) : null}
          <button className="login-button" onClick={handleLogin} disabled={loading || !email.trim() || !password}>
            {loading ? "Signing in…" : "Log in"} <ArrowRight size={19} />
          </button>
          <div className="login-help">
            <span>Attendee? </span>
            <Link href="/self-checkin" style={{ color: "var(--blue)", fontWeight: 800, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <UserCheck size={15} /> Go to Self Check-In
            </Link>
          </div>
        </div>
        <footer>#GDGCloudToronto · Google Developer Group Cloud Toronto </footer>
      </section>
    </main>
  );
}
