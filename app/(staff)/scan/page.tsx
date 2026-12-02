"use client";

import { useState } from "react";
import { Flashlight, FlipHorizontal2, Search, CheckCircle2 } from "lucide-react";
import { AppShell } from "../../../components/AppShell";

export default function ScanPage() {
  const [confirmed, setConfirmed] = useState(false);
  const [search, setSearch] = useState("");
  const attendees = [
    ["Maria Garcia","Acme Corp","VIP","A1042","Checked in"],
    ["John Adams","Northstar","General","B2081","Not arrived"],
    ["Priya Shah","Dev Tools","Speaker","C3304","Completed"],
  ].filter((r) => r.join(" ").toLowerCase().includes(search.toLowerCase()));
  return <AppShell><div className="scan-layout">
    <section className="camera-panel">
      <div className="camera">
        <div className="camera-grid"/><div className="scan-guide"><i className="corner a"/><i className="corner b"/><i className="corner c"/><i className="corner d"/></div>
        <div className="camera-label">Point camera at QR code</div>
      </div>
      <div className="camera-actions"><button className="button"><Flashlight size={18}/>Torch</button><button className="button"><FlipHorizontal2 size={18}/>Flip camera</button></div>
    </section>
    <aside className="scan-side">
      {confirmed ? <div className="attendee-row" style={{background:"var(--pastel-green)",padding:20,marginBottom:16}}><div><CheckCircle2/><strong style={{fontSize:20,marginTop:8}}>Checked in. Desk A.</strong><small>Maria Garcia · A1042</small></div></div> : null}
      <div className="search-box"><Search size={18}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search name, email or ticket"/></div>
      <div className="recent-title"><h3>Recent scans</h3><span className="status-pill">412 today</span></div>
      <div className="recent-list">{attendees.map((a)=><button key={a[3]} className="attendee-row" onClick={()=>setConfirmed(a[3]==="A1042")} style={{textAlign:"left",width:"100%"}}><div><strong>{a[0]}</strong><small>{a[1]} · #{a[3]}</small></div><span className={`status-pill ${a[4]==="Not arrived"?"grey":a[4]==="Checked in"?"yellow":""}`}>{a[4]}</span></button>)}</div>
    </aside>
  </div></AppShell>;
}
