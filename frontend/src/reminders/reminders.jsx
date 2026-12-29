import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';

// Reminders: licences, documents, insurance, vehicles and permits with an expiry date.
// Same look as the Warranty page (wa-* classes); rm-* classes only add what Warranty does not have.
const TZ='Asia/Kuala_Lumpur';
const TONE={ACTIVE:'wa-g',EXPIRING:'wa-y',EXPIRED:'wa-r'};
const DAY_OPTIONS=[90,60,30,14,7,3,1];
const ACCEPT='image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf';
const fmtDate=v=>{try{return new Date(String(v)+'T00:00:00+08:00').toLocaleDateString('en-GB',{timeZone:TZ,day:'numeric',month:'short',year:'numeric'});}catch{return String(v||'');}};
const shortSpan=n=>{const y=Math.floor(n/365),m=Math.floor(n%365/30);if(y)return `${y}y${m?` ${m}m`:''}`;if(n>=30)return `${Math.floor(n/30)}m`;return `${n}`;};
const longSpan=n=>{const y=Math.floor(n/365),m=Math.floor(n%365/30);if(y)return `${y} yr${m?` ${m} mo`:''}`;if(n>=30){const mm=Math.floor(n/30);return `${mm} month${mm===1?'':'s'}`;}return `${n} day${n===1?'':'s'}`;};
const fileSize=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
const newRequestId=()=>'rm-'+(crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));
const isPdf=f=>f?.mime==='application/pdf';
// Phones/tablets (and browsers without a built-in PDF viewer) cannot show a PDF inside the page:
// Chrome on Android shows its own "Open" box there, which does not work for private files. Those get our own Open button.
const inlinePdf=()=>{try{return navigator.pdfViewerEnabled!==false&&!window.matchMedia('(pointer:coarse)').matches&&!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);}catch{return false;}};

function Ring({item}){
 const d=item.days_left;
 const pct=item.status==='EXPIRED'?100:Math.max(3,Math.min(100,Math.round(d/365*100)));
 return <span className={'wa-ring '+TONE[item.status]} style={{'--p':pct}} role="img" aria-label={d<0?'Expired':`${longSpan(d)} left`}>
  <span>{d<0?<><b>0</b><small>expired</small></>:d<30?<><b>{d}</b><small>{d===1?'day left':'days left'}</small></>:<><b>{shortSpan(d)}</b><small>left</small></>}</span>
 </span>;
}

// Small JPEG preview for the list, made in the browser (the original file is uploaded unchanged).
const makeThumb=file=>new Promise(resolve=>{
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)){resolve('');return;}
 const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{try{const s=Math.min(1,320/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*s));c.height=Math.max(1,Math.round(img.naturalHeight*s));c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',0.72));}catch{resolve('');}finally{URL.revokeObjectURL(url);}};
 img.onerror=()=>{URL.revokeObjectURL(url);resolve('');};img.src=url;
});

function FileTile({file,onOpen,onRemove}){
 return <span className="rm-file">
  <button type="button" className="rm-file-open" onClick={onOpen} title={file.name} aria-label={'Open '+file.name}>
   {file.thumb?<img src={file.thumb} alt=""/>:<i className="rm-doc" aria-hidden="true"/>}{isPdf(file)&&<em>PDF</em>}
  </button>
  {onRemove&&<button type="button" className="rm-file-remove" aria-label={'Remove '+file.name} onClick={onRemove}>×</button>}
 </span>;
}

// Full-screen viewer: photos with zoom (buttons, wheel, pinch) and drag; PDF in the browser's own viewer.
function Viewer({files,start,loadFile,onClose}){
 const [index,setIndex]=useState(start),[urls,setUrls]=useState({}),[error,setError]=useState(''),[zoom,setZoom]=useState(1),[rotate,setRotate]=useState(0),[pan,setPan]=useState({x:0,y:0});
 const pointers=useRef(new Map()),gesture=useRef(null),swipe=useRef(null),made=useRef([]);
 const file=files[index];
 useEffect(()=>{setZoom(1);setRotate(0);setPan({x:0,y:0});setError('');if(!file||urls[file.id])return;let alive=true;
  loadFile(file.id).then(blob=>{if(!alive)return;const u=URL.createObjectURL(blob);made.current.push(u);setUrls(x=>({...x,[file.id]:u}));}).catch(e=>{if(alive)setError(e.message||'The file could not be opened.');});
  return()=>{alive=false};},[file?.id]);
 useEffect(()=>()=>made.current.forEach(u=>URL.revokeObjectURL(u)),[]);
 const go=step=>setIndex(i=>(i+step+files.length)%files.length);
 useEffect(()=>{const key=e=>{if(e.key==='Escape')onClose();else if(e.key==='ArrowRight')go(1);else if(e.key==='ArrowLeft')go(-1);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[files.length]);
 const setZ=z=>{const v=Math.min(6,Math.max(1,z));setZoom(v);if(v===1)setPan({x:0,y:0});};
 const down=e=>{e.currentTarget.setPointerCapture?.(e.pointerId);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const p=[...pointers.current.values()];
  if(p.length===2)gesture.current={dist:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),zoom};else if(p.length===1){gesture.current={x:e.clientX,y:e.clientY,pan};swipe.current={x:e.clientX,y:e.clientY};}};
 const move=e=>{if(!pointers.current.has(e.pointerId))return;pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const p=[...pointers.current.values()],g=gesture.current;if(!g)return;
  if(p.length===2&&g.dist){setZ(g.zoom*Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)/g.dist);}else if(p.length===1&&zoom>1&&g.pan){setPan({x:g.pan.x+e.clientX-g.x,y:g.pan.y+e.clientY-g.y});}};
 const up=e=>{pointers.current.delete(e.pointerId);const s=swipe.current;if(pointers.current.size===0&&s&&zoom===1&&files.length>1){const dx=e.clientX-s.x;if(Math.abs(dx)>60)go(dx<0?1:-1);}if(pointers.current.size===0){gesture.current=null;swipe.current=null;}};
 const url=file?urls[file.id]:'';
 const [showInline]=useState(inlinePdf);
 const download=()=>{if(!url)return;const a=document.createElement('a');a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();};
 return <div className="rm-viewer" role="dialog" aria-modal="true" aria-label="File viewer">
  <div className="rm-viewer-bar">
   <div className="rm-viewer-name"><b>{file?.name}</b><small>{index+1} / {files.length} · {fileSize(file?.size||0)}</small></div>
   <div className="rm-viewer-tools">
    {!isPdf(file)&&<><button type="button" aria-label="Zoom out" onClick={()=>setZ(zoom/1.4)}>−</button><span>{Math.round(zoom*100)}%</span><button type="button" aria-label="Zoom in" onClick={()=>setZ(zoom*1.4)}>+</button><button type="button" onClick={()=>{setZ(1);setRotate(0);}}>Fit</button><button type="button" aria-label="Rotate" onClick={()=>setRotate(r=>(r+90)%360)}>⟳</button></>}
    {isPdf(file)&&url&&showInline&&<a href={url} target="_blank" rel="noopener">Open</a>}
    <button type="button" onClick={download} disabled={!url}>Download</button>
    <button type="button" aria-label="Close" onClick={onClose}>✕</button>
   </div>
  </div>
  <div className="rm-viewer-stage" onWheel={e=>{if(!isPdf(file))setZ(zoom*(e.deltaY<0?1.15:1/1.15));}} onPointerDown={isPdf(file)?undefined:down} onPointerMove={isPdf(file)?undefined:move} onPointerUp={isPdf(file)?undefined:up} onPointerCancel={isPdf(file)?undefined:up}>
   {error?<p className="rm-viewer-msg">{error}</p>:!url?<p className="rm-viewer-msg">Loading…</p>:isPdf(file)?(showInline?<iframe title={file.name} src={url}/>:<div className="rm-pdf-card"><i className="rm-doc rm-doc-lg" aria-hidden="true"/><b>{file.name}</b><small>PDF · {fileSize(file.size||0)}</small><a className="rm-pdf-open" href={url} target="_blank" rel="noopener">Open PDF</a></div>):
    <img src={url} alt={file.name} draggable="false" style={{transform:`translate(${pan.x}px,${pan.y}px) scale(${zoom}) rotate(${rotate}deg)`}}/>}
   {files.length>1&&<><button type="button" className="rm-viewer-prev" aria-label="Previous file" onClick={()=>go(-1)}>‹</button><button type="button" className="rm-viewer-next" aria-label="Next file" onClick={()=>go(1)}>›</button></>}
  </div>
  {files.length>1&&<div className="rm-viewer-strip">{files.map((f,i)=><FileTile key={f.id} file={f} onOpen={()=>setIndex(i)}/>)}</div>}
 </div>;
}

// In-app confirmation with Cancel / action, styled with the existing SP-Manager message box classes.
function ConfirmBox({ask,onClose}){
 const cancelRef=useRef(null);
 useEffect(()=>{cancelRef.current?.focus();const key=e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[]);
 return <div className="sp-messagebox-backdrop rm-confirm" role="alertdialog" aria-modal="true" aria-labelledby="rm-confirm-title" aria-describedby="rm-confirm-text" onMouseDown={onClose}>
  <div className="sp-messagebox" onMouseDown={e=>e.stopPropagation()}>
   <div className={'sp-messagebox-icon '+(ask.danger?'error':'warning')} aria-hidden="true">!</div>
   <div className="sp-messagebox-content"><div className="sp-messagebox-kicker">SP-MANAGER</div><h2 id="rm-confirm-title">{ask.title}</h2><p id="rm-confirm-text">{ask.message}</p></div>
   <button type="button" className="sp-messagebox-close" aria-label="Close" onClick={onClose}>×</button>
   <div className="sp-messagebox-actions rm-confirm-actions"><button ref={cancelRef} type="button" className="rm-confirm-cancel" onClick={onClose}>Cancel</button><button type="button" className={'sp-messagebox-ok'+(ask.danger?' rm-confirm-danger':'')} onClick={()=>{onClose();ask.onOk();}}>{ask.okLabel}</button></div>
  </div>
 </div>;
}

function DaysPicker({value,onChange}){
 return <div className="rm-pills" role="group" aria-label="Remind before">{DAY_OPTIONS.map(d=>{const on=value.includes(d);return <button type="button" key={d} className={on?'on':''} aria-pressed={on} aria-label={d+(d===1?' day':' days')+' before'} onClick={()=>onChange(on?value.filter(x=>x!==d):[...value,d].sort((a,b)=>b-a))}>{d}</button>;})}</div>;
}

function FilePicker({queued,setQueued,existing,limits,onRemoveExisting,onOpenExisting}){
 const input=useRef(null),[error,setError]=useState('');
 const total=(existing?.length||0)+queued.length;
 const add=list=>{setError('');const next=[...queued];for(const f of list){
   if(total+next.length-queued.length>=limits.files){setError(`Up to ${limits.files} files.`);break;}
   if(!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)&&!/\.(jpe?g|png|webp|pdf)$/i.test(f.name)){setError(f.name+': only JPG, PNG, WEBP or PDF.');continue;}
   if(f.size>limits.bytes){setError(f.name+': larger than '+Math.round(limits.bytes/1048576)+' MB.');continue;}
   next.push({key:Math.random().toString(36).slice(2),file:f,url:f.type.startsWith('image/')?URL.createObjectURL(f):''});}
  setQueued(next);};
 return <div className="rm-field rm-wide"><span className="rm-label">Photos / PDF</span>
  <div className="rm-files">
   {(existing||[]).map((f,i)=><FileTile key={f.id} file={f} onOpen={()=>onOpenExisting(i)} onRemove={onRemoveExisting?()=>onRemoveExisting(f):null}/>)}
   {queued.map(q=><span className="rm-file" key={q.key}><span className="rm-file-open">{q.url?<img src={q.url} alt=""/>:<i className="rm-doc" aria-hidden="true"/>}{q.file.type==='application/pdf'&&<em>PDF</em>}</span><button type="button" className="rm-file-remove" aria-label={'Remove '+q.file.name} onClick={()=>setQueued(queued.filter(x=>x.key!==q.key))}>×</button></span>)}
   {total<limits.files&&<button type="button" className="secondary rm-add-file" onClick={()=>input.current?.click()}>+ Add file</button>}
   <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={e=>{add([...e.target.files]);e.target.value='';}}/>
  </div>
  {error&&<small className="rm-error">{error}</small>}
 </div>;
}

export default function Reminders({request,canManage,focusId=0,defaultOutletId}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[filter,setFilter]=useState('All'),[q,setQ]=useState(''),[open,setOpen]=useState(focusId||null),[archived,setArchived]=useState(false);
 const [ask,setAsk]=useState(null),[form,setForm]=useState(null),[renew,setRenew]=useState(null),[viewer,setViewer]=useState(null),[busy,setBusy]=useState(false),[formError,setFormError]=useState(''),[queued,setQueued]=useState([]);
 const seq=useRef(0);
 const load=useCallback(async()=>{const id=++seq.current;setError('');try{const r=await request('list',archived?{archived:'1'}:{});if(id===seq.current)setData(r);}catch(e){if(id===seq.current)setError(e.message||'Reminders could not be loaded.');}},[request,archived]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(focusId&&data){const el=document.getElementById('rm-'+focusId);el?.scrollIntoView({block:'center'});}},[focusId,data]);
 const items=data?.reminders||[];
 const limits=data?.limits||{files:10,bytes:15*1048576};
 const categories=data?.categories||['Licence','Document','Insurance','Vehicle','Permit','Agreement','Other'];
 const outlets=data?.outlets||[];
 const sum=useMemo(()=>({ACTIVE:items.filter(i=>i.status==='ACTIVE').length,EXPIRING:items.filter(i=>i.status==='EXPIRING').length,EXPIRED:items.filter(i=>i.status==='EXPIRED').length}),[items]);
 const shown=items.filter(i=>(filter==='All'||i.category===filter)&&(!q.trim()||[i.title,i.reference_no,i.outlet_code,i.outlet_name,i.notes].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
 const replace=r=>setData(d=>d?{...d,reminders:d.reminders.map(x=>x.id===r.id?r:x)}:d);
 const clearQueue=()=>{queued.forEach(x=>x.url&&URL.revokeObjectURL(x.url));setQueued([]);};
 const uploadQueued=async id=>{let last=null;const failed=[];for(const x of queued){try{last=(await request.upload(id,x.file,await makeThumb(x.file))).reminder;}catch(e){failed.push(x.file.name+': '+(e.message||'upload failed'));}}return {last,failed};};
 const startNew=()=>{clearQueue();setFormError('');setForm({request_id:newRequestId(),title:'',category:categories[0],outlet_id:Number(defaultOutletId)||outlets[0]?.id||'',reference_no:'',expiry_date:'',remind_days:[60,30,7,1],notes:''});};
 const startEdit=i=>{clearQueue();setFormError('');setForm({request_id:newRequestId(),id:i.id,version:i.version,title:i.title,category:i.category,outlet_id:i.outlet_id,reference_no:i.reference_no,expiry_date:i.expiry_date,remind_days:i.remind_days,notes:i.notes,files:i.files});};
 const save=async e=>{e.preventDefault();if(busy)return;setBusy(true);setFormError('');
  try{const r=await request('save',{...form,files:undefined},true);let saved=r.reminder;
   if(queued.length){const u=await uploadQueued(saved.id);if(u.last)saved=u.last;if(u.failed.length){setFormError('Saved, but: '+u.failed.join(' · '));setForm({...form,id:saved.id,version:saved.version,request_id:newRequestId(),files:saved.files});clearQueue();await load();return;}}
   clearQueue();setForm(null);setOpen(saved.id);await load();}
  catch(err){setFormError(err.message||'The reminder could not be saved.');if(err.status)setForm(f=>f&&({...f,request_id:newRequestId()}));}finally{setBusy(false);}};
 // Permanent delete: the reminder and all its photos/PDFs. Asks first, with the file count.
 const remove=i=>{const n=(i.files||[]).length;setAsk({title:'Delete reminder?',message:'"'+i.title+'"'+(n?' and its '+n+' attached file'+(n===1?'':'s'):'')+' will be deleted permanently.\nThis cannot be undone.',okLabel:'Delete',danger:true,onOk:()=>act('delete',i)});};
 const act=async(action,i)=>{if(busy)return;setBusy(true);setError('');try{await request(action,{id:i.id,version:i.version,request_id:newRequestId()},true);setForm(null);await load();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const removeFile=f=>setAsk({title:'Remove file?',message:f.name+' will be removed from this reminder.',okLabel:'Remove',danger:true,onOk:async()=>{try{const r=await request('delete-file',{file_id:f.id},true);replace(r.reminder);if(form?.id===r.reminder.id)setForm(x=>({...x,version:r.reminder.version,files:r.reminder.files}));}catch(e){setFormError(e.message);}}});
 const saveRenew=async e=>{e.preventDefault();if(busy)return;setBusy(true);setFormError('');
  try{const r=await request('renew',{id:renew.item.id,version:renew.item.version,expiry_date:renew.expiry_date,reference_no:renew.reference_no,request_id:renew.request_id},true);
   if(queued.length){const u=await uploadQueued(r.reminder.id);if(u.failed.length)setError('Renewed, but: '+u.failed.join(' · '));}
   clearQueue();setRenew(null);setOpen(r.reminder.id);await load();}
  catch(err){setFormError(err.message||'Renew failed.');if(err.status)setRenew(r=>r&&({...r,request_id:newRequestId()}));}finally{setBusy(false);}};
 const kinds=categories.filter(c=>items.some(i=>i.category===c));

 return <section className="wa-page rm-page">
  <div className="wa-hero">
   <form className="wa-search" role="search" onSubmit={e=>e.preventDefault()}>
    <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search reminders" aria-label="Search reminders"/>
    {canManage&&!archived&&<button type="button" className="wa-check" onClick={startNew}>+ Add</button>}
   </form>
   {!archived&&<div className="wa-stats"><div><b className="wa-g">{sum.ACTIVE}</b><small>Active</small></div><div><b className="wa-y">{sum.EXPIRING}</b><small>Expiring</small></div><div><b className="wa-r">{sum.EXPIRED}</b><small>Expired</small></div></div>}
  </div>
  <div className="wa-body" aria-live="polite">
   {error&&<p className="wa-error" role="alert">{error}</p>}
   {kinds.length>0&&<div className="wa-chips" role="tablist" aria-label="Category">{['All',...kinds].map(k=><button type="button" role="tab" key={k} aria-selected={filter===k} className={filter===k?'on':''} onClick={()=>setFilter(k)}>{k} <em>{k==='All'?items.length:items.filter(i=>i.category===k).length}</em></button>)}</div>}
   {!data&&!error?<p className="wa-note">Loading…</p>:!shown.length?<div className="wa-empty"><b>{archived?'No archived reminders':items.length?'Nothing matches':'No reminders yet'}</b>{!items.length&&!archived&&canManage&&<small>Tap + Add to save a licence, document or permit with its expiry date.</small>}</div>:
   <ul className="wa-list">{shown.map(i=>{const expanded=open===i.id,tone=TONE[i.status];return <li key={i.id} id={'rm-'+i.id} className="wa-card">
    <button type="button" className="wa-card-main" aria-expanded={expanded} onClick={()=>setOpen(expanded?null:i.id)}>
     <Ring item={i}/>
     <span className="wa-t"><small>{i.category.toUpperCase()}{i.outlet_code?' · '+i.outlet_code:''}</small><b>{i.title}</b>
      <span className="wa-meta"><span className={'wa-pill '+tone}>{i.status==='ACTIVE'?'Active':i.status==='EXPIRING'?'Expiring':'Expired '+fmtDate(i.expiry_date)}</span>{i.days_left>=0&&<span>until {fmtDate(i.expiry_date)}</span>}</span>
     </span>
     <span className="wa-chev" aria-hidden="true">{expanded?'−':'+'}</span>
    </button>
    {expanded&&<dl className="wa-details">
     {i.reference_no&&<div><dt>Reference</dt><dd>{i.reference_no}</dd></div>}
     <div><dt>{i.days_left<0?'Expired on':'Expires on'}</dt><dd>{fmtDate(i.expiry_date)}</dd></div>
     <div><dt>{i.days_left<0?'Expired':'Time left'}</dt><dd className={tone}>{i.days_left<0?longSpan(-i.days_left)+' ago':longSpan(i.days_left)}</dd></div>
     <div><dt>Remind</dt><dd>{i.remind_days.length?i.remind_days.join(' · ')+' days':'—'}</dd></div>
     {i.notes&&<div className="rm-wide"><dt>Notes</dt><dd>{i.notes}</dd></div>}
    </dl>}
    {expanded&&i.files.length>0&&<div className="rm-files rm-card-files">{i.files.map((f,n)=><FileTile key={f.id} file={f} onOpen={()=>setViewer({files:i.files,start:n})}/>)}</div>}
    {expanded&&<div className="wa-receipt">
     <span className="wa-receipt-name">{i.files.length} file{i.files.length===1?'':'s'}</span>
     {i.files.length>0&&<button type="button" onClick={()=>setViewer({files:i.files,start:0})}>View files</button>}
     {canManage&&!archived&&<button type="button" onClick={()=>startEdit(i)}>Edit</button>}
     {canManage&&!archived&&<button type="button" className="wa-primary" onClick={()=>{clearQueue();setFormError('');setRenew({item:i,expiry_date:'',reference_no:i.reference_no,request_id:newRequestId()});}}>Renew</button>}
     {canManage&&archived&&<button type="button" className="rm-delete-btn rm-delete-red" disabled={busy} onClick={()=>remove(i)}>Delete</button>}
     {canManage&&archived&&<button type="button" className="wa-primary" disabled={busy} onClick={()=>act('restore',i)}>Restore</button>}
    </div>}
   </li>})}</ul>}
   <p className="wa-note"><button type="button" className="rm-link" onClick={()=>{setArchived(a=>!a);setFilter('All');setOpen(null);}}>{archived?'← Back to reminders':'Show archived'}</button></p>
  </div>

  {form&&<div className="modal-backdrop" onMouseDown={()=>!busy&&setForm(null)}><form className="modal group-editor-modal rm-modal" onSubmit={save} onMouseDown={e=>e.stopPropagation()}>
   <div className="modal-head"><div><span className="eyebrow">REMINDERS</span><h3>{form.id?'Edit reminder':'New reminder'}</h3></div><button type="button" className="iconbtn" aria-label="Close" onClick={()=>setForm(null)}>×</button></div>
   <div className="group-editor-grid">
    <label className="rm-wide">Title<input autoFocus required maxLength={150} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Business Licence"/></label>
    <label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Outlet<select value={form.outlet_id} onChange={e=>setForm({...form,outlet_id:Number(e.target.value)})}>{outlets.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label>Reference no.<input maxLength={80} value={form.reference_no} onChange={e=>setForm({...form,reference_no:e.target.value})} placeholder="Optional"/></label>
    <label>Expiry date<input type="date" required value={form.expiry_date} onChange={e=>setForm({...form,expiry_date:e.target.value})}/></label>
    <div className="rm-field rm-wide"><span className="rm-label">Remind before (days)</span><DaysPicker value={form.remind_days} onChange={v=>setForm({...form,remind_days:v})}/></div>
    <label className="rm-wide">Notes<input maxLength={500} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Optional"/></label>
    <FilePicker queued={queued} setQueued={setQueued} existing={form.files} limits={limits} onRemoveExisting={form.id?removeFile:null} onOpenExisting={n=>setViewer({files:form.files,start:n})}/>
   </div>
   {formError&&<p className="rm-error" role="alert">{formError}</p>}
   <div className="group-editor-actions">{form.id&&<button type="button" className="secondary rm-archive" disabled={busy} onClick={()=>setAsk({title:'Archive reminder?',message:'"'+form.title+'" stops sending notifications. You can restore it from Show archived.',okLabel:'Archive',onOk:()=>act('archive',form)})}>Archive</button>}{form.id&&<button type="button" className="secondary rm-delete rm-delete-red" disabled={busy} onClick={()=>remove(form)}>Delete</button>}<button type="button" className="secondary" onClick={()=>setForm(null)}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':'✓ Save reminder'}</button></div>
  </form></div>}

  {renew&&<div className="modal-backdrop" onMouseDown={()=>!busy&&setRenew(null)}><form className="modal group-editor-modal rm-modal" onSubmit={saveRenew} onMouseDown={e=>e.stopPropagation()}>
   <div className="modal-head"><div><span className="eyebrow">RENEW</span><h3>{renew.item.title}</h3></div><button type="button" className="iconbtn" aria-label="Close" onClick={()=>setRenew(null)}>×</button></div>
   <div className="group-editor-grid">
    <label>Current expiry<input value={fmtDate(renew.item.expiry_date)} disabled/></label>
    <label>New expiry date<input type="date" required autoFocus min={renew.item.expiry_date} value={renew.expiry_date} onChange={e=>setRenew({...renew,expiry_date:e.target.value})}/></label>
    <label className="rm-wide">Reference no.<input maxLength={80} value={renew.reference_no} onChange={e=>setRenew({...renew,reference_no:e.target.value})}/></label>
    <FilePicker queued={queued} setQueued={setQueued} existing={[]} limits={{...limits,files:Math.max(0,limits.files-renew.item.files.length)}} onOpenExisting={()=>{}}/>
   </div>
   {formError&&<p className="rm-error" role="alert">{formError}</p>}
   <div className="group-editor-actions"><button type="button" className="secondary" onClick={()=>setRenew(null)}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':'✓ Renew'}</button></div>
  </form></div>}

  {ask&&<ConfirmBox ask={ask} onClose={()=>setAsk(null)}/>}
  {viewer&&<Viewer files={viewer.files} start={viewer.start} loadFile={request.file} onClose={()=>setViewer(null)}/>}
 </section>;
}
