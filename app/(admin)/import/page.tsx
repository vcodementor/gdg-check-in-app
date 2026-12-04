"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import * as XLSX from "xlsx";
import { AppShell } from "../../../components/AppShell";

type AppField = "order_id" | "name" | "email_id" | "phone" | "company" | "ticket_type" | "swag_size";

const fields: { key: AppField; label: string; required?: boolean }[] = [
  { key: "order_id", label: "Order ID", required: true },
  { key: "name", label: "Name", required: true },
  { key: "email_id", label: "Email ID" },
  { key: "phone", label: "Phone" },
  { key: "company", label: "Company" },
  { key: "ticket_type", label: "Ticket Type" },
  { key: "swag_size", label: "Swag Size" },
];

export default function ImportPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const previewRows = useMemo(() => rows.slice(0, 8), [rows]);

  function autoMap(column: string) {
    const normalized = column.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (/^(ticket|order)/.test(normalized) && /(id|no|number)/.test(normalized)) return "order_id";
    if (/(ticketid|ticketnumber|ordernumber|orderid)/.test(normalized)) return "order_id";
    if (/^(fullname|attendeename|name)$/.test(normalized)) return "name";
    if (/email|mail/.test(normalized)) return "email_id";
    if (/phone|mobile|tel/.test(normalized)) return "phone";
    if (/company|organisation|organization/.test(normalized)) return "company";
    if (/tickettype|category|badge|type/.test(normalized)) return "ticket_type";
    if (/swag|shirt|tshirt|size/.test(normalized)) return "swag_size";
    return "";
  }

  async function readFile(file: File) {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error("The selected workbook has no sheets.");
      const parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
      if (!parsed.length) throw new Error("The selected sheet has no attendee rows.");
      const foundHeaders = Object.keys(parsed[0]);
      const nextMapping: Record<string, string> = {};
      fields.forEach((field) => {
        const match = foundHeaders.find((header) => autoMap(header) === field.key);
        if (match) nextMapping[field.key] = match;
      });
      setFileName(file.name);
      setHeaders(foundHeaders);
      setRows(parsed);
      setMapping(nextMapping);
      setStep(2);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read this file.");
    } finally {
      setLoading(false);
    }
  }

  async function importRows() {
    if (!mapping.order_id || !mapping.name) {
      setError("Map both Order ID and Name before importing.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/attendees/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, mapping }),
      });
      const contentType = response.headers.get("content-type") ?? "";
      const raw = await response.text();
      let data: Record<string, unknown> = {};
      if (contentType.includes("application/json") && raw) {
        data = JSON.parse(raw);
      } else if (!response.ok) {
        throw new Error(`Import request failed (${response.status}). Please refresh and try again.`);
      } else {
        throw new Error(raw?.trim() || "The server returned an unexpected response.");
      }
      if (!response.ok) throw new Error(String(data.error ?? "Import failed"));
      setStep(4);
      setNotice(`${data.imported} attendees imported. ${data.skippedDuplicates ?? 0} duplicate rows skipped.${data.invalidRows ? ` ${data.invalidRows} invalid rows skipped.` : ""}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="content">
        <div className="page-heading">
          <div><p className="eyebrow">Attendee data</p><h1>Import Excel</h1><p>Excel or CSV is the source of truth for scanner and desk records</p></div>
          <button className="button" onClick={() => { setStep(1); setRows([]); setHeaders([]); setFileName(""); setError(""); setNotice(""); }}>Start over</button>
        </div>

        <div className="import-layout">
          <div className="steps">
            {["Upload", "Map columns", "Preview", "Complete"].map((label, index) => (
              <div key={label} className={`step ${step > index + 1 ? "done" : step === index + 1 ? "active" : ""}`}><i>{step > index + 1 ? "✓" : index + 1}</i>{label}</div>
            ))}
          </div>

          {error ? <div className="rule-error" style={{ marginBottom: 12 }}>{error}</div> : null}
          {notice ? <div className="rule-success" style={{ marginBottom: 12 }}>{notice}</div> : null}

          {step === 1 ? (
            <section className="panel upload-panel" onClick={() => inputRef.current?.click()} style={{ cursor: "pointer" }}>
              <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); }} />
              <div><div className="upload-icon">{loading ? <FileSpreadsheet size={28}/> : <Upload size={28}/>}</div><h2>{loading ? "Reading workbook…" : "Drop or choose attendee file"}</h2><p style={{ color: "#777" }}>Accepted formats: .xlsx, .xls, .csv</p></div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="panel">
              <div className="panel-head"><h2>Map columns</h2><small>{fileName} · {rows.length} rows</small></div>
              <table className="mapping-table"><tbody>
                {fields.map((field) => (
                  <tr key={field.key}><td><strong>{field.label}{field.required ? " *" : ""}</strong></td><td><ArrowRight size={16}/></td><td>
                    <select value={mapping[field.key] ?? ""} onChange={(event) => setMapping((current) => ({ ...current, [field.key]: event.target.value }))} aria-label={`Map ${field.label}`}>
                      <option value="">Ignore column</option>{headers.map((header) => <option key={header} value={header}>{header}</option>)}
                    </select>
                  </td></tr>
                ))}
              </tbody></table>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16, gap: 8 }}>
                <button className="button" onClick={() => setStep(1)}>Back</button>
                <button className="button primary" onClick={() => setStep(3)} disabled={!mapping.order_id || !mapping.name}>Preview rows <ArrowRight size={16}/></button>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section className="panel">
              <div className="panel-head"><h2>Preview</h2><small>First {previewRows.length} of {rows.length} rows</small></div>
              <div style={{ overflowX: "auto" }}><table className="staff-table"><thead><tr>{fields.map((field) => <th key={field.key}>{field.label}</th>)}</tr></thead>
                <tbody>{previewRows.map((row, index) => <tr key={index}>{fields.map((field) => <td key={field.key}>{mapping[field.key] ? String(row[mapping[field.key]] ?? "") : "—"}</td>)}</tr>)}</tbody>
              </table></div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16, gap: 8 }}>
                <button className="button" onClick={() => setStep(2)}>Back</button>
                <button className="button primary" onClick={() => void importRows()} disabled={loading}>{loading ? "Importing…" : `Import ${rows.length} rows`}<ArrowRight size={16}/></button>
              </div>
            </section>
          ) : null}

          {step === 4 ? (
            <section className="panel" style={{ textAlign: "center", padding: 48 }}>
              <CheckCircle2 size={56} style={{ color: "var(--green)" }}/>
              <h2>Import complete</h2>
              <p style={{ color: "#777" }}>The attendee table is now available to QR scanning, manual search and desk staff.</p>
              <button className="button primary" onClick={() => setStep(1)}>Import another file</button>
            </section>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
