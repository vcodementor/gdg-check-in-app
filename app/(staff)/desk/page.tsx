"use client";

import { useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { AppShell } from "../../../components/AppShell";

export default function DeskPage(){
  const [selected,setSelected]=useState(0);
  const [id,setId]=useState(true); const [swag,setSwag]=useState(false);
  const people=[
    ["Maria Garcia","VIP","09:42","M"],["John Adams","General","09:44","L"],["Aisha Patel","General","09:51","S"]
  ];
  return <AppShell><div className="desk-layout"><div className="desk-header"><div><p className="eyebrow">Your station</p><h1>Desk A</h1></div><div className="status-pill">Queue: {people.length}</div></div>
  <div className="queue-grid"><div><div className="search-box" style={{marginBottom:12}}><Search size={18}/><input placeholder="Scan or search ticket"/></div><div className="queue-list">{people.map((p,i)=><button key={p[0]} onClick={()=>setSelected(i)} className="queue-row" style={{textAlign:"left",width:"100%"}}><div><strong>{p[0]}</strong><small>Checked in {p[2]} · T-shirt {p[3]}</small></div><span className="type-pill">{p[1]}</span></button>)}</div></div>
  <aside className="detail-panel"><p className="eyebrow">Selected attendee</p><h2>{people[selected][0]}</h2><p><span className="type-pill">{people[selected][1]}</span></p><div className="toggle-card"><div><strong>ID collected</strong><br/><small>Government ID</small></div><button onClick={()=>setId(!id)} className={`toggle ${id?"on":""}`} aria-label="Toggle ID"><i/></button></div><div className="toggle-card"><div><strong>Swag collected</strong><br/><small>T-shirt: {people[selected][3]}</small></div><button onClick={()=>setSwag(!swag)} className={`toggle ${swag?"on":""}`} aria-label="Toggle swag"><i/></button></div><button className="button primary" style={{width:"100%"}} disabled={!id||!swag}>Mark completed</button></aside></div></div></AppShell>
}
