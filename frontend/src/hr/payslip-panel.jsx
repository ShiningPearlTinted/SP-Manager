import React,{useEffect,useRef,useState} from 'react';
import {DateInput,showDate,Toast} from "../dr-tool.jsx";

const amount=(value,currency='MYR')=>Number(value||0).toLocaleString('en-MY',{style:'currency',currency});
const monthStart=month=>`${month}-01`;
const monthEnd=month=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'});
// Allowances set per employee in the salary profile; 0.00 means not eligible, so no line is added.
const ALLOWANCES=[['meal_allowance','MEAL ALLOWANCE'],['housing_allowance','HOUSING ALLOWANCE'],['transport_allowance','TRANSPORT ALLOWANCE']];
const SALARY_DEDUCTIONS=[['meal_deduction','MEAL DEDUCTION'],['housing_deduction','HOUSING DEDUCTION'],['transport_deduction','TRANSPORT DEDUCTION']];
const profileLines=(item,list)=>list.filter(([key])=>Number(item?.[key]||0)>0).map(([key,label])=>({label,amount:Number(item[key]).toFixed(2)}));
const allowanceLines=item=>ALLOWANCES.filter(([key])=>Number(item?.[key]||0)>0).map(([key,label])=>({label,amount:Number(item[key]).toFixed(2)}));
const PROFILE_DEDUCTION_LABELS=SALARY_DEDUCTIONS.map(([,label])=>label);
const isProfileDeduction=line=>PROFILE_DEDUCTION_LABELS.includes(String(line?.label||'').trim().toUpperCase());
const isAdvanceLine=line=>/^\s*salary advance repayment\b/i.test(String(line?.label||''));
// Payslip item descriptions are always saved in capital letters.
const cleanLines=lines=>lines.map(line=>({label:String(line.label||'').trim().toUpperCase(),amount:String(line.amount||'')}));
const htmlEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function PayslipField({label,children}) {return <label className="hr-field"><span>{label}</span>{children}</label>;}
function PayslipActionDialog({action,reason,onReasonChange,onCancel,onConfirm,busy,error}) {
  const dialog=useRef(null);
  useEffect(()=>{dialog.current?.showModal();return ()=>dialog.current?.close();},[]);
  const isVoid=action?.kind==='void',isDelete=action?.kind==='delete',danger=isVoid||isDelete;
  return <dialog ref={dialog} className="hr-dialog hr-module hr-confirm-dialog" aria-labelledby="payslip-action-title" onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
    <div className="hr-dialog-head"><div className="hr-confirm-heading"><span className={danger?'hr-confirm-icon danger':'hr-confirm-icon'}>{danger?'!':'✓'}</span><div><h2 id="payslip-action-title">{isDelete?'Delete payslip':isVoid?'Void payslip':'Issue payslip'}</h2><p>{action?.row?.payslip_no}</p></div></div><button type="button" aria-label="Close" disabled={busy} onClick={onCancel}>×</button></div>
    <div className="hr-confirm-body">{error&&<div className="hr-error" role="alert">{error}</div>}{isDelete?<p>Delete payslip <strong>{action?.row?.payslip_no}</strong> for <strong>{action?.row?.full_name_snapshot}</strong> permanently? This cannot be undone. The deletion is recorded in the audit log.</p>:isVoid?<><p>This payslip will be marked <strong>VOID</strong> and kept in the record. Enter a reason to continue.</p><PayslipField label="Reason for voiding"><textarea rows="3" maxLength="500" required autoFocus value={reason} onChange={event=>onReasonChange(event.target.value)} placeholder="Explain why this payslip is being voided"/></PayslipField></>:<><p>Issue this payslip for <strong>{action?.row?.full_name_snapshot}</strong>?</p><div className="hr-confirm-summary"><span>Net pay</span><strong>{amount(action?.row?.net_pay,action?.row?.currency_code)}</strong></div></>}</div>
    <div className="hr-form-actions"><button type="button" disabled={busy} onClick={onCancel}>Cancel</button><button type="button" className={danger?'danger':'primary'} disabled={busy||isVoid&&!reason.trim()} onClick={onConfirm}>{busy?'Processing…':isDelete?'Delete Payslip':isVoid?'Void Payslip':'Issue Payslip'}</button></div>
  </dialog>;
}
const whatsappPhone=value=>{let phone=String(value||'').replace(/\D/g,'');if(phone.startsWith('00'))phone=phone.slice(2);else if(phone.startsWith('0'))phone='60'+phone.slice(1);return phone;};
function PayslipShareDialog({channel,employee,payslipNo,onCancel,onConfirm,busy,error,pdfReady,loading,email:emailValue,phone,onChange}) {
  const dialog=useRef(null);
  useEffect(()=>{dialog.current?.showModal();return ()=>dialog.current?.close();},[]);
  const email=channel==='email';
  return <dialog ref={dialog} className="hr-dialog hr-module hr-confirm-dialog" aria-labelledby="payslip-share-title" onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
    <div className="hr-dialog-head"><div className="hr-confirm-heading"><span className="hr-confirm-icon">{email?'✉':'↗'}</span><div><h2 id="payslip-share-title">{email?'Email payslip':'WhatsApp payslip notice'}</h2><p>{employee||'Employee'}</p></div></div><button type="button" aria-label="Close" disabled={busy} onClick={onCancel}>×</button></div>
    <div className="hr-confirm-body">{error&&<div className="hr-error" role="alert">{error}</div>}
      {loading?<p role="status">Loading employee contact…</p>:email?<>
        <label className="hr-field"><span>Send to email</span><input type="email" value={emailValue||''} maxLength={190} onChange={event=>onChange({email:event.target.value})} placeholder="employee@email.com" required/></label>
        <p className="hr-muted">Payslip {payslipNo} will be emailed with the PDF attached. The address comes from the employee's HR record; changing it here applies to this email only.</p>
      </>:<>
        <label className="hr-field"><span>WhatsApp number</span><input type="tel" value={phone||''} maxLength={30} onChange={event=>onChange({phone:event.target.value})} placeholder="012-345 6789"/></label>
        <p className="hr-muted">On a phone or tablet, the share window opens with the PDF so you can choose WhatsApp. On a computer, the PDF is downloaded and WhatsApp opens to this number with a message; attach the downloaded PDF and press Send. Leave the number empty to choose the contact in WhatsApp.</p>
      </>}
    </div>
    <div className="hr-form-actions"><button type="button" disabled={busy} onClick={onCancel}>Cancel</button><button type="button" className="primary" disabled={busy||loading||(email?!String(emailValue||'').trim():!pdfReady)} onClick={onConfirm}>{busy?'Preparing…':email?'Send email':'Share PDF with WhatsApp'}</button></div>
  </dialog>;
}
// Common payslip items to choose from; "Other" lets the user type their own description.
const EARNING_ITEMS=['SALES INCENTIVE','INCENTIVE','COMMISSION','BONUS','OVERTIME','SPECIAL ALLOWANCE','MEAL ALLOWANCE','HOUSING ALLOWANCE','TRANSPORT ALLOWANCE'];
const DEDUCTION_ITEMS=['EPF','SOCSO','EIS','PCB (INCOME TAX)','MEAL DEDUCTION','HOUSING DEDUCTION','TRANSPORT DEDUCTION','UNPAID LEAVE','LATENESS'];
// One numbered card of payslip lines. Locked rows (basic salary, staff profile deductions, salary advance repayments)
// come first and cannot be edited here; the user adds and edits only the extra lines below them.
function LinesEditor({step,title,addLabel,emptyText,lines,onChange,items=[],locked=[]}) {
  const update=(index,changes)=>onChange(lines.map((line,i)=>i===index?{...line,...changes}:line));
  const isOther=line=>Boolean(line.other)||(String(line.label||'')!==''&&!items.includes(String(line.label).toUpperCase()));
  return <section className="psx-card">
    <div className="psx-card-head"><span className="psx-step">{step}</span><h4>{title}</h4><button type="button" className="psx-add" onClick={()=>onChange([...lines,{label:'',amount:''}])}>+ {addLabel}</button></div>
    {locked.map((line,index)=><div className="psx-row psx-locked" key={`locked-${index}`}>
      <div className="psx-label">{line.label}{line.chip&&<span className="psx-chip">{line.chip}</span>}{line.note&&<small>{line.note}</small>}</div>
      <div className="psx-amt">{Number(line.amount||0).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
      <span className="psx-lock" title="Set automatically">🔒</span>
    </div>)}
    {lines.map((line,index)=><div className="psx-row psx-edit" key={index}>
      <div className="psx-item">
        <select aria-label={`${title} item ${index+1}`} value={isOther(line)?'__other':String(line.label||'').toUpperCase()} onChange={event=>{const value=event.target.value;update(index,value==='__other'?{label:'',other:true}:{label:value,other:false});}}>
          <option value="">Select item</option>{items.map(item=><option key={item} value={item}>{item}</option>)}<option value="__other">OTHER (type your own)</option>
        </select>
        {isOther(line)&&<input aria-label={`${title} description ${index+1}`} value={line.label} maxLength="100" placeholder="Type description" autoFocus={Boolean(line.other)&&!line.label} onChange={event=>update(index,{label:event.target.value.toUpperCase(),other:true})}/>}
      </div>
      <input className="psx-amount-input" aria-label={`${title} amount ${index+1}`} type="number" min="0" step="0.01" value={line.amount} placeholder="0.00" onChange={event=>update(index,{amount:event.target.value})}/>
      <button type="button" className="psx-remove" title="Remove line" aria-label={`Remove ${title} line ${index+1}`} onClick={()=>onChange(lines.filter((_,i)=>i!==index))}>×</button>
    </div>)}
    {!lines.length&&<p className="psx-empty">{emptyText}</p>}
  </section>;
}

export default function PayslipPanel({api,outlet,outletName,can,company,isAdmin=false}) {
  const apiRef=useRef(api);apiRef.current=api;
  const [period,setPeriod]=useState(today().slice(0,7));
  const [rows,setRows]=useState([]),[employees,setEmployees]=useState([]);
  const [employeeId,setEmployeeId]=useState(''),[payDate,setPayDate]=useState(today());
  const [advances,setAdvances]=useState([]),[advanceRepayments,setAdvanceRepayments]=useState({}),[linkedAdvanceIds,setLinkedAdvanceIds]=useState([]);
  const [basicPay,setBasicPay]=useState(''),[fixedAllowance,setFixedAllowance]=useState('0.00');
  const [earnings,setEarnings]=useState([]),[deductions,setDeductions]=useState([]),[notes,setNotes]=useState('');
  const [selected,setSelected]=useState(null),[editingId,setEditingId]=useState(null);
  const [actionDialog,setActionDialog]=useState(null),[actionReason,setActionReason]=useState('');
  const [shareDialog,setShareDialog]=useState(null);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0);
  const canView=can('viewHrSalary'),canManage=can('manageHrSalary')&&canView;
  useEffect(()=>{
    if(!canView){setLoading(false);return;}
    let active=true;setLoading(true);setError('');setSelected(null);setEditingId(null);
    Promise.all([
      apiRef.current('list-payslips',{period_start:monthStart(period)}),
      apiRef.current('payslip-employees',{period_start:monthStart(period)})
    ]).then(([p,e])=>{if(active){setRows(p.payslips||[]);setEmployees(e.employees||[]);setEmployeeId('');setBasicPay('');setFixedAllowance('0.00');setEarnings([]);setDeductions([]);setNotes('');setAdvanceRepayments({});setLinkedAdvanceIds([]);setDraftProfileLines([]);}})
      .catch(e=>{if(active)setError(e.message);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[period,outlet,refresh,canView]);
  useEffect(()=>{
    let active=true;setAdvances([]);
    if(!employeeId){if(!editingId)setAdvanceRepayments({});return ()=>{active=false;};}
    apiRef.current('salary-advances',{employee_id:employeeId}).then(response=>{if(active)setAdvances((response.advances||[]).filter(row=>(row.status==='OPEN'&&Number(row.balance)>0)||linkedAdvanceIds.includes(String(row.id))));}).catch(()=>{if(active)setAdvances([]);});
    return ()=>{active=false;};
  },[employeeId,outlet,editingId,linkedAdvanceIds]);
  const selectedEmployee=employees.find(employee=>String(employee.id)===String(employeeId));
  const sum=lines=>lines.reduce((total,line)=>total+Number(line.amount||0),0);
  // Staff profile deductions come from the salary profile (or from the saved draft if the profile is not loaded).
  const [draftProfileLines,setDraftProfileLines]=useState([]);
  const profileDeductions=(!employeeId?[]:selectedEmployee?profileLines(selectedEmployee,SALARY_DEDUCTIONS):draftProfileLines).map(line=>({...line,chip:'Staff profile'}));
  const advanceLines=Object.entries(advanceRepayments).filter(([,value])=>Number(value)>0).map(([key,value])=>{const item=advances.find(row=>String(row.id)===key);return {label:'SALARY ADVANCE REPAYMENT',chip:item?`Advance ${showDate(item.advance_date)}`:'Salary advance',amount:value};});
  const lockedDeductions=[...profileDeductions,...advanceLines];
  const lockedEarnings=[{label:'BASIC SALARY',amount:basicPay||0,note:'From pay details above'},...(Number(fixedAllowance||0)>0?[{label:'FIXED ALLOWANCE',amount:fixedAllowance,note:'From pay details above'}]:[])];
  const deductionItems=DEDUCTION_ITEMS.filter(item=>!profileDeductions.some(line=>line.label===item));
  const gross=()=>Number(basicPay||0)+Number(fixedAllowance||0)+sum(earnings);
  const advanceTotalExcept=id=>Object.entries(advanceRepayments).reduce((total,[key,value])=>total+(key===String(id)?0:Number(value||0)),0);
  const advanceLimit=item=>Math.max(0,Math.min(Number(item.balance)||0,Math.round((gross()-sum(profileDeductions)-sum(deductions)-advanceTotalExcept(item.id))*100)/100));
  const net=()=>gross()-sum(profileDeductions)-sum(deductions)-Object.values(advanceRepayments).reduce((total,value)=>total+Number(value||0),0);
  const resetForm=()=>{setEditingId(null);setEmployeeId('');setPayDate(today());setBasicPay('');setFixedAllowance('0.00');setEarnings([]);setDeductions([]);setNotes('');setAdvanceRepayments({});setLinkedAdvanceIds([]);setDraftProfileLines([]);};
  const editDraft=row=>{
    setSelected(row);setEditingId(row.id);setEmployeeId(String(row.employee_id));setPayDate(row.pay_date);
    setBasicPay(String(row.basic_pay));setFixedAllowance(String(row.fixed_allowance));setEarnings(cleanLines(row.earnings||[]));const saved=(row.deductions||[]).filter(line=>!isAdvanceLine(line));setDraftProfileLines(cleanLines(saved.filter(isProfileDeduction)));setDeductions(cleanLines(saved.filter(line=>!isProfileDeduction(line))));setNotes(row.notes||'');
    const repayments=row.salary_advance_repayments?.length?row.salary_advance_repayments:(row.salary_advance_id&&Number(row.salary_advance_repayment)>0?[{advance_id:row.salary_advance_id,repayment:row.salary_advance_repayment}]:[]);
    setAdvanceRepayments(Object.fromEntries(repayments.map(item=>[String(item.advance_id),String(item.repayment)])));setLinkedAdvanceIds(repayments.map(item=>String(item.advance_id)));
    window.scrollTo({top:0,behavior:'smooth'});
  };
  const save=async event=>{
    event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
    try {
      const payload={request_id:crypto.randomUUID(),basic_pay:basicPay,fixed_allowance:fixedAllowance,advance_repayments:Object.entries(advanceRepayments).filter(([,value])=>Number(value)>0).map(([advance_id,repayment])=>({advance_id,repayment})),
        earnings:cleanLines(earnings),deductions:cleanLines([...profileDeductions,...deductions.filter(line=>!isAdvanceLine(line)&&!isProfileDeduction(line))]),notes};
      let result;
      if(editingId) result=await apiRef.current('update-payslip',{...payload,id:editingId},true);
      else {
        if(!employeeId)throw new Error('Select an employee.');
        if(!selectedEmployee?.salary_history_id)throw new Error('The employee needs a salary profile effective from the first day of this month.');
        result=await apiRef.current('create-payslip',{...payload,employee_id:employeeId,period_start:monthStart(period),period_end:monthEnd(period),pay_date:payDate},true);
      }
      setNotice(editingId?'Draft payslip updated.':'Payslip draft created. Review it, then issue it.');resetForm();setRefresh(value=>value+1);
      if(result?.id)setSelectedIdAfterRefresh(result.id);
    } catch(e){setError(e.message);} finally {setBusy(false);}
  };
  const [selectAfterRefresh,setSelectAfterRefresh]=useState(null);
  const setSelectedIdAfterRefresh=id=>setSelectAfterRefresh(id);
  useEffect(()=>{if(selectAfterRefresh){const row=rows.find(item=>Number(item.id)===Number(selectAfterRefresh));if(row){setSelected(row);setSelectAfterRefresh(null);}}},[rows,selectAfterRefresh]);
  const issue=row=>{setError('');setActionDialog({kind:'issue',row});};
  const deletePayslip=row=>{setError('');setActionDialog({kind:'delete',row});};
  const voidPayslip=row=>{setError('');setActionReason('');setActionDialog({kind:'void',row});};
  const confirmStatusChange=async()=>{
    if(!actionDialog||busy)return;
    const action=actionDialog,reason=actionReason.trim();
    if(action.kind==='void'&&!reason){setError('Please enter a reason before voiding this payslip.');return;}
    setBusy(true);setError('');
    try {
      if(action.kind==='delete'){
        await apiRef.current('delete-payslip',{id:action.row.id,request_id:crypto.randomUUID()},true);
        setNotice('Payslip '+action.row.payslip_no+' deleted.');setSelected(current=>current&&String(current.id)===String(action.row.id)?null:current);
        if(String(editingId||'')===String(action.row.id))resetForm();
      } else if(action.kind==='issue'){
        await apiRef.current('issue-payslip',{id:action.row.id,request_id:crypto.randomUUID()},true);
        setNotice('Payslip issued.');setSelected({...action.row,status:'ISSUED'});
      } else {
        await apiRef.current('void-payslip',{id:action.row.id,reason,request_id:crypto.randomUUID()},true);
        setNotice('Payslip voided. You can create a replacement for this month.');setSelected({...action.row,status:'VOID',void_reason:reason});
      }
      setActionDialog(null);setRefresh(value=>value+1);
    } catch(e){setError(e.message);} finally{setBusy(false);}
  };
  const openRow=async row=>{
    setBusy(true);setError('');
    try {const response=await apiRef.current('payslip',{id:row.id});setSelected(response.payslip);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const sharePayslip=async(channel,row=null)=>{
    if(busy)return;setError('');
    let slip=selected;
    setBusy(true);
    try {
      if(row&&String(row.id)!==String(selected?.id)){const response=await apiRef.current('payslip',{id:row.id});slip=response.payslip;setSelected(slip);}
    } catch(e){setError(e.message);setBusy(false);return;}
    if(!slip){setBusy(false);return;}
    setShareDialog({channel,loading:true,email:'',phone:''});
    try {
      const [contact,pdf]=await Promise.all([apiRef.current('payslip-contact',{id:slip.id}),channel==='whatsapp'?apiRef.current('payslip-pdf',{id:slip.id}):Promise.resolve(null)]);
      const file=pdf?new File([pdf.blob],pdf.filename,{type:'application/pdf'}):null;
      setShareDialog({channel,file,email:String(contact.contact?.email||''),phone:String(contact.contact?.phone||'')});
    } catch(e){setShareDialog(current=>current?{...current,loading:false,error:e.message}:null);}
    finally{setBusy(false);}
  };
  const downloadPayslip=async row=>{
    const slip=row||selected;if(!slip||busy)return;
    setBusy(true);setError('');
    try {
      const pdf=await apiRef.current('payslip-pdf',{id:slip.id});
      const url=URL.createObjectURL(pdf.blob);const link=document.createElement('a');link.href=url;link.download=(!pdf.filename||pdf.filename==='Payslip.pdf')?`Payslip-${String(slip.payslip_no||slip.id).replace(/[^A-Za-z0-9-]/g,'')}.pdf`:pdf.filename;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60000);
      setNotice(`Payslip ${slip.payslip_no} PDF downloaded (password protected).`);
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  };
  const confirmShare=async()=>{
    if(!shareDialog||!selected||busy)return;
    const channel=shareDialog.channel;
    setBusy(true);setError('');
    try {
      if(channel==='email'){
        const recipient=String(shareDialog.email||'').trim();
        await apiRef.current('email-payslip',{id:selected.id,email:recipient,request_id:crypto.randomUUID()},true);
        setNotice(`Payslip ${selected.payslip_no} was emailed to ${recipient}.`);
      } else {
        const file=shareDialog.file;
        if(!file)throw new Error('The payslip PDF is not ready. Close this window and try again.');
        const message=`Hi ${selected.full_name_snapshot},\n\nYour payslip ${selected.payslip_no} for ${showDate(selected.period_start)} – ${showDate(selected.period_end)} is attached as a PDF.\n\nThe PDF is password protected. Password: the last 3 letters of your name + the last 3 digits of your IC / passport number, in capital letters with no spaces or dashes (example: AHMAD + passport 123456 = MAD456).\n\n${outletName}`;
        let nativeFileShare=false;try{nativeFileShare=typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]});}catch{}
        if(nativeFileShare){
          await navigator.share({files:[file],title:`Payslip ${selected.payslip_no}`,text:message});
          setNotice('PDF shared. Choose WhatsApp and the employee in the device share window.');
        } else {
          const phone=whatsappPhone(shareDialog.phone);
          if(phone&&phone.length<8)throw new Error('Enter a valid WhatsApp number, or leave it empty to choose the contact in WhatsApp.');
          const whatsappWindow=window.open('about:blank','_blank');if(!whatsappWindow)throw new Error('Allow pop-ups to open WhatsApp.');
          const downloadUrl=URL.createObjectURL(file);const link=document.createElement('a');link.href=downloadUrl;link.download=file.name;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(downloadUrl),60000);
          whatsappWindow.location.href=`https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
          setNotice('The payslip PDF was downloaded. Attach it in WhatsApp, review the message, then press Send.');
        }
      }
      setShareDialog(null);
    } catch(e){if(e?.name==='AbortError'){setNotice('PDF sharing was cancelled.');setShareDialog(null);}else setShareDialog(current=>current?{...current,error:e.message}:null);}
    finally{setBusy(false);}
  };
  // Printed payslip (classic layout with the company logo used on invoices). The on-screen payslip above stays as it is.
  // Bank, EPF and SOCSO numbers come from the salary profile; the IC / passport only for HR IC / Passport Access.
  const printPayslip=async()=>{
    if(!selected)return;
    const slip=selected;
    const popup=window.open('','_blank','width=900,height=1000');
    if(!popup){setError('Allow pop-ups to print the payslip.');return;}
    popup.document.write('<p style="font:15px Arial,sans-serif;color:#475569;padding:24px">Preparing payslip…</p>');
    let extra={};
    try{extra=(await apiRef.current('payslip-print',{id:slip.id}))?.print||{};}catch(e){extra={};}
    if(popup.closed)return;
    const e=htmlEscape,co=company||{};
    const num=value=>Number(value||0).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
    const dmy=value=>{const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:String(value||'');};
    const month=(()=>{const m=String(slip.period_start||'').match(/^(\d{4})-(\d{2})/);return m?new Date(Date.UTC(+m[1],+m[2]-1,1)).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}):'';})();
    const clean=v=>String(v??'').trim();
    const address=clean(co.outletAddress)?clean(co.outletAddress).split(/\r?\n/).map(clean).filter(Boolean).join(', '):[clean(co.buildingNumber),clean(co.streetName),clean(co.additionalStreetName),clean(co.plotIdentification),[clean(co.postalCode),clean(co.city)].filter(Boolean).join(' '),clean(co.district),clean(co.state)].filter(Boolean).join(', ');
    const contact=[clean(co.phoneNumber)&&'Tel : '+clean(co.phoneNumber),clean(co.email)&&'Email : '+clean(co.email)].filter(Boolean).join(' / ');
    const logo=co.logo?`<img class="logo" src="${e(co.logo)}" alt="">`:'';
    const kv=(label,value,wide)=>`<div class="kv${wide?' kv-wide':''}"><span>${e(label)}</span><span>:</span><b>${e(value||'—')}</b></div>`;
    const identity=extra.identity_number||(extra.identity_hidden?'Restricted':'');
    const line=(label,earn,ded)=>`<tr><td>${e(String(label||'').toUpperCase())}</td><td class="e">${earn===''?'':e(num(earn))}</td><td class="d">${ded===''?'':e(num(ded))}</td></tr>`;
    const earningLines=[line('Basic salary',slip.basic_pay,''),...(Number(slip.fixed_allowance||0)>0?[line('Fixed allowance',slip.fixed_allowance,'')]:[]),...(slip.earnings||[]).map(item=>line(item.label,item.amount,''))].join('');
    const deductionLines=(slip.deductions||[]).map(item=>line(item.label,'',item.amount)).join('');
    const status=String(slip.status||'').toUpperCase();
    popup.document.open();
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payslip ${e(slip.payslip_no)}</title><style>
      @page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px "Times New Roman",Times,serif;color:#111;margin:0;background:#fff}
      .sheet{max-width:186mm;margin:0 auto;padding:4mm 0;position:relative}
      .head{display:flex;align-items:center;gap:16px;padding-bottom:10px;border-bottom:1px solid #d4d4d4}.logo{height:58px;max-width:120px;object-fit:contain;flex:0 0 auto}
      .co{flex:1;font-family:Arial,sans-serif;color:#222}.co .name{font-size:14px;font-weight:600;letter-spacing:.4px;margin-bottom:3px}.co .name small{font-weight:400;font-size:10.5px;margin-left:6px;color:#555;letter-spacing:0}.co div{font-size:10.5px;line-height:1.55;color:#444}
      .period{font-family:Arial,sans-serif;text-align:right;white-space:nowrap;align-self:center;color:#222}.period small{display:block;font-size:9.5px;letter-spacing:2px;color:#777;margin-bottom:2px}.period b{font-size:13px;font-weight:600}
      .box{border:1px solid #333;border-radius:10px;margin-top:12px;overflow:hidden}
      .info{display:grid;grid-template-columns:1.3fr 1.3fr 1.25fr;gap:4px 14px;padding:12px 16px}
      .kv{display:grid;grid-template-columns:84px 10px 1fr;font-size:12px;line-height:1.55}.kv b{font-weight:400;overflow-wrap:anywhere}.kv-wide{grid-template-columns:100px 10px 1fr}
      .tbl{width:100%;border-collapse:collapse}.tbl th{font-weight:400;text-align:left;padding:7px 14px;border-bottom:1px solid #333}
      .tbl th.e,.tbl th.d,.tbl td.e,.tbl td.d{text-align:right;font-variant-numeric:tabular-nums}.tbl td{padding:2px 14px;vertical-align:top}
      .tbl td.e{width:120px}.tbl td.d,.tbl th.d{border-left:1px solid #333;width:200px}.tbl tr.gap td{height:12px}.tbl tr.fill td{height:60px}
      .totals{display:grid;grid-template-columns:1fr 200px;border-top:1px solid #333}.totals>div{padding:10px 14px;display:flex;justify-content:space-between;gap:10px}.totals .right{border-left:1px solid #333}
      .net{display:flex;justify-content:flex-end;gap:28px;align-items:baseline;margin-top:14px;font-size:15px}.net b{font-size:16px}
      .notes{margin-top:12px;white-space:pre-wrap}
      .foot{margin-top:14px;font:10px Arial,sans-serif;color:#555;display:flex;justify-content:space-between}
      .stamp{position:absolute;top:70mm;left:50%;transform:translateX(-50%) rotate(-18deg);font:800 70px Arial,sans-serif;color:rgba(185,28,28,.12);letter-spacing:8px;pointer-events:none}
      @media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
    </style></head><body><main class="sheet">${status&&status!=='ISSUED'?`<div class="stamp">${e(status)}</div>`:''}
      <header class="head">${logo}<div class="co"><div class="name">${e(clean(co.name).toUpperCase()||outletName||'Company')}${(clean(co.registrationNo)||clean(co.taxNumber))?`<small>(${e(clean(co.registrationNo)||clean(co.taxNumber))})</small>`:''}</div>${address?`<div>${e(address.toUpperCase())}</div>`:''}${contact?`<div>${e(contact)}</div>`:''}</div><div class="period"><small>PAYSLIP FOR</small><b>${e(month)}</b></div></header>
      <section class="box info">
        <div>${kv('NAME',slip.full_name_snapshot)}${kv('IC / PASSPORT',identity)}${kv('POSITION',slip.position_snapshot)}${kv('PAY PERIOD',dmy(slip.period_start)+' – '+dmy(slip.period_end))}</div>
        <div>${kv('EMP ID',slip.staff_code_snapshot)}${kv('DEPT',slip.department_snapshot)}${kv('BANK',extra.bank_name)}${kv('BANK A/C NO.',extra.bank_account)}</div>
        <div>${kv('PAYMENT DATE',dmy(slip.pay_date),true)}${kv('REFERENCE',slip.payslip_no,true)}${extra.epf_number?kv('EPF NO.',extra.epf_number,true):''}${extra.socso_number?kv('SOCSO NO.',extra.socso_number,true):''}${status&&status!=='ISSUED'?kv('STATUS',status,true):''}</div>
      </section>
      <section class="box"><table class="tbl"><thead><tr><th>DESCRIPTION</th><th class="e">EARNINGS</th><th class="d">DEDUCTIONS</th></tr></thead><tbody>
        <tr class="gap"><td></td><td></td><td class="d"></td></tr>${earningLines}${deductionLines?`<tr class="gap"><td></td><td></td><td class="d"></td></tr>${deductionLines}`:''}<tr class="fill"><td></td><td></td><td class="d"></td></tr>
      </tbody></table><div class="totals"><div><span>TOTAL EARNINGS</span><span>${e(num(slip.gross_pay))}</span></div><div class="right"><span>TOTAL DEDUCTIONS</span><span>${e(num(slip.total_deductions))}</span></div></div></section>
      <div class="net"><span>NETT PAY</span><b>${e(amount(slip.net_pay,slip.currency_code))}</b></div>
      ${slip.notes?`<p class="notes"><b>Notes:</b> ${e(slip.notes)}</p>`:''}${slip.void_reason?`<p class="notes"><b>Void reason:</b> ${e(slip.void_reason)}</p>`:''}
      <div class="foot"><span>This payslip is computer generated. No signature is required.</span><span>Printed ${e(dmy(today()))}</span></div>
    </main></body></html>`);
    popup.document.close();popup.focus();
    const go=()=>popup.setTimeout(()=>popup.print(),250);
    const img=popup.document.querySelector('img.logo');if(img&&!img.complete){img.addEventListener('load',go,{once:true});img.addEventListener('error',go,{once:true});}else go();
  };
  if(!canView)return <div className="panel"><h3>Payslip</h3><p>You need HR Salary Access permission to view payslips.</p></div>;
  return <div className="hr-payslip-module">
    <div className="hr-toolbar"><PayslipField label="Pay month"><input type="month" value={period} onChange={event=>setPeriod(event.target.value)} required/></PayslipField></div>
    {error&&<div className="hr-error" role="alert">{error}</div>}<Toast message={notice} onClose={()=>setNotice('')}/>
    {canManage&&<form className="psx-form" onSubmit={save}>
      <div className="psx-title"><h3>{editingId?'Edit payslip':'Create payslip'}</h3><span className="psx-badge">DRAFT</span></div>
      <div className="psx-layout"><div className="psx-main">
        <section className="psx-card"><div className="psx-card-head"><span className="psx-step">1</span><h4>Employee &amp; pay</h4></div>
          <div className="psx-grid">
            <PayslipField label="Employee"><select value={employeeId} disabled={Boolean(editingId)||busy} onChange={event=>{const id=event.target.value;setEmployeeId(id);setAdvanceRepayments({});const item=employees.find(row=>String(row.id)===id);setBasicPay(item?.salary_type==='monthly'?String(item.basic_rate||''):'');setFixedAllowance(String(item?.fixed_allowance||'0.00'));setEarnings(lines=>[...allowanceLines(item),...lines.filter(line=>!ALLOWANCES.some(([,label])=>label===line.label))]);setDeductions(lines=>lines.filter(line=>!isProfileDeduction(line)&&!isAdvanceLine(line)));}} required><option value="">Select employee</option>{employees.map(item=><option key={item.id} value={item.id}>{item.staff_code} · {item.full_name}{!item.salary_history_id?' — no salary profile':''}</option>)}</select></PayslipField>
            <PayslipField label="Pay date"><DateInput value={payDate} disabled={Boolean(editingId)||busy} onChange={event=>setPayDate(event.target.value)} required/></PayslipField>
            <PayslipField label="Basic pay (RM)"><input className="psx-num" type="number" min="0" step="0.01" value={basicPay} onChange={event=>setBasicPay(event.target.value)} required/></PayslipField>
            <PayslipField label="Fixed allowance (RM)"><input className="psx-num" type="number" min="0" step="0.01" value={fixedAllowance} onChange={event=>setFixedAllowance(event.target.value)} required/></PayslipField>
          </div></section>
        <LinesEditor step="2" title="Earnings" addLabel="Add earning" emptyText="No additional earnings. Use “+ Add earning” for incentive, commission, overtime…" lines={earnings} onChange={setEarnings} items={EARNING_ITEMS} locked={lockedEarnings}/>
        <LinesEditor step="3" title="Deductions" addLabel="Add deduction" emptyText={lockedDeductions.length?'No extra deductions this month. Use “+ Add deduction” for EPF, SOCSO, unpaid leave, lateness…':'No deductions. Use “+ Add deduction” to add one.'} lines={deductions} onChange={setDeductions} items={deductionItems} locked={lockedDeductions}/>
        <section className="psx-card"><div className="psx-card-head"><span className="psx-step">4</span><h4>Salary advances</h4><span className="psx-hint">Tick to deduct this month</span></div>
          {!employeeId?<p className="psx-empty">Select an employee to view outstanding advances.</p>:!advances.length?<p className="psx-empty">No outstanding advances for this employee.</p>:advances.map(item=>{const key=String(item.id),value=advanceRepayments[key]||'';return <div className={value?'psx-advance on':'psx-advance'} key={key}>
            <label><input type="checkbox" checked={Boolean(value)} disabled={busy} onChange={event=>setAdvanceRepayments(current=>{const next={...current};if(event.target.checked){const limit=advanceLimit(item);if(limit>0)next[key]=String(limit);}else delete next[key];return next;})}/><span><b>Advance {showDate(item.advance_date)}</b>{item.reason?` · ${item.reason}`:''}<small>Outstanding {amount(item.balance)}</small></span></label>
            <input type="number" min="0.01" max={advanceLimit(item)} step="0.01" value={value} disabled={!value||busy} onChange={event=>setAdvanceRepayments(current=>({...current,[key]:event.target.value}))} placeholder="—" aria-label={`Repayment for advance ${showDate(item.advance_date)}`}/>
          </div>})}
        </section>
        <section className="psx-card"><div className="psx-card-head"><span className="psx-step">5</span><h4>Notes</h4></div>
          <textarea className="psx-notes" aria-label="Notes" maxLength="1000" rows="2" placeholder="Optional note shown on the payslip" value={notes} onChange={event=>setNotes(event.target.value)}/></section>
      </div>
      <aside className="psx-summary" aria-label="Payslip totals">
        <div className="psx-sum-head"><small>NET PAY</small><b>{amount(net())}</b></div>
        <div className="psx-sum-body">
          <div className="psx-sum-line"><span>Gross pay</span><b>{amount(gross())}</b></div>
          <div className="psx-sum-line neg"><span>Deductions</span><b>− {amount(sum(profileDeductions)+sum(deductions))}</b></div>
          <div className="psx-sum-line neg"><span>Advance repayment</span><b>− {amount(sum(advanceLines))}</b></div>
          <div className="psx-sum-line total"><span>Net pay</span><b>{amount(net())}</b></div>
          {net()<0?<div className="psx-sum-error" role="alert">Total deductions cannot exceed gross pay. Reduce one or more deduction amounts.</div>:<div className="psx-sum-ok">✓ This is the net pay that will be printed on the payslip.</div>}
          <button type="submit" className="psx-btn primary" disabled={busy||net()<0}>{busy?'Saving…':editingId?'Update draft':'Save draft'}</button>
          {editingId&&selected&&<button type="button" className="psx-btn" onClick={()=>document.querySelector('.hr-payslip-paper')?.scrollIntoView({behavior:'smooth',block:'start'})}>Preview payslip</button>}
          <button type="button" className="psx-btn link" disabled={busy} onClick={resetForm}>{editingId?'Cancel':'Clear'}</button>
        </div>
      </aside></div>
    </form>}
    <div className="panel hr-table-wrap"><h3>Payslips · {period}</h3>{loading?<p role="status">Loading payslips…</p>:<table className="hr-payslip-table"><thead><tr><th>Payslip</th><th>Employee</th><th>Pay date</th><th>Gross</th><th>Deductions</th><th>Net pay</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}><td>{row.payslip_no}</td><td>{row.staff_code_snapshot} · {row.full_name_snapshot}</td><td>{showDate(row.pay_date)}</td><td>{amount(row.gross_pay,row.currency_code)}</td><td>{amount(row.total_deductions,row.currency_code)}</td><td>{amount(row.net_pay,row.currency_code)}</td><td><span className={'hr-badge '+(row.status==='ISSUED'?'active':'')}>{row.status}</span></td><td><div className="hr-payslip-actions"><button type="button" disabled={busy} onClick={()=>openRow(row)}>View / Print</button>{row.status==='DRAFT'&&canManage&&<><button type="button" disabled={busy} onClick={()=>editDraft(row)}>Edit</button><button type="button" className="primary" disabled={busy} onClick={()=>issue(row)}>Issue</button></>}{row.status==='ISSUED'&&canManage&&<><button type="button" disabled={busy} onClick={()=>sharePayslip('email',row)}>Email</button><button type="button" disabled={busy} onClick={()=>sharePayslip('whatsapp',row)}>WhatsApp</button><button type="button" disabled={busy} onClick={()=>downloadPayslip(row)}>Download</button></>}{row.status!=='VOID'&&canManage&&<button type="button" disabled={busy} onClick={()=>voidPayslip(row)}>Void</button>}{isAdmin&&canManage&&row.status!=='ISSUED'&&<button type="button" className="danger" disabled={busy} onClick={()=>deletePayslip(row)}>Delete</button>}</div></td></tr>)}
      {!rows.length&&<tr><td colSpan="8">No payslips for this month yet.</td></tr>}</tbody></table>}</div>
    {selected&&<section className="panel hr-payslip-paper" aria-label="Payslip preview"><div className="hr-payslip-head"><div className="hr-payslip-title"><span>PAY STATEMENT</span><h2>PAYSLIP</h2><p>{outletName}</p><small>Reference: {selected.payslip_no}</small></div><div className="hr-payslip-actions-panel"><span className="hr-payslip-status">{selected.status}</span><div className="hr-payslip-tools"><button className="hr-no-print" type="button" disabled={busy||!canManage||selected.status!=='ISSUED'} title={selected.status!=='ISSUED'?'Issue this payslip before sharing it':'Email this payslip to the employee'} onClick={()=>sharePayslip('email')}>Email</button><button className="hr-no-print" type="button" disabled={busy||!canManage||selected.status!=='ISSUED'} title={selected.status!=='ISSUED'?'Issue this payslip before sharing it':'Open WhatsApp with a payslip notice'} onClick={()=>sharePayslip('whatsapp')}>WhatsApp</button><button className="hr-no-print" type="button" disabled={busy||!canManage||selected.status!=='ISSUED'} title={selected.status!=='ISSUED'?'Issue this payslip before downloading it':'Download the password-protected PDF'} onClick={()=>downloadPayslip()}>Download</button><button className="hr-no-print" type="button" onClick={printPayslip}>Print payslip</button></div></div></div>
      <div className="hr-payslip-facts"><div><b>Employee</b><span>{selected.full_name_snapshot}</span></div><div><b>Staff code</b><span>{selected.staff_code_snapshot}</span></div><div><b>Department</b><span>{selected.department_snapshot||'—'}</span></div><div><b>Position</b><span>{selected.position_snapshot||'—'}</span></div><div><b>Pay period</b><span>{selected.period_start} – {selected.period_end}</span></div><div><b>Pay date</b><span>{selected.pay_date}</span></div></div>
      <h3>Earnings</h3><table><tbody><tr><td>BASIC SALARY</td><td>{amount(selected.basic_pay,selected.currency_code)}</td></tr>{Number(selected.fixed_allowance||0)>0&&<tr><td>FIXED ALLOWANCE</td><td>{amount(selected.fixed_allowance,selected.currency_code)}</td></tr>}{(selected.earnings||[]).map((line,index)=><tr key={index}><td>{String(line.label||'').toUpperCase()}</td><td>{amount(line.amount,selected.currency_code)}</td></tr>)}<tr className="hr-payslip-total"><th>Gross pay</th><th>{amount(selected.gross_pay,selected.currency_code)}</th></tr></tbody></table>
      <h3>Deductions</h3><table><tbody>{(selected.deductions||[]).map((line,index)=><tr key={index}><td>{String(line.label||'').toUpperCase()}</td><td>{amount(line.amount,selected.currency_code)}</td></tr>)}<tr className="hr-payslip-total"><th>Total deductions</th><th>{amount(selected.total_deductions,selected.currency_code)}</th></tr></tbody></table>
      <div className="hr-payslip-net"><span>Net pay</span><strong>{amount(selected.net_pay,selected.currency_code)}</strong></div>{selected.notes&&<p><b>Notes:</b> {selected.notes}</p>}{selected.void_reason&&<p><b>Void reason:</b> {selected.void_reason}</p>}
    </section>}
    {actionDialog&&<PayslipActionDialog action={actionDialog} reason={actionReason} onReasonChange={setActionReason} onCancel={()=>{if(!busy){setActionDialog(null);setError('');}}} onConfirm={confirmStatusChange} busy={busy} error={error}/>}
    {shareDialog&&<PayslipShareDialog channel={shareDialog.channel} employee={selected?.full_name_snapshot} payslipNo={selected?.payslip_no} loading={Boolean(shareDialog.loading)} email={shareDialog.email} phone={shareDialog.phone} onChange={patch=>setShareDialog(current=>current?{...current,...patch,error:''}:current)} onCancel={()=>{if(!busy){setShareDialog(null);setError('');}}} onConfirm={confirmShare} busy={busy} error={shareDialog.error||''} pdfReady={Boolean(shareDialog.file)}/>}
  </div>;
}
