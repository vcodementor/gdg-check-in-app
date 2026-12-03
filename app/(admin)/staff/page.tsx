"use client";

import { useEffect, useState } from "react";
import { MoreHorizontal, Plus, X } from "lucide-react";
import { AppShell } from "../../../components/AppShell";

type Desk = { desk_id: number; name: string; active: boolean };
type Staff = {
  user_id: string;
  name: string;
  email: string;
  role: "admin" | "scanner" | "desk";
  desk_id: number | null;
  active: boolean;
  last_active_at: string | null;
  roles: { role_id: number; name: string } | null;
};
type Role = { role_id: number; name: string; description: string; active: boolean };

export default function StaffPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [desks, setDesks] = useState<Desk[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/admin/staff");
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "Failed to load staff");
      return;
    }
    setStaff(data.staff ?? []);
    setDesks(data.desks ?? []);
    setRoles(data.roles ?? []);
  }

  useEffect(() => { void load(); }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const role = String(form.get("role") ?? "scanner");
    const payload = editing
      ? {
          user_id: editing.user_id,
          name: String(form.get("name") ?? "").trim(),
          role,
          desk_id: role === "desk" ? Number(form.get("desk_id")) : null,
          active: form.get("active") === "on",
          password: String(form.get("password") ?? ""),
        }
      : {
          name: String(form.get("name") ?? "").trim(),
          email: String(form.get("email") ?? "").trim(),
          password: String(form.get("password") ?? ""),
          role,
          desk_id: role === "desk" ? Number(form.get("desk_id")) : null,
        };

    const response = await fetch("/api/admin/staff", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "Staff action failed");
      return;
    }
    setOpen(false);
    setEditing(null);
    setNotice(editing ? "Staff updated" : "Staff account created");
    await load();
  }

  function initials(name: string) {
    return name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  }

  function deskName(deskId: number | null) {
    return desks.find((desk) => desk.desk_id === deskId)?.name ?? "—";
  }

  return (
    <AppShell>
      <div className="content">
        <div className="page-heading">
          <div><p className="eyebrow">Team</p><h1>Staff management</h1><p>Create accounts, assign roles and manage desk access</p></div>
          <button className="button primary" onClick={() => { setEditing(null); setError(""); setOpen(true); }}><Plus size={16}/>Add staff</button>
        </div>

        {error ? <div className="rule-error" style={{ marginBottom: 12 }}>{error}</div> : null}
        {notice ? <div className="rule-success" style={{ marginBottom: 12 }}>{notice}</div> : null}

        <table className="staff-table">
          <thead><tr><th>Name</th><th>Role</th><th>Desk</th><th>Status</th><th>Last active</th><th></th></tr></thead>
          <tbody>
            {staff.map((member) => (
              <tr key={member.user_id}>
                <td><div className="table-person"><div className="avatar small">{initials(member.name)}</div><div><strong>{member.name}</strong><small>{member.email}</small></div></div></td>
                <td>{member.roles?.name === "desk" ? "Desk staff" : member.roles?.name === "admin" ? "Admin" : member.roles?.name === "scanner" ? "Scanner" : member.roles?.name ?? "—"}</td>
                <td>{member.roles?.name === "desk" ? deskName(member.desk_id) : "—"}</td>
                <td><span className={`status-pill ${member.active ? "" : "grey"}`}>{member.active ? "Active" : "Disabled"}</span></td>
                <td>{member.last_active_at ? new Date(member.last_active_at).toLocaleString() : "Never"}</td>
                <td><button className="button" style={{ height: 38, padding: "0 10px" }} onClick={() => { setEditing(member); setError(""); setOpen(true); }} aria-label={`Edit ${member.name}`}><MoreHorizontal size={18}/></button></td>
              </tr>
            ))}
          </tbody>
        </table>

        {open ? (
          <div style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(30,30,30,.35)", display: "grid", placeItems: "center", padding: 16 }}>
            <form onSubmit={submit} className="panel" style={{ width: "min(520px, 100%)", maxHeight: "90vh", overflow: "auto" }}>
              <div className="panel-head"><h2>{editing ? "Edit staff" : "Add staff"}</h2><button type="button" className="button" style={{ width: 42, height: 42, padding: 0 }} onClick={() => setOpen(false)}><X size={18}/></button></div>
              {error ? <p className="rule-error">{error}</p> : null}
              <label>Full name<div className="input-wrap"><input name="name" defaultValue={editing?.name ?? ""} required/></div></label>
              {!editing ? <label>Email<div className="input-wrap"><input name="email" type="email" defaultValue="" required/></div></label> : null}
              <label>{editing ? "New password (leave blank to keep)" : "Temporary password"}<div className="input-wrap"><input name="password" type="password" placeholder="Minimum 8 characters" minLength={editing ? 0 : 8}/></div></label>
              <label>Role<select className="desk-config-select" name="role" defaultValue={editing?.roles?.name ?? "scanner"}>{roles.map((role) => <option key={role.role_id} value={role.name}>{role.name}</option>)}</select></label>
              <label>Assigned desk<div><select className="desk-config-select" name="desk_id" defaultValue={editing?.desk_id ?? ""}><option value="">Select desk</option>{desks.filter((desk) => desk.active).map((desk) => <option key={desk.desk_id} value={desk.desk_id}>{desk.name}</option>)}</select></div></label>
              {editing ? <label style={{ display: "flex", alignItems: "center", gap: 10 }}><input type="checkbox" name="active" defaultChecked={editing.active}/> Account active</label> : null}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}><button type="button" className="button" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="button primary">{editing ? "Save changes" : "Create staff"}</button></div>
            </form>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
