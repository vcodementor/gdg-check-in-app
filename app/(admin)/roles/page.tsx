"use client";

import { useEffect, useState } from "react";
import { KeyRound, Plus, ShieldCheck } from "lucide-react";
import { AppShell } from "../../../components/AppShell";

type Role = { role_id: number; name: string; description: string; active: boolean };
type Permission = { permission_id: number; key: string; description: string; active: boolean };

export default function RolesPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [mappings, setMappings] = useState<{ role_id: number; permission_id: number }[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/admin/roles");
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Failed to load roles"); return; }
    setRoles(data.roles ?? []); setPermissions(data.permissions ?? []); setMappings(data.mappings ?? []);
  }

  useEffect(() => { void load(); }, []);

  async function addRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/admin/roles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.get("name"), description: form.get("description") }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Could not add role"); return; }
    event.currentTarget.reset(); setNotice("Role created"); await load();
  }

  async function toggle(roleId: number, permissionId: number) {
    const granted = !mappings.some((item) => item.role_id === roleId && item.permission_id === permissionId);
    setError(""); setNotice("");
    const response = await fetch("/api/admin/roles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role_id: roleId, permission_id: permissionId, granted }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Could not update permission"); return; }
    setMappings((current) => granted ? [...current, { role_id: roleId, permission_id: permissionId }] : current.filter((item) => !(item.role_id === roleId && item.permission_id === permissionId)));
  }

  return (
    <AppShell>
      <div className="content">
        <div className="page-heading"><div><p className="eyebrow">Security</p><h1>Roles & permissions</h1><p>Control what each staff role can access</p></div></div>
        {error ? <div className="rule-error" style={{ marginBottom: 12 }}>{error}</div> : null}
        {notice ? <div className="rule-success" style={{ marginBottom: 12 }}>{notice}</div> : null}

        <div className="desk-config-grid">
          <section className="panel">
            <div className="panel-head"><h2><ShieldCheck size={18}/> Permission matrix</h2><small>Check to grant</small></div>
            <div style={{ overflowX: "auto" }}>
              <table className="staff-table" style={{ minWidth: 680 }}>
                <thead><tr><th>Permission</th>{roles.map((role) => <th key={role.role_id}>{role.name}</th>)}</tr></thead>
                <tbody>{permissions.map((permission) => (
                  <tr key={permission.permission_id}><td><strong>{permission.key}</strong><br/><small style={{ color: "#777" }}>{permission.description}</small></td>{roles.map((role) => {
                    const checked = mappings.some((item) => item.role_id === role.role_id && item.permission_id === permission.permission_id);
                    return <td key={role.role_id}><button type="button" aria-label={`${checked ? "Revoke" : "Grant"} ${permission.key} for ${role.name}`} onClick={() => void toggle(role.role_id, permission.permission_id)} className={`switch-button ${checked ? "on" : ""}`}><i/></button></td>;
                  })}</tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          <aside className="panel">
            <div className="panel-head"><h2><KeyRound size={18}/> Add role</h2></div>
            <form onSubmit={addRole}>
              <label>Role name<div className="input-wrap"><input name="name" placeholder="event-manager" required/></div></label>
              <label>Description<div className="input-wrap"><input name="description" placeholder="Can manage reports"/></div></label>
              <button type="submit" className="button primary" style={{ width: "100%", marginTop: 12 }}><Plus size={16}/>Create role</button>
            </form>
            <div style={{ marginTop: 20 }}><p className="eyebrow">Current roles</p>{roles.map((role) => <div className="desk-preview-row" key={role.role_id}><div><strong>{role.name}</strong><br/><small>{role.description}</small></div><span className={`status-pill ${role.active ? "" : "grey"}`}>{role.active ? "Active" : "Disabled"}</span></div>)}</div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
