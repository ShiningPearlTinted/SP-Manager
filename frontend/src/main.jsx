import qrcode from "qrcode-generator";
import ReportingPage from "./reporting/reporting-page.jsx";
import * as offlineStore from "./offline-store.js";
import DatabaseReset from "./database-reset.jsx";
import {createDisplayAutoOpen} from "./customer-display-auto.js";
import React,{useCallback,useEffect,useMemo,useRef,useState}from"react";
import{createRoot}from"react-dom/client";
import{createPortal}from"react-dom";
import"./styles.css";
import {ListSearch,PagedRows,DrTool,RowAction,DateInput,showDate,Toast} from "./dr-tool.jsx";
import OutletSwitch from "./outlet-switch.jsx";
import InstallAppButton from "./pwa-install.jsx";
import {saveExcelTable} from "./excel-file.js";
import {localDate} from "./booking/booking-utils.js";

import PriceCheck from "./price-check.jsx";
import HrModule from "./hr/hr-module.jsx";
import {createHrRequest,bookingEmailTarget,createBookingRequest,createRemindersRequest,reminderTarget} from "./module-api.js";
import Reminders from "./reminders/reminders.jsx";
import BookingModule from "./booking/booking-module.jsx";
import NotificationCenter from "./notifications/notification-center.jsx";
import LabelPrinting from "./label-printing/label-printing.jsx";
import WarrantyCheck from "./warranty.jsx";
import FinancePage from "./finance/finance-page.jsx";

const AUTH_VERSION="1.0.45";
const stateRevisions=new Map();
const saleBaselines=new Map();
const revisionKey=k=>`${activeOutletId()}|${k}`;
const agentHeaders=()=>({"Content-Type":"application/json","Authorization":"Bearer "+(localStorage.getItem("sp_agent_pairing_token")||"")});const normalizePrinterList=payload=>{const raw=Array.isArray(payload)?payload:(payload?.printers??payload?.Printers??[]),rows=Array.isArray(raw)?raw:(raw?[raw]:[]);return Array.from(new Set(rows.map(item=>typeof item==="string"?item:(item?.name??item?.Name??item?.printerName??item?.PrinterName??"")).map(name=>String(name||"").trim()).filter(Boolean))).map(name=>({name}))};
let localPaymentImageRequest=0;
let activeOfflineGrant=sessionStorage.getItem("sp_offline_grant")||"";
let activeOfflineExpiry=(()=>{try{const p=activeOfflineGrant.split(".")[0].replace(/-/g,"+").replace(/_/g,"/");return Number(JSON.parse(atob(p)).exp||0)*1000}catch{return 0}})();

// Product image fallback: transparent SVG so POS products never show a boxed placeholder.
const DEFAULT_PRODUCT_IMAGE="data:image/svg+xml;charset=UTF-8,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><g fill="none" stroke="#aeb7bd" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><path d="M54 128h212c10 0 18-8 18-18v-12c0-9-6-17-15-19l-34-8-18-34c-4-8-12-13-21-13h-70c-9 0-17 5-21 13L87 71l-34 8c-9 2-15 10-15 19v12c0 10 8 18 18 18Z"/><path d="M95 71h130"/><circle cx="88" cy="128" r="17"/><circle cx="232" cy="128" r="17"/></g></svg>`);
const productImageSrc=p=>p?.image||DEFAULT_PRODUCT_IMAGE;



const priceChangeAllowedFor=p=>{const v=p?.priceChangeAllowed??p?.allowPriceChangeAtPOS??p?.allowPriceChange??p?.priceChangeAtPOS;return v===true||v===1||String(v??"").trim().toLowerCase()==="true"||String(v??"").trim()==="1"};

const normalizeProductStockControl=p=>{
 const reorder=Math.max(0,Number(p?.reorder??0)||0);
 const warningQty=Number.isFinite(Number(p?.lowStockWarningQuantity))?Math.max(0,Number(p.lowStockWarningQuantity)):reorder;
 const rawPriceChange=p?.priceChangeAllowed??p?.allowPriceChangeAtPOS??p?.allowPriceChange??p?.priceChangeAtPOS;
 const priceChangeAllowed=rawPriceChange===true||rawPriceChange===1||String(rawPriceChange??"").trim().toLowerCase()==="true"||String(rawPriceChange??"").trim()==="1";
 return {...p,reorder,preferredQuantity:Number.isFinite(Number(p?.preferredQuantity))?Math.max(0,Number(p.preferredQuantity)):reorder,lowStockWarning:p?.lowStockWarning!==undefined?Boolean(p.lowStockWarning):reorder>0,lowStockWarningQuantity:warningQty,supplierId:p?.supplierId||"",priceChangeAllowed};
};




const seedPaymentTypes=[
{id:1,name:"Cash",code:"",position:1,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:true,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:true},
{id:2,name:"Card",code:"",position:2,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:false,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false},
{id:3,name:"QR",code:"",position:3,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:false,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false},
{id:4,name:"Bank Transfers",code:"",position:4,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:false,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false},
{id:5,name:"Check",code:"",position:5,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:false,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false},
{id:6,name:"Deposit",code:"",position:6,enabled:true,quickPayment:false,customerRequired:true,changeAllowed:false,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false},
{id:7,name:"Unpaid",code:"",position:7,enabled:true,quickPayment:true,customerRequired:true,changeAllowed:false,markPaid:false,printReceipt:true,shortcutKey:"",openCashDrawer:false}
];
const PERMISSION_KEYS=["accessPosSales","viewBookings","accessPriceCheck","viewDashboard","viewHrEmployees","manageProducts","manageInventory","manageCustomers","manageDocuments","manageQuotation","manageInvoice","managePayments","accessPaymentTypes","accessRefundVoid","manageDiscount","manageTax","manageLoyalty","manageUsers","manageManagement","accessOutletManagement","manageReports","accessXzReport","accessNamedOrder","accessCompanySettings","manageSettings","viewSalesHistory","viewOpenSales","cashInOut","creditPayments","endOfDay","userInfo","managePurchases"];
const PERMISSION_LABELS={accessPosSales:"POS / Sales",accessPriceCheck:"Price Check",viewDashboard:"Dashboard",accessPaymentTypes:"Payment Types",accessRefundVoid:"Refund / Void",accessOutletManagement:"Outlet Management",accessXzReport:"X / Z Report",accessNamedOrder:"Named Order / Takeaway",accessCompanySettings:"My company",viewSalesHistory:"View sales history",viewOpenSales:"View open sales",cashInOut:"Cash In / Out",creditPayments:"Credit payments",endOfDay:"End of day",userInfo:"User info",manageUsers:"Users & Permissions",manageProducts:"Products",manageInventory:"Inventory",manageCustomers:"Customers",managePurchases:"Purchase documents",manageQuotation:"Quotation",manageInvoice:"Invoice",manageDocuments:"Documents",managePayments:"Payments",manageSettings:"Settings",manageReports:"Reports",manageTax:"Tax",manageDiscount:"Discount / Promotion",manageLoyalty:"Loyalty",manageManagement:"Management"};
PERMISSION_KEYS.push("manageHrEmployees","transferHrEmployees","viewHrSalary","manageHrSalary","manageHrSettings","viewHrSensitive");
Object.assign(PERMISSION_LABELS,{"viewHrEmployees":"HR Management","manageHrEmployees":"HR Employee Management","transferHrEmployees":"HR Outlet Transfers","viewHrSalary":"HR Salary Access","manageHrSalary":"HR Salary Revisions","manageHrSettings":"HR Settings","viewHrSensitive":"HR IC / Passport Access"});
PERMISSION_KEYS.push("manageBookings","manageBookingSettings");
PERMISSION_KEYS.push("viewHardwareDevices","manageRemotePrint","accessRemotePc");
Object.assign(PERMISSION_LABELS,{viewHardwareDevices:"Hardware: Device Status & History",manageRemotePrint:"Remote Print: Retry & Reprint",accessRemotePc:"Remote PC (Chrome Remote Desktop)"});
Object.assign(PERMISSION_LABELS,{viewBookings:"Booking",manageBookings:"Manage Booking",manageBookingSettings:"Booking Services & Schedule"});
PERMISSION_KEYS.push("viewReminders","manageReminders");
Object.assign(PERMISSION_LABELS,{viewReminders:"Reminders",manageReminders:"Manage Reminders"});
const ALL_PERMISSIONS=Object.fromEntries(PERMISSION_KEYS.map(k=>[k,true]));
const CASHIER_PERMISSIONS={accessPosSales:true,accessPriceCheck:true,viewDashboard:true,accessPaymentTypes:true,accessRefundVoid:true,accessOutletManagement:false,accessXzReport:true,accessNamedOrder:false,accessCompanySettings:false,viewSalesHistory:false,viewOpenSales:false,cashInOut:true,creditPayments:false,endOfDay:true,userInfo:false,manageUsers:false,manageProducts:false,manageInventory:false,manageCustomers:true,managePurchases:false,manageQuotation:false,manageInvoice:false,manageDocuments:false,managePayments:true,manageSettings:false,manageReports:false,manageTax:false,manageDiscount:true,manageLoyalty:false,manageManagement:false};

const defaultSettings={
 general:{language:"English",direction:"ltr",colorScheme:"Light",layout:"Visual",rows:5,columns:5,virtualKeyboard:false,zoom:100,showClose:true,clickToClose:false,slideIn:true,messageDuration:5,messagePosition:"Top",showCashIn:false,selectBusinessDay:false,buttonBar:{search:true,transfer:true,customer:true,discount:true,comment:false,newSale:true,refund:true,cashDrawer:true,serviceType:true,orderName:true},
    notificationPosition:"Top"},
 order:{floorPlans:false,sounds:false,soundNavigation:false,soundItemAdded:true,soundItemNotFound:true,defaultSearch:"Name",showSearchOptions:true,defaultQuantity:1,defaultDiscountType:"Percentage",separateRow:false,preventSaleBelowCost:false,preventNegativeInventory:false,singleUser:true,showReceiptDialog:true,defaultDueDate:0,mergeItemsOnReceipt:true,singleItemDiscount:true,shortcutPaymentConfirmation:true,requireVoidReason:false,trackUnconfirmedVoids:false,customOrderName:true,orderNameRequired:false,requestOrderName:false,resetOrderNumberOnClose:false,showItemsOnPayment:true,paymentRows:0,showAllOccupiedTables:false},
 products:{taxInclusive:false,discountRule:"After tax",sorting:"Name",allowNegativePrice:false,costMarkup:false,autoUpdateCost:false,updateSalePriceMarkup:false,movingAverage:false},
 documents:{numberFormat:"%YEAR%-%TYPE%-%COUNTER%",overrides:{}},
 weighing:{enabled:false,prefix:"20",productCodeLength:5,decimalPlaces:3,trimZeros:false,usePriceBarcode:false},
 customerDisplay:{enabled:false,secondaryMonitor:false,autoOpenOnLogin:false,comPort:"",baudRate:9600,dataBits:8,stopBits:1,characters:20,topLine:"WELCOME!",bottomLine:""},
 email:{host:"",port:465,ssl:true,displayName:"",emailAddress:"",username:"",password:"",subject:"",message:"",bcc:""},
 print:{printReceipt:true,printCreditPayments:false,printLockedSale:false,printKitchenTicket:false,printServiceMessages:false,printer:"",printerType:"Windows printer",paperSize:"80 mm",copies:1,charactersPerLine:42,rightToLeft:false,header:"",footer:"",feedLines:3,cutPaper:true,printBitmap:true,richFormatting:true,printBarcode:true,printLogoFullWidth:false,alignment:"Left",codePage:"437",characterSet:"None",marginTop:0,marginRight:0,marginBottom:0,marginLeft:0,fontFamily:"Arial",fontSize:100,useSystemCurrencyFormat:true,printTaxTotals:true,printTaxName:false,printItemsCount:false,printTotalQuantity:false,shortReceiptNumber:false,printOrderNumber:true,printOutstandingBalance:false,decimalPlaces:2,receiptCounter:0,addressFormat:"%STREET_NAME% %BUILDING_NUMBER%\\n%POSTAL_CODE% %CITY%",customerName:true,customerCode:false,customerTaxNumber:false,customerAddress:false,customerPhone:false,customerEmail:false,customerLabelAddress:true,customerLabelTaxNumber:true,customerLabelCode:true,customerLabelPhone:true,customerLabelEmail:true,invoiceTitle:"",printA5:false,paperSizes:{A4:true,A5:true},taxColumn:true,discountColumn:true,paymentTypes:true,outstandingBalance:true,footerInvoiceOnly:false,printerReceipt:"",printerCreditPayments:"",printerLockedSale:"",printerKitchenTicket:"",printerServiceMessages:"",localize:{companyTaxNumber:"Tax No.",receiptNumber:"Receipt No.",refundNumber:"Refund No.",orderNumber:"Order No.",user:"User",itemsCount:"Items count",discount:"Cart discount",subtotal:"Subtotal",taxRate:"Tax",total:"TOTAL",paidAmount:"Paid amount",amountDue:"Amount due",change:"Change",totalSavings:"You saved",outstandingBalance:"Outstanding balance",customer:"Customer",address:"Address",taxNumber:"Tax No.",code:"Code",phone:"Phone",email:"Email"}},
 about:{version:"1.0.70"},
 database:{autoBackup:false,backupOnStart:false,backupOnClose:false,backupEveryHours:24,deleteOldBackups:false,deleteAfterDays:30,lastBackup:""},
 hardware:{agentEnabled:false,agentUrl:"http://127.0.0.1:18765",printer:"",labelPrinter:"",printerType:"Windows",cashDrawerEnabled:false,cashDrawerPrinter:"",cashDrawerPulse:[27,112,0,25,250],customerDisplayEnabled:false,customerDisplayMode:"COM",customerDisplayPort:"",customerDisplayBaud:9600,customerDisplayChars:20,customerDisplayTop:"WELCOME!",customerDisplayBottom:""}
};
const deepMerge=(base,override)=>{if(!override||typeof override!=="object")return base;const out={...base};Object.keys(override).forEach(k=>{if(override[k]&&typeof override[k]==="object"&&!Array.isArray(override[k]))out[k]=deepMerge(base[k]||{},override[k]);else out[k]=override[k]});return out};

// "Management" (the shortcut card page) is opened from the POS ☰ menu; Cash In / Out and Credit payments have their own entries here.
const nav=["POS / Sales","Booking","Price Check","Warranty","Reminders","Dashboard","HR Management","Products","Inventory","Customers","Documents","Quotation","Invoice","Payments","Payment Types","Refund / Void","Cash In / Out","Credit payments","Discount / Promotion","Tax","Loyalty","Users & Permissions","Outlet Management","Reports","Finance","X / Z Report","Named Order / Takeaway","Label Printing","My company","Settings"];
const money=n=>"RM "+Number(n||0).toFixed(2);

// Prints a popup window from the app. Print popups contain no inline scripts, so the app's
// Content-Security-Policy can forbid inline JavaScript.
// The 3 x 3 POS layout update was withdrawn: settings it changed (3 x 3 with its marker) go back to 5 x 5.
// A layout chosen in Settings (no marker) is left as it is.
const upgradePosLayout=s=>{const g=s?.general||{};if(g.posLayoutPreset!=="3x3-v1")return{settings:s,changed:false};const {posLayoutPreset,...rest}=g;const ours=Number(g.rows)===3&&Number(g.columns)===3;return{settings:{...s,general:{...rest,...(ours?{rows:5,columns:5}:{})}},changed:true}};
const spAutoPrint=(w,delay=180)=>{if(!w)return;const run=()=>setTimeout(()=>{try{w.focus();w.print()}catch{}},delay);try{if(w.document.readyState==="complete")run();else w.addEventListener("load",run,{once:true})}catch{run()}};
const escapeHtml=value=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const openPrintDocument=(title,html)=>{
 try{
  const w=window.open("","_blank","width=900,height=760");
  if(!w){window.alert("Please allow pop-ups for SP-Manager printing.");return false}
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
   @page{margin:12mm}body{font-family:Arial,Segoe UI,sans-serif;color:#102a43;background:#fff;margin:0;padding:18px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:18px 0 8px}.meta{color:#718397;font-size:12px;margin-bottom:16px}.head{border-bottom:2px solid #123b59;padding-bottom:10px;margin-bottom:14px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#f2f6f9;color:#526b80;text-align:left;padding:8px;border-bottom:1px solid #d8e3ec}td{padding:8px;border-bottom:1px solid #e8eef3}td.num{text-align:right}.total{margin-top:16px;margin-left:auto;width:280px}.total div{display:flex;justify-content:space-between;padding:5px 0}.grand{font-size:16px;font-weight:700;border-top:2px solid #123b59;margin-top:5px;padding-top:8px}.footer{margin-top:22px;color:#718397;font-size:11px}@media print{body{padding:0}}
  </style></head><body>${html}</body></html>`);
  w.document.close();spAutoPrint(w,180);return true;
 }catch(e){window.alert("Unable to open print preview: "+e.message);return false}
};
// Printed lists (Products, Stock, Customers, Payment types). Layout follows the standard POS list templates:
// upper-case title, company name and address, numbered rows, totals row, date and page number.
// columns: [{label, align:"right"?}], rows: arrays of cell values, totals: array aligned to columns (optional).
const printListReport=({title,columns,rows,totals=null,landscape=false})=>{
 const company=load("company",{})||{};
 const address=(()=>{try{return invoiceAddressLines(company).join(", ")}catch{return ""}})();
 const head=["#",...columns.map(c=>c.label)];
 const align=c=>c?.align==="right"?" class=\"num\"":"";
 const body=rows.map((r,i)=>`<tr><td class="no">${i+1}</td>${r.map((v,j)=>`<td${align(columns[j])}>${escapeHtml(v??"")}</td>`).join("")}</tr>`).join("");
 // Totals appear once, after the last row (a <tfoot> would repeat on every printed page).
 const foot=totals?`<tr class="rp-total"><td></td>${totals.map((v,j)=>`<td${align(columns[j])}>${v===null||v===undefined?"":`<b>${escapeHtml(v)}</b>`}</td>`).join("")}</tr>`:"";
 const now=new Date();
 const css=`@page{size:A4 ${landscape?"landscape":"portrait"};margin:12mm 10mm 14mm}@page{@bottom-right{content:"Page " counter(page) " / " counter(pages);font:8pt Arial,sans-serif;color:#555}@bottom-left{content:"${escapeHtml(now.toLocaleString("en-GB"))}";font:8pt Arial,sans-serif;color:#555}}
  *{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:9pt;color:#111;background:#fff}
  .rp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:3mm;border-bottom:1.2pt solid #111;margin-bottom:4mm}
  .rp-head h1{margin:0;font-size:18pt;font-weight:700;letter-spacing:.4px}
  .rp-company{text-align:right;font-size:8.5pt;line-height:1.5}.rp-company b{font-weight:700}
  .rp-meta{margin:0 0 3mm;font-size:8pt;color:#444}
  table{width:100%;border-collapse:collapse}
  thead th{padding:5px 6px;border-bottom:1pt solid #111;font-size:8pt;font-weight:700;text-align:left;white-space:nowrap}
  tbody td{padding:4px 6px;border-bottom:.5pt solid #d4d4d4;vertical-align:top}
  tbody tr:nth-child(even) td{background:#f7f7f7}
  tr.rp-total td{padding:6px;border-top:1pt solid #111;border-bottom:0;background:#fff!important;font-size:9pt}
  td.no{color:#555;width:26px}.num,th.num{text-align:right;white-space:nowrap}
  thead{display:table-header-group}tr{page-break-inside:avoid}
  @media screen{body{padding:14mm;max-width:${landscape?"297mm":"210mm"};margin:0 auto}}`;
 const headCells=head.map((h,i)=>`<th${i>0&&columns[i-1]?.align==="right"?" class=\"num\"":""}>${escapeHtml(h)}</th>`).join("");
 const html=`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>
  <header class="rp-head"><h1>${escapeHtml(String(title).toUpperCase())}</h1><div class="rp-company"><div><b>Company:</b> ${escapeHtml(company?.name||"")}</div>${address?`<div><b>Address:</b> ${escapeHtml(address)}</div>`:""}</div></header>
  <p class="rp-meta">${rows.length} ${rows.length===1?"record":"records"} · Printed ${escapeHtml(now.toLocaleString("en-GB"))}</p>
  <table><thead><tr>${headCells}</tr></thead><tbody>${body||`<tr><td colspan="${head.length}">No records.</td></tr>`}${foot}</tbody></table>
  </body></html>`;
 try{const w=window.open("","_blank","width=1000,height=760");if(!w){window.alert("Please allow pop-ups for SP-Manager printing.");return false}w.document.open();w.document.write(html);w.document.close();spAutoPrint(w,200);return true}catch(e){window.alert("Unable to open print preview: "+e.message);return false}
};
const downloadReportPDF=(title,columns,rows)=>{
 const safeRows=(rows||[]).map(row=>`<tr>${(row||[]).map((cell,i)=>`<td class="${i===((row||[]).length-1)?"num":""}">${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
 const html=`<div class="head"><h1>${escapeHtml(title)}</h1><div class="meta">SP-Manager · ${escapeHtml(new Date().toLocaleString("en-GB"))}</div></div><table><thead><tr>${(columns||[]).map(c=>`<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${safeRows||`<tr><td colspan="${Math.max(1,(columns||[]).length)}">No records</td></tr>`}</tbody></table><div class="footer">Generated by SP-Manager</div>`;
 openPrintDocument(title,html);
};
const formatInvoiceDate=value=>{const d=new Date(value||Date.now());return Number.isNaN(d.getTime())?"":d.toLocaleDateString("en-GB")};
const formatDisplayDateTime=value=>{const d=new Date(value||Date.now());if(Number.isNaN(d.getTime()))return "";const date=d.toLocaleDateString("en-GB",{day:"2-digit",month:"2-digit",year:"numeric"});const time=d.toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:true});return `${date}, ${time}`};
const customerAddressText=customer=>{
 const clean=v=>String(v??"").trim();
 const parts=[
  [clean(customer?.buildingNumber),clean(customer?.streetName)].filter(Boolean).join(", "),
  [clean(customer?.additionalStreetName),clean(customer?.plotIdentification)].filter(Boolean).join(", "),
  [clean(customer?.district),clean(customer?.postalCode),clean(customer?.city)].filter(Boolean).join(", "),
  [clean(customer?.state)].filter(Boolean).join(", ")
 ].map(v=>String(v||"").trim()).filter(Boolean);
 const country=clean(customer?.country);
 if(country && parts.length && !/^Malaysia$/i.test(country)) parts.push(country);
 return parts.join(", ");
};

// A single long address line is shown as two lines, split at the comma nearest the middle.
const splitAddressLine=line=>{const t=String(line||"").trim();if(t.length<=40)return [t];const commas=[...t.matchAll(/,/g)].map(x=>x.index);if(!commas.length)return [t];const mid=t.length/2;const at=commas.reduce((a,b)=>Math.abs(b-mid)<Math.abs(a-mid)?b:a);return [t.slice(0,at+1).trim(),t.slice(at+1).trim()].filter(Boolean)};
const invoiceAddressLines=company=>{
 const outletAddress=String(company?.outletAddress||"").trim();
 if(outletAddress){const lines=outletAddress.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);return lines.length===1?splitAddressLine(lines[0]):lines}
 const clean=v=>String(v??"").trim();
 const street=[clean(company?.buildingNumber),clean(company?.streetName)].filter(Boolean).join(", ");
 const area=[clean(company?.additionalStreetName),clean(company?.plotIdentification)].filter(Boolean).join(", ");
 const city=[clean(company?.postalCode),clean(company?.city)].filter(Boolean).join(", ");
 const region=[clean(company?.district),clean(company?.state)].filter(Boolean).join(", ");
 const country=clean(company?.country);
 return [street,area,city,region,country].filter(Boolean).filter((v,i,a)=>!(i===a.length-1 && /^Malaysia$/i.test(v)));
};
// paper: "A4"/"A5" chosen at print time; without it the default size from settings is used.
const buildInvoiceHtml=(sale,company={},customers=[],settings={},paper="")=>{
 const p=settings?.print||{};
 const customer=sale?.customer||((customers||[]).find(x=>String(x.id)===String(sale?.customerId))||null);
 const items=sale?.items||[];
 const isA5=paper?paper==="A5":!!p.printA5;
 const fontScale=Math.min(2,Math.max(.5,Number(p.fontSize??100)/100));
 const logo=company?.logo?`<img class="company-logo" src="${String(company.logo).replace(/"/g,"&quot;")}" alt="Company logo">`:``;
 const addrLines=invoiceAddressLines(company);
 const companyName=String(company?.name||"").trim().toUpperCase();
 const companyPhone=String(company?.phoneNumber||"").trim();
 const companyEmail=String(company?.email||"").trim();
 const dueDate=sale?.dueDate||sale?.date;
 const isQuotation=String(sale?.documentType||"").toLowerCase()==="quotation";
 const documentTitle=isQuotation?"QUOTATION":(p.invoiceTitle||"INVOICE");
 const documentNoLabel=isQuotation?"Quotation No.":"Invoice No.";
 const documentDueLabel=isQuotation?"Valid until:":"Due date:";
 const paid=Number(sale?.paymentAmount||0);
 const total=Number(sale?.total||0);
 const due=Math.max(0,total-paid);
 const showTax=p.taxColumn!==false;
 const showDiscount=p.discountColumn!==false;
 const hasPayments=Array.isArray(sale?.payments)&&sale.payments.length>0;
 const showPaymentTypes=(isQuotation?hasPayments:p.paymentTypes!==false);
 const showOutstanding=(isQuotation?hasPayments:p.outstandingBalance!==false);
 const rawPayments=hasPayments?sale.payments:(!isQuotation&&paid>0?[{payment:sale?.payment||"Cash",amount:paid,source:"payment"}]:[]);
 const paymentLines=rawPayments.map(x=>{const method=String(x.payment||"Payment");const source=String(x.source||"").toLowerCase();const label=isQuotation?method:(source==="deposit"?`Deposit (${method})`:`Payment (${method})`);return `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(money(x.amount))}</b></div>`}).join("");
 const paymentHeading=isQuotation?"Deposit received:":"Payment breakdown:";
 const paidLabel=isQuotation?"Deposit received:":"Paid amount:";
 const dueLabel=isQuotation?"Balance due:":"Amount due:";
 // POS item discounts are informational (lineDiscount, already inside sale.discount); document item discounts are real line deductions (discount).
 const itemGross=i=>Number(i.price||0)*Number(i.qty||0);
 const itemInfoDiscount=i=>Math.max(0,Number(i.lineDiscount||0)||lineDiscountAmount(i));
 const itemShownDiscount=i=>Number(i.discount||0)>0?Number(i.discount):itemInfoDiscount(i);
 const itemShownTotal=i=>Number(i.discount||0)>0||!itemInfoDiscount(i)?Number(i.lineTotal??i.total??(itemGross(i)-Number(i.discount||0)+Number(i.tax||0))):itemGross(i)-itemInfoDiscount(i)+Number(i.tax||0);
 const subtotalGross=items.reduce((a,i)=>a+itemGross(i),0);
 const totalDiscount=items.reduce((a,i)=>a+Number(i.discount||0),0)+Number(sale?.discount||0);
 const totalTax=Number(sale?.tax||0)||items.reduce((a,i)=>a+Number(i.tax||0),0);
 const itemRows=items.map((i,n)=>{const warranty=Boolean(i.warrantyText)||(Boolean(i.warrantyEnabled)&&Number(i.warrantyYears||0)>0);const maintenance=Boolean(i.maintenanceText)||(Boolean(i.maintenanceEnabled)&&Number(i.maintenanceCount||0)>0);const description=String(i.description||"").trim();const descriptionHtml=description?`<div class="invoice-item-service invoice-item-description">${escapeHtml(description).replace(/\n/g,"<br>")}</div>`:"";const serviceLines=`${descriptionHtml}${warranty?`<div class="invoice-item-service">${escapeHtml(i.warrantyText||warrantyLabel(i.warrantyYears,i.warrantyUnit))}</div>`:""}${maintenance?`<div class="invoice-item-service">${escapeHtml(i.maintenanceText||`Free Maintenance ${Math.max(1,Number(i.maintenanceCount)||1)} x`)}</div>`:""}`;return `<tr><td class="col-no">${n+1}</td><td class="col-item"><div>${escapeHtml(i.name||"")}</div>${serviceLines}</td><td class="col-qty num">${escapeHtml(i.qty||0)}</td><td class="col-unit num">${escapeHtml(Number(i.price||0).toFixed(2))}</td>${showTax?`<td class="col-tax num">${escapeHtml(money(i.tax||0))}</td>`:""}${showDiscount?`<td class="col-discount num">${itemShownDiscount(i)>0?"-"+escapeHtml(money(itemShownDiscount(i))):escapeHtml(money(0))}</td>`:""}<td class="col-total num">${escapeHtml(money(itemShownTotal(i)))}</td></tr>`}).join("");
 const columns=5+(showTax?1:0)+(showDiscount?1:0);
 const publicNote=String(sale?.note||"").trim();
 const customerAddress=customerAddressText(customer);
 const customerLines=[
   customerAddress?`<div class="billto-detail"><b>Address:</b> ${escapeHtml(customerAddress)}</div>`:"",
   customer?.phone&&customer.phone!=="-"?`<div class="billto-detail"><b>Phone:</b> ${escapeHtml(customer.phone)}</div>`:"",
   customer?.email&&customer.email!=="-"?`<div class="billto-detail"><b>Email:</b> ${escapeHtml(customer.email)}</div>`:"",
   customer?.vehicleNumber&&customer.vehicleNumber!=="-"?`<div class="billto-detail"><b>Vehicle No.:</b> ${escapeHtml(customer.vehicleNumber)}</div>`:"",
   p.customerTaxNumber&&customer?.taxNumber?`<div class="billto-detail"><b>Tax No.:</b> ${escapeHtml(customer.taxNumber)}</div>`:"",
   p.customerCode&&customer?.code?`<div class="billto-detail"><b>Code:</b> ${escapeHtml(customer.code)}</div>`:""
 ].filter(Boolean).join("");
 const footerText=String(p.footer||"").trim();
 return `<div class="invoice-page ${isA5?"invoice-a5":"invoice-a4"}" style="--invoice-font-scale:${fontScale}">
  <div class="invoice-head"><div class="invoice-company-info"><div class="invoice-title">${escapeHtml(documentTitle)}</div>${companyName?`<div class="company-name">${escapeHtml(companyName)}</div>`:""}${addrLines.length?`<div class="company-address">${addrLines.map(line=>`<div>${escapeHtml(line)}</div>`).join("")}</div>`:""}${companyPhone?`<div class="company-contact">Phone: <span>${escapeHtml(companyPhone)}</span></div>`:""}${companyEmail?`<div class="company-contact">Email: <span>${escapeHtml(companyEmail)}</span></div>`:""}</div><div class="invoice-company"><div class="invoice-company-top">${logo}</div></div></div>
  <div class="invoice-header-line"></div>
  <div class="invoice-info-grid"><div class="billto-block"><b>Bill to</b><div class="billto-name">${escapeHtml(customer?.name||sale?.customerName||"Walk-in customer")}</div>${customerLines}</div><div class="invoice-meta"><div><b>${documentNoLabel}</b> ${escapeHtml(sale?.no||"")}</div><div><b>Date:</b> ${escapeHtml(formatInvoiceDate(sale?.date))}</div><div><b>${documentDueLabel}</b> ${escapeHtml(formatInvoiceDate(dueDate))}</div>${isQuotation?`<div><b>Status:</b> ${escapeHtml(sale?.status||"Draft")}</div>`:`<div><b>Payment status:</b> ${escapeHtml(sale?.paymentStatus||((sale?.paid===false||due>0)?"Unpaid":"Paid"))}</div>`}</div></div>
  <table class="invoice-table"><thead><tr><th class="col-no">#</th><th class="col-item">Item</th><th class="col-qty">Quantity</th><th class="col-unit">Unit price</th>${showTax?`<th class="col-tax">Tax</th>`:""}${showDiscount?`<th class="col-discount">Discount</th>`:""}<th class="col-total">Total</th></tr></thead><tbody>${itemRows||`<tr><td colspan="${columns}">No items</td></tr>`}</tbody></table>
  <div class="invoice-bottom-row">${totalDiscount>0.004||totalTax>0.004?`<div class="invoice-summary"><div><span>Subtotal</span><b>${escapeHtml(money(subtotalGross))}</b></div>${totalDiscount>0.004?`<div><span>Discount</span><b>-${escapeHtml(money(totalDiscount))}</b></div>`:""}${totalTax>0.004?`<div><span>Tax</span><b>${escapeHtml(money(totalTax))}</b></div>`:""}</div>`:""}<div class="invoice-total"><span>Total</span><b>${escapeHtml(money(total))}</b></div>${showPaymentTypes||showOutstanding?`<div class="payment-summary">${showPaymentTypes?`<div class="payment-heading"><b>${paymentHeading}</b></div>${paymentLines}`:""}${showOutstanding?`<div><span>${paidLabel}</span><b>${escapeHtml(money(paid))}</b></div><div><span>${dueLabel}</span><b>${escapeHtml(money(due))}</b></div>`:""}</div>`:""}</div>
  ${publicNote?`<div class="invoice-note"><div class="invoice-note-title">Add notes</div><div class="invoice-note-text">${escapeHtml(publicNote).replace(/\n/g,"<br>")}</div></div>`:""}
  ${footerText?`<div class="invoice-footer">${escapeHtml(footerText).replace(/\n/g,"<br>")}</div>`:`<div class="invoice-footer">Page 1</div>`}
 </div>`;
};
const invoiceCss=`@page{size:__INVOICE_PAPER__ portrait;margin:0}body{font-family:Arial,Segoe UI,sans-serif;color:#111;background:#fff;margin:0}.invoice-page{box-sizing:border-box;width:var(--invoice-width);min-height:var(--invoice-height);padding:var(--invoice-padding);margin:0 auto;font-size:calc(var(--invoice-base-font)*var(--invoice-font-scale));overflow:hidden}.invoice-a4{--invoice-paper:A4;--invoice-width:210mm;--invoice-height:297mm;--invoice-padding:12mm 10mm 12mm;--invoice-base-font:11px}.invoice-a5{--invoice-paper:A5;--invoice-width:148mm;--invoice-height:210mm;--invoice-padding:8mm 7mm 8mm;--invoice-base-font:9.5px}.invoice-head{display:grid;grid-template-columns:minmax(0,1fr) var(--logo-column);column-gap:var(--head-gap);align-items:start}.invoice-a4{--logo-column:50mm;--head-gap:5mm}.invoice-a5{--logo-column:38mm;--head-gap:3.5mm}.invoice-company-info{min-width:0;text-align:left}.invoice-company{display:flex;flex-direction:column;align-items:flex-end;justify-content:flex-start;width:var(--logo-column);min-width:var(--logo-column);max-width:var(--logo-column);text-align:right}.invoice-company-top{width:var(--logo-column);display:flex;justify-content:flex-end;align-items:flex-start}.company-logo{width:var(--logo-width);max-height:var(--logo-height);object-fit:contain;object-position:right center}.invoice-a4{--logo-width:46mm;--logo-height:25mm}.invoice-a5{--logo-width:36mm;--logo-height:20mm}.company-name{margin-top:var(--company-name-gap);font-size:calc(var(--company-name-font)*var(--invoice-font-scale));font-weight:700;line-height:1.35}.invoice-a4{--company-name-gap:3mm;--company-name-font:14.5px}.invoice-a5{--company-name-gap:2.5mm;--company-name-font:11.5px}.company-address{max-width:100mm;margin-top:1mm;font-size:calc(var(--company-info-font)*var(--invoice-font-scale));font-weight:400;line-height:1.45;overflow-wrap:anywhere}.company-address div{display:block}.company-contact{font-size:calc(var(--company-info-font)*var(--invoice-font-scale));line-height:1.35}.invoice-a4{--company-info-font:10.5px}.invoice-a5{--company-info-font:9px}.invoice-header-line{border-top:1px solid #aaa;margin-top:var(--line-gap)}.invoice-a4{--line-gap:3mm}.invoice-a5{--line-gap:2.5mm}.invoice-meta{width:var(--meta-width);margin:0;text-align:right;line-height:1.45;align-self:start;justify-self:end}.invoice-a4{--meta-width:88mm}.invoice-a5{--meta-width:57mm}.invoice-meta div{white-space:nowrap}.invoice-title{font-size:var(--title-font);font-weight:700;letter-spacing:.4px;line-height:1.1;margin-bottom:var(--title-gap)}.invoice-a4{--title-font:30px;--title-gap:5mm}.invoice-a5{--title-font:22px;--title-gap:3mm}.invoice-info-grid{display:grid;grid-template-columns:minmax(0,1fr) var(--meta-width);gap:var(--info-gap);margin-top:var(--info-top);line-height:1.5}.invoice-a4{--info-gap:8mm;--info-top:4mm}.invoice-a5{--info-gap:4mm;--info-top:2.5mm}.invoice-info-grid>div:last-child{justify-self:end;width:var(--meta-width)}.billto-block{padding-right:4mm}.billto-name{font-weight:700;margin-top:1mm}.billto-detail{margin-top:1mm;line-height:1.4;overflow-wrap:anywhere}.invoice-table{width:100%;border-collapse:collapse;margin-top:var(--table-top);font-size:var(--table-font);table-layout:fixed}.invoice-a4{--table-top:4mm;--table-font:10.5px}.invoice-a5{--table-top:2.5mm;--table-font:8.6px}.invoice-table th{background:#fff;border:1px solid #aaa;padding:var(--cell-pad);text-align:left}.invoice-table td{border:1px solid #ccc;padding:var(--cell-pad);vertical-align:top;overflow-wrap:anywhere}.invoice-a4{--cell-pad:4px}.invoice-a5{--cell-pad:2.5px}.invoice-table .col-no{width:5%}.invoice-table .col-item{width:var(--item-width)}.invoice-table .col-qty{width:var(--qty-width)}.invoice-table .col-unit{width:var(--unit-width)}.invoice-table .col-tax{width:var(--tax-width)}.invoice-table .col-discount{width:var(--discount-width)}.invoice-table .col-total{width:var(--total-width)}.invoice-a4{--item-width:39%;--qty-width:9%;--unit-width:14%;--tax-width:10%;--discount-width:12%;--total-width:11%}.invoice-a5{--item-width:34%;--qty-width:9%;--unit-width:15%;--tax-width:11%;--discount-width:13%;--total-width:13%}.num{text-align:right}.invoice-bottom-row{display:flex;flex-direction:column;align-items:flex-end;margin-top:var(--bottom-gap)}.invoice-a4{--bottom-gap:3mm}.invoice-a5{--bottom-gap:2.5mm}.invoice-summary{width:var(--summary-width);margin:0 0 1.5mm;line-height:1.55}.invoice-summary>div{display:flex;justify-content:space-between;gap:6px;padding:0 1px}.invoice-total{margin:0;width:var(--summary-width);display:flex;justify-content:space-between;border:1px solid #aaa;padding:var(--summary-pad);font-weight:700;box-sizing:border-box}.invoice-a4{--summary-width:62mm;--summary-pad:4px 6px}.invoice-a5{--summary-width:52mm;--summary-pad:3px 4px}.payment-summary{margin:var(--payment-gap) 0 0;width:var(--summary-width);line-height:1.5}.invoice-a4{--payment-gap:3mm}.invoice-a5{--payment-gap:2mm}.payment-summary>div{display:flex;justify-content:space-between;gap:6px}.payment-summary .payment-heading{display:block;margin-bottom:1mm}.invoice-note{margin-top:var(--note-gap);border-top:1px solid #aaa;padding-top:2mm;line-height:1.45}.invoice-a4{--note-gap:8mm}.invoice-a5{--note-gap:5mm}.invoice-note-title{font-weight:700;margin-bottom:1mm}.invoice-note-text{white-space:normal}.invoice-footer{margin-top:var(--footer-gap);text-align:right;font-size:calc(var(--footer-font)*var(--invoice-font-scale));color:#666}.invoice-a4{--footer-gap:15mm;--footer-font:8px}.invoice-a5{--footer-gap:7mm;--footer-font:6.5px}@media print{.invoice-page{margin:0}}`;
// Goods receipt for a purchase (100 - Purchase in Documents).
const goodsReceiptDate=v=>{const d=new Date(String(v||"").replace(" ","T"));return Number.isNaN(d.getTime())?"":`${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`};
const goodsReceiptMoney=n=>"RM"+Number(n||0).toFixed(2);
const buildGoodsReceiptHtml=(purchase,supplier,company={})=>{
 const items=Array.isArray(purchase?.items)?purchase.items:[];
 const amount=i=>Number(i.qty||0)*Number(i.cost??i.price??0);
 const subtotal=items.reduce((s,i)=>s+amount(i),0);
 const tax=Number(purchase?.tax)||0;
 const total=Number(purchase?.total)||subtotal+tax;
 const discount=Math.max(0,Math.round((subtotal+tax-total)*100)/100);
 const discountPct=subtotal>0?discount/subtotal*100:0;
 const companyAddress=invoiceAddressLines(company).join(", ").toUpperCase();
 const supplierAddress=String(supplier?.address||"").trim();
 const rows=items.map((i,n)=>`<tr><td class="c">${n+1}</td><td>${escapeHtml(i.name||i.productName||"")}</td><td class="r">${escapeHtml(Number(i.qty||0))}</td><td>${escapeHtml(i.unit||"")}</td><td class="r">${goodsReceiptMoney(i.cost??i.price)}</td><td class="r">${Number(i.taxRate||0)>0?escapeHtml(Number(i.taxRate).toFixed(2))+"%":""}</td><td class="r">${discountPct.toFixed(2)}%</td><td class="r">${goodsReceiptMoney(amount(i))}</td></tr>`).join("");
 return `<div class="gr-page"><h1>GOODS RECEIPT</h1>
 <table class="gr-kv"><tr><td>Company:</td><td>${escapeHtml(String(company?.name||"").toUpperCase())}</td></tr><tr><td>Address:</td><td>${escapeHtml(companyAddress)}</td></tr></table>
 <div class="gr-rule"></div>
 <div class="gr-info"><table class="gr-kv"><tr><td>Supplier:</td><td>${escapeHtml(supplier?.name||purchase?.supplierName||"")}</td></tr><tr><td>Address:</td><td>${escapeHtml(supplierAddress).replace(/\n/g,"<br>")}</td></tr><tr><td>Tax No.:</td><td>${escapeHtml(supplier?.taxNumber||"")}</td></tr></table>
 <table class="gr-kv"><tr><td>Document number:</td><td>${escapeHtml(purchase?.no||purchase?.number||"")}</td></tr><tr><td>External document:</td><td>${escapeHtml(purchase?.externalDocument||"")}</td></tr><tr><td>Date:</td><td>${goodsReceiptDate(purchase?.date)}</td></tr><tr><td>Due date:</td><td>${goodsReceiptDate(purchase?.dueDate||purchase?.date)}</td></tr></table></div>
 <table class="gr-items"><thead><tr><th class="c">#</th><th>Product</th><th class="r">Quantity</th><th>UOM</th><th class="r">Unit price</th><th class="r">Tax</th><th class="r">Discount</th><th class="r">Total</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="c">No items</td></tr>'}</tbody></table>
 <div class="gr-sum"><table><tr><th>Discount:</th><td>-${goodsReceiptMoney(discount)}</td></tr></table><div class="gr-dash"></div><table><tr><th>Subtotal:</th><td>${goodsReceiptMoney(subtotal)}</td></tr>${tax>0?`<tr><th>Tax:</th><td>${goodsReceiptMoney(tax)}</td></tr>`:""}<tr><th>Total:</th><td>${goodsReceiptMoney(total)}</td></tr></table></div>
 ${String(purchase?.note||"").trim()?`<div class="gr-note">${escapeHtml(purchase.note).replace(/\n/g,"<br>")}</div>`:""}
 </div>`;
};
const goodsReceiptCss=`@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{margin:0;font:11px/1.4 Arial,Helvetica,sans-serif;color:#111;background:#fff}.gr-page{max-width:190mm;margin:0 auto}h1{margin:0 0 12px;font-size:16px;font-weight:700}.gr-kv{border-collapse:collapse}.gr-kv td{padding:1px 0;vertical-align:top}.gr-kv td:first-child{width:118px;padding-right:12px}.gr-rule{border-top:1px solid #bbb;margin:10px 0}.gr-info{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:10px}.gr-info .gr-kv{font-size:10.5px}.gr-items{width:100%;border-collapse:collapse;font-size:10.5px}.gr-items th{border:1px solid #bbb;border-bottom:3px double #888;padding:4px 6px;text-align:center;font-weight:700}.gr-items td{border:1px solid #ccc;padding:3px 6px}.gr-items tbody tr:nth-child(even) td{background:#f3f3f3}.gr-items .r{text-align:right}.gr-items .c{text-align:center}.gr-sum{width:250px;margin:10px 0 0 auto}.gr-sum table{width:100%;border-collapse:collapse}.gr-sum th,.gr-sum td{border:1px solid #ccc;padding:3px 6px;font-weight:700}.gr-sum th{text-align:left;background:#f3f3f3}.gr-sum td{text-align:right}.gr-dash{border-top:1px dashed #bbb;margin:8px 0}.gr-note{margin-top:14px;white-space:normal}`;
const printInvoice=async(sale,company={},customers=[],settings={})=>{const choice=await chooseDocumentPrint(settings,"Print "+(sale?.documentType||"Invoice"));if(!choice)return false;const paper=choice.paper;if(choice.target)return sendRemotePrint({target:choice.target,paper,title:(sale?.documentType||"Invoice")+" "+(sale?.no||""),css:invoiceCss.replace("__INVOICE_PAPER__",paper),body:buildInvoiceHtml(sale,company,customers,settings,paper),documentType:printDocumentType(sale),documentId:sale?.dbId||sale?.id,documentNo:sale?.no});try{const w=window.open("","_blank","width=900,height=760");if(!w){window.alert("Please allow pop-ups for SP-Manager printing.");return false}w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(sale?.documentType||"Invoice")} ${escapeHtml(sale?.no||"")}</title><style>${invoiceCss.replace("__INVOICE_PAPER__",paper)}</style></head><body>${buildInvoiceHtml(sale,company,customers,settings,paper)}</body></html>`);w.document.close();spAutoPrint(w,180);return true}catch(e){window.alert("Unable to open invoice: "+e.message);return false}};
const CENTRAL_API_DEFAULT=`${String(import.meta.env.VITE_API_BASE_URL||"https://app.shiningpearltinted.com/SP-Manager-api").trim().replace(/\/$/,"")}/app-state.php`;
const CENTRAL_STATE_EXCLUDE=new Set(["activeUser","posSearchMode","sales","purchases","orders","cashMovements","stockHistory","paymentTypes","promos","suppliers","zReports","customers","users","settings","company","businessDay","taxRate","customerDisplayTerminal","priceTagSettings","products","categories","productGroups","productGroupMeta","productGroupCategories"]);

const professionalDatabaseText=(value)=>{
 const raw=String(value??"").trim();
 if(!raw)return "";
 return raw
  .replace(/SQLSTATE\[[^\]]+\]:\s*/gi,"")
  .replace(/PDOException:\s*/gi,"")
  .replace(/\bdatabase\b/gi,"database")
  .replace(/\bSQL\b/gi,"database");
};
const professionalDatabaseError=(error,fallback="The database could not complete the request. Please check the information and try again.")=>{
 const raw=String(error?.message??error??"").trim();
 if(!raw)return fallback;
 if(/SQLSTATE|PDOException|duplicate entry|integrity constraint|foreign key|unknown column|cannot add or update|syntax error|data too long|cannot be null/i.test(raw)){
  return fallback;
 }
 return professionalDatabaseText(raw);
};

const showActionDialog=({title,message,confirm=false,confirmText="Yes",cancelText="No"})=>new Promise(resolve=>{
 const overlay=document.createElement("div");overlay.className="sp-action-dialog-backdrop";if(document.querySelector('.app[data-ui="management"]'))overlay.setAttribute("data-ui","management");overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");
 const box=document.createElement("div");box.className="sp-action-dialog";
 const head=document.createElement("div");head.className="sp-action-dialog-head";
 const kicker=document.createElement("div");kicker.className="sp-action-dialog-kicker";kicker.textContent="SP-MANAGER";
 const h=document.createElement("h3");h.textContent=professionalDatabaseText(title||"Confirmation");
 head.append(kicker,h);
 const body=document.createElement("div");body.className="sp-action-dialog-body";body.textContent=professionalDatabaseText(message||"");
 const actions=document.createElement("div");actions.className="sp-action-dialog-actions";
 const finish=value=>{overlay.remove();document.removeEventListener("keydown",onKey);resolve(value)};
 const onKey=e=>{if(e.key==="Escape")finish(false);if(confirm&&e.key==="Enter")finish(true)};
 document.addEventListener("keydown",onKey);
 if(confirm){
  const no=document.createElement("button");no.type="button";no.className="sp-action-dialog-btn secondary";no.textContent=cancelText;no.onclick=()=>finish(false);
  const yes=document.createElement("button");yes.type="button";yes.className="sp-action-dialog-btn primary";yes.textContent=confirmText;yes.onclick=()=>finish(true);
  actions.append(no,yes);
 }else{
  const ok=document.createElement("button");ok.type="button";ok.className="sp-action-dialog-btn primary";ok.textContent="OK";ok.onclick=()=>finish(true);actions.append(ok);
 }
 box.append(head,body,actions);overlay.append(box);document.body.appendChild(overlay);
 setTimeout(()=>((confirm?actions.querySelector(".secondary"):actions.querySelector(".primary"))||box).focus?.(),0);
});
const showActionConfirm=(title,message,confirmText="Yes")=>showActionDialog({title,message,confirm:true,confirmText,cancelText:"No"});
// Document paper sizes (A4/A5). "printA5" remains the stored default; "paperSizes" only says which sizes may be chosen.
const DOCUMENT_PAPER_SIZES=["A4","A5"];
const defaultDocumentPaper=settings=>settings?.print?.printA5?"A5":"A4";
const enabledDocumentPapers=settings=>{const map=settings?.print?.paperSizes||{};const list=DOCUMENT_PAPER_SIZES.filter(p=>map[p]!==false);const d=defaultDocumentPaper(settings);return list.includes(d)?list:[d,...list]};
// Small non-blocking message in the corner (used by remote printing, which runs after the click).
const isVirtualPrinterName=n=>/print to pdf|xps document writer|onenote|pdf|^fax$/i.test(String(n||"").trim());
const realPrinters=list=>(list||[]).filter(p=>p.paperSizes?.length&&!isVirtualPrinterName(p.name));
const spToast=(message,kind="info")=>{let host=document.querySelector(".sp-toast-host");if(!host){host=document.createElement("div");host.className="sp-toast-host";host.setAttribute("aria-live","polite");document.body.appendChild(host)}const t=document.createElement("div");t.className="sp-toast "+kind;t.textContent=message;host.appendChild(t);setTimeout(()=>{t.classList.add("out");setTimeout(()=>t.remove(),400)},kind==="error"?9000:5000)};
// Registered print PCs and their printers, for the print dialog. Never blocks printing for long.
const loadPrintTargets=async()=>{try{const r=await Promise.race([centralPrintRequest("agents"),new Promise(res=>setTimeout(()=>res(null),2500))]);return (r?.agents||[]).filter(a=>a.status==="ACTIVE").flatMap(a=>realPrinters(a.printers).map(p=>({key:a.id+"::"+p.name,agentId:a.id,agentName:a.name,printer:p.name,online:!!a.online,status:p.status||"",sizes:p.paperSizes})))}catch{return[]}};
// Resolves to {paper:"A4"|"A5",target:null|{agentId,agentName,printer,online}} or null when cancelled.
// target null = this computer (browser print dialog). One size and no print PCs: no dialog.
const chooseDocumentPrint=async(settings,title="Print")=>{
 const sizes=enabledDocumentPapers(settings),def=defaultDocumentPaper(settings);
 const remote=await loadPrintTargets();
 const saved=String(settings?.hardware?.documentPrinter||"");const savedTarget=remote.find(t=>t.key===saved)||null;
 if(sizes.length<2&&(!remote.length||(savedTarget&&savedTarget.sizes.includes(sizes[0]||def))))return {paper:sizes[0]||def,target:savedTarget};
 return new Promise(resolve=>{
  const overlay=document.createElement("div");overlay.className="sp-action-dialog-backdrop";if(document.querySelector('.app[data-ui="management"]'))overlay.setAttribute("data-ui","management");overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");
  const box=document.createElement("div");box.className="sp-action-dialog sp-paper-dialog";
  const head=document.createElement("div");head.className="sp-action-dialog-head";const kicker=document.createElement("div");kicker.className="sp-action-dialog-kicker";kicker.textContent="SP-MANAGER";const h=document.createElement("h3");h.textContent=title;head.append(kicker,h);
  const body=document.createElement("div");body.className="sp-action-dialog-body";body.textContent=remote.length?"Choose the printer and paper size.":"Choose the paper size for this document.";
  let targetKey=savedTarget?savedTarget.key:"local";
  const dest=document.createElement("label");dest.className="sp-print-dest";
  if(remote.length){const cap=document.createElement("span");cap.textContent="Printer";const sel=document.createElement("select");const add=(v,l)=>{const o=document.createElement("option");o.value=v;o.textContent=l;sel.appendChild(o)};add("local","This computer (browser print dialog)");remote.forEach(t=>add(t.key,t.agentName+" \u2014 "+t.printer+(t.online?"":" (PC offline, prints when it reconnects)")));sel.value=targetKey;sel.onchange=()=>{targetKey=sel.value;sync()};dest.append(cap,sel)}
  const hint=document.createElement("small");hint.className="sp-print-hint";
  let picked=def;const group=document.createElement("div");group.className="sp-paper-options";group.setAttribute("role","radiogroup");group.setAttribute("aria-label","Paper size");
  const dims={A4:"210 × 297 mm",A5:"148 × 210 mm"};
  const target=()=>targetKey==="local"?null:remote.find(t=>t.key===targetKey)||null;
  const allowed=p=>{const t=target();return !t||t.sizes.includes(p)};
  const buttons=sizes.map(p=>{const b=document.createElement("button");b.type="button";b.setAttribute("role","radio");b.dataset.paper=p;b.innerHTML="<b>"+p+"</b><small>"+dims[p]+(p===def?" · Default":"")+"</small>";b.onclick=()=>{if(!allowed(p))return;picked=p;sync()};b.ondblclick=()=>{if(allowed(p)){picked=p;finish(true)}};return b});
  const yes=document.createElement("button");
  const sync=()=>{if(!allowed(picked))picked=sizes.find(allowed)||picked;buttons.forEach(b=>{const p=b.dataset.paper,on=p===picked,ok=allowed(p);b.classList.toggle("chosen",on);b.disabled=!ok;b.setAttribute("aria-checked",String(on));b.title=ok?"":"Not supported by this printer"});const t=target();hint.textContent=t?(t.printer+" supports "+t.sizes.join(" and ")+(t.online?".":". The PC is offline; the job waits up to 15 minutes."))+(sizes.some(p=>!allowed(p))?" Other sizes are not available on this printer.":""):"";yes.textContent=t?"Send to printer":"Print";yes.disabled=!allowed(picked)};
  group.append(...buttons);
  const actions=document.createElement("div");actions.className="sp-action-dialog-actions";
  const finish=ok=>{overlay.remove();document.removeEventListener("keydown",onKey);resolve(ok&&allowed(picked)?{paper:picked,target:target()}:null)};
  const onKey=e=>{if(e.key==="Escape")finish(false);if(e.key==="Enter"&&e.target?.tagName!=="SELECT")finish(true);if(e.key==="ArrowLeft"||e.key==="ArrowRight"){const ok=sizes.filter(allowed);const i=ok.indexOf(picked);if(ok.length)picked=ok[(i+(e.key==="ArrowRight"?1:ok.length-1))%ok.length];sync()}};
  document.addEventListener("keydown",onKey);
  const no=document.createElement("button");no.type="button";no.className="sp-action-dialog-btn secondary";no.textContent="Cancel";no.onclick=()=>finish(false);
  yes.type="button";yes.className="sp-action-dialog-btn primary";yes.onclick=()=>finish(true);
  actions.append(no,yes);box.append(head,body,...(remote.length?[dest]:[]),group,hint,actions);overlay.append(box);document.body.appendChild(overlay);sync();setTimeout(()=>yes.focus(),0);
 });
};
const chooseDocumentPaper=async(settings,title)=>{const r=await chooseDocumentPrint(settings,title);return r?r.paper:null};
// Sends the document (same template and CSS as local printing) to a print PC, then reports the outcome.
const sendRemotePrint=async({target,paper,title,css,body,documentType,documentId,documentNo,copies=1})=>{
 const html=`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title||"Document")}</title><style>${css}</style></head><body>${body}</body></html>`;
 try{
  const r=await centralPrintRequest("create-job",{agent_id:target.agentId,printer_name:target.printer,paper_size:paper,document_type:documentType,document_id:String(documentId??""),document_no:String(documentNo??""),copies,html},true);
  spToast(r.message||("Sent to "+target.agentName+"."),"info");
  const started=Date.now();const poll=async()=>{if(Date.now()-started>120000)return;try{const j=(await centralPrintRequest("job",{id:r.job_id})).job;if(j.status==="PRINTED"){spToast((documentNo||"Document")+" printed on "+target.printer+" ("+paper+").","ok");return}if(["FAILED","EXPIRED","CANCELLED"].includes(j.status)){showActionMessage("Remote print "+j.status.toLowerCase(),(documentNo?documentNo+": ":"")+(j.error||"The print PC could not print this document."));return}}catch{}setTimeout(poll,3000)};setTimeout(poll,2500);
  return true;
 }catch(e){await showActionMessage("Remote print",e.code==="PAPER_NOT_SUPPORTED"?e.message+" Print again and choose a supported size.":e.message);return false}
};
const printDocumentType=sale=>{const t=String(sale?.documentType||"").toLowerCase();return t.includes("quotation")?"quotation":t.includes("invoice")?"invoice":"sale"};
const showActionMessage=(title,message)=>showActionDialog({title,message,confirm:false});

const centralApiBase=()=>{try{const t=load("customerDisplayTerminal",null);const base=String(t?.apiBase||"").trim().replace(/\/$/,"");return base?base+"/app-state.php":CENTRAL_API_DEFAULT}catch{return CENTRAL_API_DEFAULT}};
let centralWriteQueue=Promise.resolve();
let centralRelationalQueue=Promise.resolve();
const centralRelationalInflight=new Map();
// SP-Manager V4 — Current Outlet Context
// The logged-in user's default outlet is the active database context.
// Keep SP01 only as a safe fallback for legacy/local sessions.
// The outlet this session works in: its code and name.
const activeOutletInfo=user=>{const id=String(activeOutletId());const list=Array.isArray(user?.outlets)?user.outlets:[];const o=list.find(x=>String(x?.id)===id||String(x?.outlet_code||"").toLowerCase()===id.toLowerCase())||list.find(x=>x?.is_default)||list[0]||{};return{code:String(o.outlet_code||user?.outlet_code||id||"SP01"),name:String(o.outlet_name||"")}};
// Outlet chosen with the outlet switcher for this browser tab; cleared at sign-in and sign-out.
const ACTIVE_OUTLET_KEY="sp_active_outlet";
const userOutlets=user=>Array.isArray(user?.outlets)?user.outlets.filter(o=>o&&o.id!==undefined&&o.id!==null):[];
const chosenOutletId=u=>{try{if(sessionStorage.getItem("sp_auth_mode")==="offline")return null;const c=JSON.parse(sessionStorage.getItem(ACTIVE_OUTLET_KEY)||"null");if(!c||String(c.user)!==String(u?.dbId??u?.id??""))return null;return userOutlets(u).some(o=>String(o.id)===String(c.outlet))?c.outlet:null}catch{return null}};
const clearChosenOutlet=()=>{try{sessionStorage.removeItem(ACTIVE_OUTLET_KEY)}catch{}};
const activeOutletId=()=>{try{const u=JSON.parse(localStorage.getItem("sp_activeUser")||"null");const assigned=Array.isArray(u?.outlets)?u.outlets:[];const chosen=chosenOutletId(u);if(chosen!==null)return chosen;const v=u?.default_outlet_id??u?.outlet_id??u?.defaultOutletId??assigned.find(o=>o?.is_default)?.id??assigned[0]?.id;return(v!==undefined&&v!==null&&String(v).trim()!=="")?v:"SP01";}catch{return"SP01"}};
const apiHeaders=(headers={})=>{const token=sessionStorage.getItem("sp_api_token");if(!token)return{...headers};let outlet="";try{outlet=String(activeOutletId()??"").trim()}catch{}return outlet?{...headers,Authorization:`Bearer ${token}`,"X-SP-Outlet":outlet}:{...headers,Authorization:`Bearer ${token}`};};
// Confirmation (and the open-sale check) happens in the switcher before this is called.
const switchActiveOutlet=(user,outlet)=>{
 if(!outlet||String(outlet.id)===String(activeOutletId()))return;
 try{sessionStorage.setItem(ACTIVE_OUTLET_KEY,JSON.stringify({user:user?.dbId??user?.id,outlet:outlet.id}))}catch{}
 window.__spLeaveOk=true;window.location.reload();
};
function OutletSwitcher({user,openSale=false,variant="pill"}){
 const list=userOutlets(user);
 return <OutletSwitch variant={variant} outlets={list} info={activeOutletInfo(user)} current={String(activeOutletId())} canSwitch={list.length>1&&sessionStorage.getItem("sp_auth_mode")!=="offline"} blocked={openSale} onSelect={o=>switchActiveOutlet(user,o)}/>;
}
const handleApiUnauthorized=response=>{if(response?.status===401&&sessionStorage.getItem("sp_api_token")){sessionStorage.removeItem("sp_api_token");sessionStorage.removeItem("sp_auth");sessionStorage.removeItem("sp_auth_version");window.dispatchEvent(new Event("sp-api-session-expired"));}return response;};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const isNetworkFailure=e=>!e?.definitiveRejection&&(e?.name==="TypeError"||e?.name==="AbortError"||navigator.onLine===false||/failed to fetch|networkerror|load failed|network request failed|internet|timed? ?out/i.test(String(e?.message||e||"")));
const fetchWithTransientRetry=async(url,opts={},attempts=2)=>{
 let lastError=null;
 for(let attempt=0;attempt<attempts;attempt++){
  try{
   const r=handleApiUnauthorized(await fetch(url,opts));
   if((r.status===502||r.status===503||r.status===504)&&attempt<attempts-1){await sleep(250*(attempt+1));continue}
   return r;
  }catch(e){lastError=e;if(attempt<attempts-1){await sleep(250*(attempt+1));continue}throw e}
 }
 throw lastError||new Error("Network request failed");
};

const centralRequest=async(action,body=null)=>{if(action==="all"||action==="health"){try{await centralWriteQueue}catch{}}const base=centralApiBase();const url=base+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const isGet=action==="all"||action==="health";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=handleApiUnauthorized(await fetch(url,opts));let data=null;try{data=await r.json()}catch{throw new Error(`Invalid central API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data};
// Price Check reads the current outlet Product Master; battery writes use a dedicated endpoint.
const centralBatteryRequest=async(action,payload={})=>{
 const base=centralApiBase().replace(/\/app-state\.php$/i,"")+"/car-batteries.php";
 const outlet=activeOutletId(),url=base+"?action="+encodeURIComponent(action)+"&outlet_id="+encodeURIComponent(outlet);
 const options={method:action==="list"?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};
 if(action!=="list")options.body=JSON.stringify({...payload,outlet_id:outlet});
 const response=await fetch(url,options),data=await response.json().catch(()=>null);
 if(!response.ok||!data||data.ok!==true)throw Error(data?.error||`Battery API returned HTTP ${response.status}.`);
 return data;
};
const warrantyLookup=async plate=>{const url=centralApiBase().replace(/\/app-state\.php$/i,"").replace(/\/$/,"")+"/warranty.php?action=search&plate="+encodeURIComponent(plate)+"&outlet_id="+encodeURIComponent(activeOutletId());const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})},2);const data=await r.json().catch(()=>null);if(!r.ok||!data||data.ok===false)throw new Error(data?.error||`Warranty check failed (HTTP ${r.status}).`);return data;};
const warrantyReceipt=async item=>{const url=centralApiBase().replace(/\/app-state\.php$/i,"").replace(/\/$/,"")+"/warranty.php?action=receipt&sale_id="+encodeURIComponent(item.sale_id)+"&key="+encodeURIComponent(item.receipt_key)+"&outlet_id="+encodeURIComponent(activeOutletId());const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})},2);const data=await r.json().catch(()=>null);if(!r.ok||!data?.pdf)throw new Error(data?.error||`The receipt could not be opened (HTTP ${r.status}).`);return data;};
const priceCheckOutletStock=async productId=>{const url=centralProductsApi()+"?action=stock-by-outlet&product_id="+encodeURIComponent(productId)+"&outlet_id="+encodeURIComponent(activeOutletId());const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})},2);const data=await r.json().catch(()=>null);if(!r.ok||!data||data.ok===false)throw new Error(data?.error||`Stock could not be loaded (HTTP ${r.status}).`);return data;};
// Create or update one product group on the server (Product Master > New group / Edit group, product import).
// Returns the group id. "old_name" renames an existing group; "parent" and "category" are names.
// Create (or find) a product category on the server by name. Returns the category id.
const saveCentralCategory=async(name,extra={})=>{const categoryName=String(name||"").trim();if(!categoryName)throw new Error("Category name is required.");const r=await centralProductsRequest("save-category",{outlet_id:activeOutletId(),category:{category_name:categoryName,active:true,...extra}});const id=Number(r?.id)||0;if(!id)throw new Error(r?.error||"The database did not return the category.");return id;};
const saveCentralGroup=async({name,old_name="",parent="",category="",image="",rank=0,id=0}={})=>{const groupName=String(name||"").trim();if(!groupName)throw new Error("Product group name is required.");const r=await centralProductsRequest("save-group",{outlet_id:activeOutletId(),group:{id:Number(id)||0,group_name:groupName,old_name:String(old_name||"").trim(),parent:String(parent||"").trim(),category_name:String(category||"").trim(),image_url:String(image||""),sort_order:Number(rank)||0,active:true}});const gid=Number(r?.id)||0;if(!gid)throw new Error(r?.error||"The database did not return the product group.");return gid;};
// Save a picture (data: URL, signed media link or any image URL) as a file named after the item.
const downloadImageFile=async(src,baseName="image")=>{if(!src)return;const safe=String(baseName||"image").trim().replace(/[\\/:*?"<>|]+/g,"-").replace(/\s+/g," ").slice(0,80)||"image";let blob;try{const r=await fetch(src,{cache:"no-store"});if(!r.ok)throw new Error("HTTP "+r.status);blob=await r.blob()}catch(e){window.open(src,"_blank","noopener");return}const ext=({"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif","image/svg+xml":"svg"})[blob.type]||"png";const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=safe+"."+ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)};
// Resized uploads keep transparency: a picture with any see-through pixel is stored as PNG
// (JPEG has no transparency and turns it black); a fully opaque photo stays JPEG to keep it small.
const canvasImageData=canvas=>{try{const ctx=canvas.getContext("2d");const {width:w,height:h}=canvas;const px=ctx.getImageData(0,0,w,h).data;for(let i=3;i<px.length;i+=4){if(px[i]<250)return canvas.toDataURL("image/png")}}catch(e){return canvas.toDataURL("image/png")}return canvas.toDataURL("image/jpeg",.82)};
const priceCheckProducts=async()=>{const result=await centralProductsRequest("list",{outlet_id:activeOutletId()});return(result.products||[]).map(centralProductToApp).filter(Boolean);};
const centralRelationalDataApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/relational-data.php";
const centralRelationalReadOne=async(stateKey,id)=>{const url=centralRelationalDataApi()+"?state_key="+encodeURIComponent(stateKey)+"&outlet_id="+encodeURIComponent(activeOutletId())+"&id="+encodeURIComponent(id);const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})},2);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data?.data};
const centralRelationalRead=async(stateKey)=>{const url=centralRelationalDataApi()+"?state_key="+encodeURIComponent(stateKey)+"&outlet_id="+encodeURIComponent(activeOutletId());const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})},2);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V10")throw new Error(`Database API version mismatch: expected V10, got ${data.api_version}`);stateRevisions.set(revisionKey(stateKey),Number(data?.revision||0));if(stateKey==="sales"&&Array.isArray(data?.data)){saleBaselines.clear();for(const sale of data.data)saleBaselines.set(String(sale.dbId||sale.id),JSON.stringify(sale));}return data?.data;
};
const RELATIONAL_STATE_KEYS=new Set(["sales","purchases","orders","cashMovements","stockHistory","paymentTypes","promos","suppliers","zReports"]);
const centralStateRefresh=async(stateKey, fallback)=>{if(RELATIONAL_STATE_KEYS.has(stateKey)){try{const value=await centralRelationalRead(stateKey);cacheSetJSON(stateKey,JSON.stringify(value));return value;}catch(e){console.warn("Relational database refresh failed",stateKey,e?.message||e)}}try{const r=await centralRequest("all",{outlet_id:activeOutletId()});const remote=r?.data||{};if(Object.prototype.hasOwnProperty.call(remote,stateKey)){const value=remote[stateKey];cacheSetJSON(stateKey,JSON.stringify(value));return value;}}catch(e){console.warn("Central state refresh failed",stateKey,e?.message||e)}return fallback};
const centralRelationalApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/relational-sync.php";
const centralPromotionsApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/promotions.php";
const centralPromotionsRequest=async(action="list",body=null)=>{const url=centralPromotionsApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const isGet=action==="list";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V1")throw new Error(`Promotion API version mismatch: expected V1, got ${data.api_version}`);return data;};
const centralPaymentTypesRequest=async(action="list",body=null)=>{const payload={...(body||{}),outlet_id:body?.outlet_id??activeOutletId(),state_key:"paymentTypes",operation:action};const r=await fetchWithTransientRetry(centralRelationalApi(),{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify(payload)},action==="list"?2:1);let data=null;try{data=await r.json()}catch{throw new Error(`Invalid Payment Types API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V10")throw new Error(`Payment Types API version mismatch: expected V10, got ${data.api_version}`);return data;};

const centralSalesApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/sales.php";
const centralSalesDeleteApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/sales-delete.php";
const centralOutletProvision=async(sourceOutletId,targetOutletId)=>{
 const url=centralApiBase().replace(/\/app-state\.php$/i,"")+"/outlet-provision.php";
 const r=await fetch(url,{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({action:"provision",source_outlet_id:sourceOutletId,target_outlet_id:targetOutletId})});
 const data=await r.json().catch(()=>null);
 if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);
 return data;
};
const centralSalesDelete=async(saleId,saleNo)=>{const r=await fetch(centralSalesDeleteApi(),{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),sale_id:Number(saleId||0)||0,sale_no:String(saleNo||"")})});let data=null;try{data=await r.json()}catch{throw new Error(`Invalid sales delete API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V1")throw new Error(`Sales delete API version mismatch: expected V1, got ${data.api_version}`);return data};
let verifiedApiRelease="";
const ensureApiRelease=async()=>{const base=centralApiBase();if(verifiedApiRelease===base)return;const url=base.replace(/app-state\.php$/i,"version.php");const r=await fetchWithTransientRetry(url,{method:"GET",cache:"no-store"},2);const version=await r.json().catch(()=>null);if(!r.ok||version?.release!=="1.0.70")throw new Error("Update the complete API to release 1.0.70 before saving transactions.");verifiedApiRelease=base;};
const centralSalesSave=async sale=>{await ensureApiRelease();const headers=apiHeaders({"Content-Type":"application/json"});const regularToken=sessionStorage.getItem("sp_api_token")||"";const tokenExpiry=token=>{try{const payload=token.split(".")[0].replace(/-/g,"+").replace(/_/g,"/");return Number(JSON.parse(atob(payload)).exp||0)*1000}catch{return 0}};const token=regularToken&&tokenExpiry(regularToken)>Date.now()?regularToken:activeOfflineGrant;if(token)headers.Authorization="Bearer "+token;const r=await fetchWithTransientRetry(centralSalesApi(),{method:"POST",cache:"no-store",headers,body:JSON.stringify({outlet_id:activeOutletId(),device_id:await offlineStore.deviceId().catch(()=>""),request_id:sale.dbId?crypto.randomUUID():String(sale.requestId||sale.id),sale})},2);let data=null;try{data=await r.json()}catch{throw new Error(`Invalid sales API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false){const error=new Error(data?.error||`HTTP ${r.status}`);error.definitiveRejection=data?.ok===false&&(r.status===400||r.status===500);throw error;}if(data?.api_version&&data.api_version!=="V11")throw new Error(`Sales API version mismatch: expected V11, got ${data.api_version}`);stateRevisions.set(revisionKey("sales"),Number(data?.revision||0));if(data?.sale_id){const saved={...(data.sale||sale),no:String(data.sale_no),invoiceNo:String(data.sale_no),dbId:Number(data.sale_id),orderNumber:sale.orderNumber||""};saleBaselines.set(String(data.sale_id),JSON.stringify(saved));}return data};
const centralRelationalSync=(state_key,state)=>{if(state_key==="stockHistory")return centralRelationalRead("stockHistory").then(data=>({ok:true,data}));if(state_key==="sales")return (async()=>{for(const sale of state){const key=String(sale.dbId||sale.id);const before=saleBaselines.get(key);if(!before)throw new Error("Refresh sales history before changing a transaction.");if(before!==JSON.stringify(sale)){await centralSalesSave(sale);saleBaselines.set(key,JSON.stringify(sale));}}return {ok:true};})();const keys=new Set(["sales","purchases","orders","cashMovements","stockHistory","paymentTypes","promos","suppliers","zReports"]);if(!keys.has(state_key))return Promise.resolve({ok:true,skipped:true});let fingerprint="";try{fingerprint=JSON.stringify(state)}catch{fingerprint=String(state)}const dedupeKey=`${state_key}|${activeOutletId()}|${fingerprint}`;const existing=centralRelationalInflight.get(dedupeKey);if(existing)return existing;const task=centralRelationalQueue.then(async()=>{await ensureApiRelease();const r=await fetch(centralRelationalApi(),{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),state_key,revision:stateRevisions.get(revisionKey(state_key)),state})});let data=null;try{data=await r.json()}catch{throw new Error(`Invalid relational API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V10")throw new Error(`Database API version mismatch: expected V10, got ${data.api_version}`);stateRevisions.set(revisionKey(state_key),Number(data?.revision||0));return data});centralRelationalInflight.set(dedupeKey,task);centralRelationalQueue=task.catch(()=>{});task.then(()=>{centralRelationalInflight.delete(dedupeKey)},()=>{centralRelationalInflight.delete(dedupeKey)});return task};
const applyServerPurchaseNumbers=(state,serverResponse)=>{if(!Array.isArray(state)||!Array.isArray(serverResponse?.purchase_numbers)||!serverResponse.purchase_numbers.length)return state;const map=new Map(serverResponse.purchase_numbers.map(x=>[String(x.local_id),x]));return state.map(item=>{const hit=map.get(String(item?.id??item?.no??item?.number??""));if(!hit?.purchase_no)return item;return {...item,no:hit.purchase_no,number:hit.purchase_no,purchaseNo:hit.purchase_no,dbId:Number(hit.db_id)||item.dbId||null};});};
const centralSave=({outlet_id=activeOutletId(),state_key,state,updated_by="SP-Manager"})=>{const payload={outlet_id,state_key,state,updated_by};centralWriteQueue=centralWriteQueue.catch(()=>{}).then(async()=>{let last;for(let attempt=1;attempt<=3;attempt++){try{return await centralRequest("save",payload)}catch(e){last=e;if(attempt<3)await new Promise(r=>setTimeout(r,250*attempt))}}throw last||new Error("Central save failed")});return centralWriteQueue};
const centralLoyaltyApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/loyalty.php";
const centralLoyaltyRequest=async(action="summary",outlet_id=activeOutletId())=>{const url=centralLoyaltyApi()+"?action="+encodeURIComponent(action)+"&outlet_id="+encodeURIComponent(outlet_id);const r=await fetch(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V10")throw new Error(`Database API version mismatch: expected V10, got ${data.api_version}`);return data};
const centralCustomersApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/customers.php"};
const centralCustomersRequest=async(action,body=null)=>{const url=centralCustomersApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"")+(action==="visit-details"?"&id="+encodeURIComponent(body?.id??""):"");const isGet=["list","health","visit-details","register-link"].includes(action);const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetchWithTransientRetry(url,opts,isGet?2:1);let data=null;try{data=await r.json()}catch{throw new Error(`Invalid customer API response (HTTP ${r.status})`)}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data};
const centralReportsApi=()=>centralApiBase().replace(/\/app-state\.php$/i,"")+"/reports.php";

// Same matching as the API: +60 and 0 prefixes are one number; plates ignore spaces and case.
const customerPhoneKey=v=>{let d=String(v||"").replace(/\D+/g,"");if(d.startsWith("0060"))d=d.slice(2);if(d.startsWith("60")&&d.length>=11)d="0"+d.slice(2);return d.length>=9&&d.length<=15?d:""};
const customerPlateKey=v=>String(v||"").toUpperCase().replace(/[^A-Z0-9]+/g,"");
const isWalkInName=c=>String(c?.name||"").trim().toLowerCase()==="walk-in customer";
// Walk-in is "no customer selected" (null). Customer id 1 is an ordinary customer (a real person after the data import).
const WALK_IN_CUSTOMER=null;
const isWalkInCustomer=(list,id)=>id==null||!list.some(c=>c.id===id&&!isWalkInName(c));
const centralCustomerToApp=c=>{if(!c||typeof c!=="object")return null;const n=(v)=>v===null||v===undefined?"":String(v);return {id:Number(c.id)||c.id,dbId:Number(c.id)||null,code:n(c.code),name:n(c.name),taxNumber:n(c.tax_number),country:n(c.country||"Malaysia")||"Malaysia",streetName:n(c.street_name),buildingNumber:n(c.building_number),additionalStreetName:n(c.additional_street_name),plotIdentification:n(c.plot_identification),district:n(c.district),postalCode:n(c.postal_code),city:n(c.city),state:n(c.state),phone:n(c.phone),email:n(c.email),vehicleNumber:n(c.vehicle_number),carBrand:n(c.car_brand),totalVisits:Number(c.total_visits||0),lastVisitAt:n(c.last_visit_at),enabled:Number(c.enabled)!==0,isCustomer:Number(c.is_customer)!==0,isSupplier:Number(c.is_supplier)===1,taxExempt:Number(c.tax_exempt)===1,discount:Number(c.discount_percent||0),dueDatePeriod:Number(c.due_date_period||0),loyaltyCard:n(c.loyalty_card),loyaltyPoints:Number(c.loyalty_points||0),visits:Number(c.visits||0),spend:Number(c.spend||0),archived:Number(c.archived)===1};};
const centralSettingsApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/settings.php"};
const centralSettingsRequest=async(action,body=null)=>{const url=centralSettingsApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const isGet=action==="all"||action==="health";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false){const e=new Error(data?.error||`HTTP ${r.status}`);e.status=r.status;throw e}return data};
const centralDatabaseApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/database.php"};
const centralDatabaseRequest=async(action,body=null)=>{const url=centralDatabaseApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const opts={method:body?"POST":"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(body)opts.body=JSON.stringify(body);const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data};
const centralDatabaseHealth=async(outlet_id=activeOutletId())=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");const url=base+"/database-health.php?outlet_id="+encodeURIComponent(outlet_id);const r=await fetch(url,{method:"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false){const missing=Object.entries(data?.tables||{}).filter(([,v])=>!v?.present||(v?.missing_columns||[]).length).map(([table,v])=>table+((v?.missing_columns||[]).length?": "+v.missing_columns.join(", "):""));throw new Error(missing.length?"Database schema needs these tables or columns: "+missing.join("; "):data?.error||`HTTP ${r.status}`)}return data};
const centralUsersApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/users.php"};
const centralUsersRequest=async(action,body=null)=>{const url=centralUsersApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const isGet=action==="list"||action==="health"||action==="hr-employees";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false){const e=new Error(data?.error||`HTTP ${r.status}`);e.status=r.status;throw e}return data};
const centralOutletsApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/outlets.php"};
const centralOutletsRequest=async(action="list",body=null)=>{const url=centralOutletsApi()+"?action="+encodeURIComponent(action);const isGet=action==="list"||action==="health";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V1")throw new Error(`Outlet API version mismatch: expected V1, got ${data.api_version}`);return data};
// Remote Printing (print PCs, job queue, history). GET for reads, POST for changes.
const centralPrintRequest=async(action,payload={},write=false)=>{const base=centralApiBase().replace(/app-state\.php$/i,"print-jobs.php");const query=new URLSearchParams({action,outlet_id:String(activeOutletId()),...(write?{}:Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,String(v)])))});const r=handleApiUnauthorized(await fetch(base+"?"+query,{method:write?"POST":"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),...(write?{body:JSON.stringify({action,outlet_id:activeOutletId(),...payload})}:{})}));const data=await r.json().catch(()=>null);if(!r.ok||data?.ok!==true){const error=new Error(data?.error||`Remote printing request failed (HTTP ${r.status})`);error.status=r.status;error.code=data?.code||"";throw error}return data};
const centralOfflineRequest=async(action,body,authToken="")=>{const base=centralApiBase().replace(/app-state\.php$/i,"offline.php");const headers=apiHeaders({"Content-Type":"application/json"});if(authToken)headers.Authorization="Bearer "+authToken;const r=await fetch(base,{method:"POST",cache:"no-store",headers,body:JSON.stringify({action,...body})});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data};
const centralUserAuth=async(username,password,timeoutMs=7000,deviceId="")=>{const qs=new URLSearchParams({action:"auth"});const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),timeoutMs);try{const r=await fetch(centralUsersApi()+"?"+qs.toString(),{method:"POST",cache:"no-store",headers:{},body:new URLSearchParams({username:String(username||""),password:String(password||""),device_id:String(deviceId||"")}),signal:ctl.signal});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false){const e=new Error(data?.error||`HTTP ${r.status}`);e.status=r.status;throw e}return data}finally{clearTimeout(timer)}};
const centralProductsApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/products.php"};
const centralDocumentsApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/documents.php"};
const centralDocumentsRequest=async(action,body=null)=>{
 const url=centralDocumentsApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"");const isGet=action==="list-quotations"||action==="list-invoices"||action==="list-register"||action==="health";
 const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};let pendingKey="";
 if(!isGet&&body){await ensureApiRelease();pendingKey=`sp_pending_document_${activeOutletId()}_${action}_${body.document?.dbId||body.document?.id||body.document_id||body.quotation_id||body.id||"new"}`;let pending=null;try{pending=JSON.parse(localStorage.getItem(pendingKey)||"null")}catch{};body=pending||{...body,request_id:body.request_id||crypto.randomUUID()};localStorage.setItem(pendingKey,JSON.stringify(body));opts.body=JSON.stringify(body);}
 const r=await fetchWithTransientRetry(url,opts,isGet?2:1);const data=await r.json().catch(()=>null);
 if(!r.ok||data?.ok===false){if(pendingKey&&data?.ok===false&&(r.status===400||r.status===500)){try{localStorage.removeItem(pendingKey)}catch{}}throw new Error(data?.error||`HTTP ${r.status}`);}
 if(data?.api_version&&data.api_version!=="V1")throw new Error(`Documents API version mismatch: expected V1, got ${data.api_version}`);if(pendingKey){try{localStorage.removeItem(pendingKey)}catch{}}return data;
};
const centralProductsRequest=async(action,body=null)=>{const device=action==="list"?await offlineStore.deviceId():"";const url=centralProductsApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"")+(device?"&device_id="+encodeURIComponent(device):"");const isGet=action==="list"||action==="list-inactive"||action==="health"||action==="catalog";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetchWithTransientRetry(url,opts,isGet?2:1);const data=await r.json();if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data};
const centralProductOutletRequest=async(action,body=null)=>{const url=centralProductsApi()+"?action="+encodeURIComponent(action)+(body?.outlet_id?"&outlet_id="+encodeURIComponent(body.outlet_id):"")+(body?.product_id?"&product_id="+encodeURIComponent(body.product_id):"");const isGet=action==="master-list"||action==="outlet-summary";const opts={method:isGet?"GET":"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})};if(!isGet&&body){body.request_id=body.request_id||crypto.randomUUID();opts.body=JSON.stringify(body);}const r=await fetch(url,opts);const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data;};
const centralDocumentCounterApi=()=>{const base=centralApiBase().replace(/\/app-state\.php$/i,"");return base+"/document-counter.php"};
const centralNextDocumentCounter=async(type)=>{const url=centralDocumentCounterApi()+"?document_type="+encodeURIComponent(type)+"&outlet_id="+encodeURIComponent(activeOutletId());const r=await fetch(url,{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"})});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);if(data?.api_version&&data.api_version!=="V10")throw new Error(`Database API version mismatch: expected V10, got ${data.api_version}`);return Number(data?.counter||0);};
const centralProductToApp=p=>{if(!p||typeof p!=="object")return null;const pick=(...keys)=>{for(const k of keys){if(p[k]!==undefined&&p[k]!==null)return p[k]}return undefined};const rawActive=pick("active","enabled");const rawService=pick("is_service","service");const rawTax=pick("tax_inclusive");const rawPriceChange=pick("price_change_allowed","allow_price_change");return normalizeProductStockControl({id:Number(pick("id"))||pick("id"),code:String(pick("code","sku","product_code")??""),barcode:String(pick("barcode")??""),barcodes:Array.isArray(p.barcodes)?p.barcodes:(pick("barcode")?[String(pick("barcode"))]:[]),name:String(pick("name","product_name")??""),category:String(pick("category","category_name")??""),categoryId:Number(pick("category_id")||0)||null,group:String(pick("group","group_name")??""),groupId:Number(pick("group_id")||0)||null,plu:String(pick("plu")??""),unit:String(pick("unit","unit_name")??"pcs"),price:Number(pick("price","sale_price","selling_price","unit_price")??0),cost:Number(pick("cost","cost_price","purchase_price")??0),margin:Number(pick("margin")??0),stock:Number(pick("stock","stock_qty","quantity","current_stock")??0),stockOnHand:Number(pick("stock_on_hand","stock","stock_qty","quantity","current_stock")??0),reorder:Number(pick("reorder","reorder_point","min_stock")??0),supplierId:String(pick("supplier_id")??""),preferredQuantity:Number(pick("preferred_quantity","preferred_qty")??0),lowStockWarning:Boolean(pick("low_stock_warning")??false),lowStockWarningQuantity:Number(pick("low_stock_warning_quantity")??0),taxInclusive:rawTax===undefined?true:Boolean(Number(rawTax)||rawTax),priceChangeAllowed:rawPriceChange===true||rawPriceChange===1||String(rawPriceChange??"").toLowerCase()==="true"||String(rawPriceChange??"")==="1",isService:rawService===true||rawService===1||String(rawService??"").toLowerCase()==="true"||String(rawService??"")==="1",defaultQuantity:true,active:rawActive===undefined?true:Boolean(Number(rawActive)||rawActive),description:String(pick("description")??""),image:String(pick("image","image_url")??""),rank:Number(pick("rank","sort_order")??0),ageRestriction:String(pick("age_restriction")??""),lastPurchasePrice:Number(pick("last_purchase_price")??0),comments:String(pick("comments","notes")??""),warrantyEnabled:Boolean(pick("warranty_enabled")??false),warrantyYears:Number(pick("warranty_years")??1),warrantyUnit:warrantyUnitOf(pick("warranty_unit")),maintenanceEnabled:Boolean(pick("maintenance_enabled")??false),maintenanceCount:Number(pick("maintenance_count")??1)});};
const OUTLET_CACHE_KEYS=new Set(["products","categories","productGroups","productGroupMeta","productGroupCategories","customers","suppliers","sales","cashMovements","paymentTypes","purchases","promos","users","orders","stockHistory","zReports","settings","company","businessDay","taxRate","customerDisplayTerminal","priceTagSettings","posSearchMode"]);
const cacheKey=k=>OUTLET_CACHE_KEYS.has(k)?`sp_outlet_${String(activeOutletId())}_${k}`:`sp_${k}`;

const load=(k,d)=>{try{const scoped=localStorage.getItem(cacheKey(k));if(scoped!==null)return JSON.parse(scoped)??d;if(OUTLET_CACHE_KEYS.has(k))return d;return JSON.parse(localStorage.getItem("sp_"+k))??d}catch{return d}};
// A quotation deposit carried into a POS sale. The money reached the drawer on the day it was taken, not on the sale day.
const isDepositPayment=p=>Boolean(p?.isDeposit)||/^Deposit /i.test(String(p?.referenceNo||""));
// Malaysian numbers are stored in several forms; wa.me needs country code and digits only.
const whatsappNumber=raw=>{const text=String(raw||"").trim();let digits=text.replace(/\D/g,"");if(!digits)return"";if(!text.startsWith("+")){if(digits.startsWith("00"))digits=digits.slice(2);else if(digits.startsWith("0"))digits="60"+digits.slice(1);else if(!digits.startsWith("60"))digits="60"+digits}return digits.length>=10&&digits.length<=15?digits:""};
// 60123456789 -> +60 12-345 6789 (display only).
const formatWhatsappNumber=n=>{const d=String(n||"");if(!d.startsWith("60"))return"+"+d;const r=d.slice(2);const m=r.length===10?4:3;return r.length>=9?`+60 ${r.slice(0,2)}-${r.slice(2,2+m)} ${r.slice(2+m)}`:`+60 ${r}`};
const receiptWhatsappText=(sale,customerName,companyName)=>{const items=sale.items||[];return[`Hi ${customerName||"Customer"},`,`Thank you for your purchase at ${companyName}.`,"",`Invoice: ${sale.no}`,`Date: ${formatInvoiceDate(sale.date)}`,...items.slice(0,20).map(i=>`${Number(i.qty||0)} x ${i.name}: ${money(Number(i.qty||0)*Number(i.price||0))}`),...(items.length>20?[`+ ${items.length-20} more item(s)`]:[]),"",`Total: ${money(sale.total)}`,`Paid: ${money(Math.min(Number(sale.paymentAmount||0),Number(sale.total||0)))}`].join("\n")};
const warrantyUnitOf=v=>/^m/i.test(String(v||""))?"Month":"Year";
const warrantyLabel=(count,unit)=>{const n=Math.max(1,Number(count)||1);return warrantyUnitOf(unit)==="Month"?`Warranty ${n} Month${n===1?"":"s"}`:`Warranty ${n} Year`};
const lineDiscountAmount=i=>{const gross=Number(i?.price||0)*Number(i?.qty||0);const v=Math.max(0,Number(i?.lineDiscountValue||0));if(!v||gross<=0)return 0;return Math.min(gross,i.lineDiscountType==="percent"?gross*Math.min(100,v)/100:v)};
const POS_DRAFT_PREFIX="sp_pos_draft_";const POS_DRAFT_MAX_AGE=24*60*60*1000;
const cacheSet=(k,v)=>writeCache(cacheKey(k),v);
// Browser storage holds about 5 MB. A cache write must never break loading data from SP-Central:
// when the full value does not fit, store it without large embedded images (the app keeps them in memory),
// and if even that does not fit, drop the stale cache entry instead of throwing.
const stripCachedImages=v=>Array.isArray(v)?v.map(stripCachedImages):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([key,val])=>[key,typeof val==="string"&&val.length>2048&&val.startsWith("data:image")?"":stripCachedImages(val)])):v;
const writeCache=(key,serialized)=>{const text=typeof serialized==="string"?serialized:JSON.stringify(serialized);try{localStorage.setItem(key,text);return true}catch(e){}try{localStorage.setItem(key,JSON.stringify(stripCachedImages(JSON.parse(text))));return true}catch(e){}try{localStorage.removeItem(key)}catch(e){}console.warn("Browser cache is full; "+key+" is kept in memory only.");return false};
const cacheSetJSON=(k,serialized)=>writeCache(cacheKey(k),serialized);
const SQL_RELATIONAL_KEYS=new Set(["sales","purchases","orders","cashMovements","stockHistory","paymentTypes","promos","suppliers","zReports"]);
const SQL_MASTER_KEYS=new Set(["customers","users","settings","company","businessDay","taxRate","customerDisplayTerminal","priceTagSettings","posSearchMode"]);
const save=async(k,v)=>{
 const jobs=[];
 // Relational/master data is SQL-first. Browser storage is updated only after the database write succeeds.
 if(SQL_RELATIONAL_KEYS.has(k)) jobs.push(centralRelationalSync(k,v));
 else if(k==="customers"&&Array.isArray(v)) jobs.push(centralCustomersRequest("save-batch",{outlet_id:activeOutletId(),customers:v}));
 else if(k==="users"&&Array.isArray(v)) jobs.push(centralUsersRequest("save-batch",{outlet_id:activeOutletId(),users:v}));
 else if(k==="settings") jobs.push(centralSettingsRequest("save",{outlet_id:activeOutletId(),settings:v}));
 else if(k==="company") jobs.push(centralSettingsRequest("save",{outlet_id:activeOutletId(),company:v}));
 else if(k==="businessDay"||k==="taxRate"||k==="customerDisplayTerminal"||k==="priceTagSettings"||k==="posSearchMode") jobs.push(centralSettingsRequest("save",{outlet_id:activeOutletId(),[k]:v}));
 // Non-SQL UI preferences remain local-only by design.
 if(!SQL_RELATIONAL_KEYS.has(k)&&!SQL_MASTER_KEYS.has(k)&&!CENTRAL_STATE_EXCLUDE.has(k)) jobs.push(centralSave({outlet_id:activeOutletId(),state_key:k,state:v}));
 const syncPromise=Promise.all(jobs).then(()=>{try{cacheSet(k,v)}catch(e){console.warn("Database write committed; local cache unavailable",e)}return v;});
 syncPromise.catch(e=>{console.warn("Database sync failed",k,e?.message||e);});
 return syncPromise;
};
const persist=(key,val,setter)=>{const prevSetter=setter;const promise=save(key,val);promise.then(()=>{prevSetter(val)}).catch(()=>{});return promise};
const uid=()=>Date.now()+Math.floor(Math.random()*999);
const LEGACY_MODULE_ACCESS={accessPosSales:()=>true,accessPriceCheck:()=>true,viewDashboard:()=>true,accessPaymentTypes:u=>u.permissions?.managePayments===true,accessRefundVoid:u=>u.permissions?.managePayments===true,accessOutletManagement:u=>u.permissions?.manageManagement===true,accessXzReport:u=>u.permissions?.endOfDay===true,accessNamedOrder:u=>u.permissions?.viewOpenSales===true,accessCompanySettings:u=>u.permissions?.manageSettings===true};
const isPermissionAllowed=(user,key)=>Boolean(user&&(user.role==="Administrator"||user.permissions?.[key]===true||(!Object.prototype.hasOwnProperty.call(user.permissions||{},key)&&LEGACY_MODULE_ACCESS[key]?.(user))));const hasManagementAccess=user=>Boolean(user&&(user.role==="Administrator"||user.permissions?.manageManagement===true));

function playPosBeep(kind="ok"){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=new C();const o=ctx.createOscillator();const g=ctx.createGain();o.type="sine";o.frequency.value=kind==="error"?220:880;g.gain.value=.035;o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.07);setTimeout(()=>ctx.close?.(),120)}catch{}}

const CUSTOMER_DISPLAY_DEFAULTS={apiBase:"",terminalId:"POS-PC-01",terminalName:"POS PC 01",terminalType:"PC POS",outletId:"",displayId:"CD-001",displayName:"Customer Display 001",enabled:true};
// Terminal and Customer Display IDs are unique across all outlets, so a new outlet starts from its own code
// (SP03 -> SP03-POS-01, the same pattern SP01/SP02 use) instead of the shared POS-PC-01 / CD-001.
const customerDisplayDefaults=()=>{let code="";try{code=activeOutletInfo(JSON.parse(localStorage.getItem("sp_activeUser")||"null")).code}catch{}code=String(code||"").trim().toUpperCase().replace(/[^A-Z0-9-]/g,"");if(/^d+$/.test(code))code="OUTLET"+code;return code?{...CUSTOMER_DISPLAY_DEFAULTS,terminalId:code+"-POS-01",displayId:code+"-POS-01"}:{...CUSTOMER_DISPLAY_DEFAULTS}};
const customerDisplayApiBase=()=>{const t=load("customerDisplayTerminal",customerDisplayDefaults());const configured=String(t?.apiBase||"").trim().replace(/\/$/,"");return configured||CENTRAL_API_DEFAULT.replace(/\/app-state\.php$/i,"")};
const customerDisplayRequest=async(path,options={})=>{const base=customerDisplayApiBase();if(!base)throw new Error("Customer Display API URL is not configured. Set it in Settings > Customer display.");const cleanPath=String(path||"").replace(/^\/api(?=\/)/,"");const endpoint=base+cleanPath;const r=await fetch(endpoint,{cache:"no-store",...options,headers:apiHeaders({"Content-Type":"application/json",...(options.headers||{})})});let data=null;try{data=await r.json()}catch{}if(!r.ok||data?.ok===false)throw new Error(data?.error||`HTTP ${r.status}`);return data||{ok:true}};

function CustomerDisplay(){
 const params=new URLSearchParams(window.location.search);const displayCode=String(params.get("display")||"").trim();const terminalCode=String(params.get("terminal")||"").trim();
 const[connected,setConnected]=useState(false);const[state,setState]=useState({state:"IDLE",items:[],subtotal:0,discount:0,tax:0,total:0,paymentAmount:0,change:0,currency:"RM",companyName:"Shining Pearl Tinted",imageData:"",updatedAt:null});
 const company=load("company",{name:"Shining Pearl Tinted",logo:"",loginLogo:""});
 const idleLogo=String(company?.loginLogo||company?.logo||"").trim();
 const[error,setError]=useState("");
 const displayKey=String(params.get("key")||"");
 
 useEffect(()=>{let active=true;let inFlight=false;const poll=async()=>{if(inFlight)return;inFlight=true;try{const q=displayCode?`/customer-display.php?action=state&display=${encodeURIComponent(displayCode)}&key=${encodeURIComponent(displayKey)}`:`/customer-display.php?action=state&terminal=${encodeURIComponent(terminalCode)}`;const r=await customerDisplayRequest(q);if(!active)return;setState(r.data||{});setConnected(true);setError("");}catch(e){if(!active)return;setConnected(false);setError(String(e?.message||"Connection lost"));}finally{inFlight=false;}};poll();const id=setInterval(poll,1000);return()=>{active=false;clearInterval(id)}},[displayCode,displayKey,terminalCode]);
 const fmt=n=>`${state.currency||"RM"} ${Number(n||0).toFixed(2)}`;
 const displayImage=state.state==="PAYMENT"&&state.paymentImageData?state.paymentImageData:state.imageData;
 const idle=state.state==="IDLE"||!state.items?.length;
 const itemsRef=React.useRef(null);
 useEffect(()=>{const list=itemsRef.current;if(list)list.scrollTop=list.scrollHeight},[state]);
 const payment=state.state==="PAYMENT"&&!idle;
 const companyName=state.companyName||"Shining Pearl Tinted";
 const itemCount=(state.items||[]).reduce((sum,item)=>sum+Number(item.qty||item.quantity||0),0);
 return <div className="cdx" data-mode={payment?"payment":idle?"idle":"order"} data-media={displayImage?"yes":"no"}>
   <div className="cdx-top">
    <div className="cdx-brand">{idleLogo&&<img src={idleLogo} alt=""/>}<span>{companyName}</span></div>
    <div className="cdx-status">{!connected&&<span className="cdx-offline" title={error}>Reconnecting…</span>}<span>{new Date().toLocaleTimeString("en-MY",{hour:"2-digit",minute:"2-digit"})}</span></div>
   </div>
   <div className="cdx-main">
    {displayImage&&<div className="cdx-media"><div className="cdx-media-card"><img src={displayImage} alt={payment?"Scan to pay":"Promotion"}/></div></div>}
    {idle?<div className="cdx-welcome"><div className="cdx-welcome-logo">{idleLogo?<img src={idleLogo} alt={companyName}/>:<span>SP</span>}</div><h1>Welcome</h1><p>{companyName}</p></div>:
    <div className="cdx-order">
     <div className="cdx-order-head"><h1>{payment?"Payment":"Your Order"}</h1><span>{itemCount} {itemCount===1?"item":"items"}</span></div>
     <div className="cdx-items" ref={itemsRef}>{(state.items||[]).map((item,i)=>{const qty=Number(item.qty||item.quantity||0);const unit=Number(item.price??item.unitPrice??0);const amount=Number(item.total??item.amount??item.lineTotal??(unit*qty));return <div className="cdx-item" key={item.lineId||item.id||i}><div className="cdx-item-name"><b>{item.name||"Product"}</b><small>{qty} × {fmt(unit)}</small></div><strong>{fmt(amount)}</strong></div>})}</div>
     <div className="cdx-totals">
      {(Number(state.discount)>0||Number(state.tax)>0)&&<div className="cdx-line"><span>Subtotal</span><b>{fmt(state.subtotal)}</b></div>}
      {Number(state.discount)>0&&<div className="cdx-line"><span>Discount</span><b>-{fmt(state.discount)}</b></div>}
      {Number(state.tax)>0&&<div className="cdx-line"><span>Tax</span><b>{fmt(state.tax)}</b></div>}
      {Number(state.deposit)>0&&<div className="cdx-line"><span>Total</span><b>{fmt(state.total)}</b></div>}
      {Number(state.deposit)>0&&<div className="cdx-line"><span>Deposit</span><b>-{fmt(state.deposit)}</b></div>}
      <div className="cdx-grand"><span>{Number(state.deposit)>0?"Balance":"Total"}</span><b>{fmt(Math.max(0,Number(state.total||0)-Number(state.deposit||0)))}</b></div>
      {payment&&Number(state.paymentAmount)>0&&Number(state.paymentAmount)!==Math.max(0,Number(state.total||0)-Number(state.deposit||0))&&<div className="cdx-line cdx-paid"><span>Received</span><b>{fmt(state.paymentAmount)}</b></div>}
      {payment&&Number(state.change)>0&&<div className="cdx-line cdx-change"><span>Change</span><b>{fmt(state.change)}</b></div>}
     </div>
    </div>}
   </div>
 </div>;
}

function App(){
const[signedIn,setSignedIn]=useState(()=>sessionStorage.getItem("sp_auth")==="1"&&sessionStorage.getItem("sp_auth_version")==="1.0.45"&&(!!sessionStorage.getItem("sp_api_token")||sessionStorage.getItem("sp_auth_mode")==="offline")&&!!load("activeUser",null));
 const[activeUser,setCurrentUser]=useState(()=>load("activeUser",null));
 const[dbOnline,setDbOnline]=useState(false);
 const[offlinePendingCount,setOfflinePendingCount]=useState(0);
 useEffect(()=>{const expired=()=>{setSignedIn(false);setDbOnline(false)};window.addEventListener("sp-api-session-expired",expired);return()=>window.removeEventListener("sp-api-session-expired",expired)},[]);
 const[page,setPage]=useState(()=>bookingEmailTarget()?"Booking":reminderTarget()?"Reminders":"POS / Sales");
 // A reminder notification opens that reminder (read once, before the address is cleaned up after sign-in).
 const[reminderFocus]=useState(()=>reminderTarget()?.id||0);
 const remindersRequest=useMemo(()=>createRemindersRequest({base:centralApiBase,headers:apiHeaders}),[]);
 const previousPageRef=useRef("POS / Sales");useEffect(()=>()=>{previousPageRef.current=page},[page]);
 // Desktop: closing the window or tab (or reloading) asks first. Browsers only allow their own "Leave site?" box here,
 // so its wording cannot be changed. Sign out, outlet switch and other reloads made by SP-Manager set __spLeaveOk.
 useEffect(()=>{if(!signedIn||window.matchMedia("(pointer:coarse)").matches)return;window.__spLeaveOk=false;
  const warn=e=>{if(window.__spLeaveOk)return;e.preventDefault();e.returnValue="";return ""};
  window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn)},[signedIn]);
 // Phones and tablets: the Back button never closes SP-Manager by accident. On another screen it returns to POS;
 // on POS it asks before closing. Chrome (Android) catches Back with a CloseWatcher, which adds no history entry,
 // so "Yes" can close the installed app (a window may close itself only while its history has one entry).
 // Older browsers fall back to guard history entries (added on a touch, because Chrome skips entries added without one).
 const backPageRef=useRef(page);backPageRef.current=page;
 useEffect(()=>{if(!signedIn||!window.matchMedia("(pointer:coarse)").matches)return;
  let asking=false,leaving=false;
  const exitApp=leave=>{leaving=true;try{window.close()}catch{}setTimeout(leave,300)};
  // Returns true when the app should close.
  const onBack=async rearm=>{if(leaving)return false;
   if(asking||document.querySelector(".sp-action-dialog")){rearm();return false}
   if(backPageRef.current!=="POS / Sales"){setPage("POS / Sales");rearm();return false}
   asking=true;rearm();
   const ok=await showActionConfirm("Close SP-Manager","Do you want to close SP-Manager?","Yes");
   asking=false;return ok};
  if(typeof window.CloseWatcher==="function"){
   let watcher=null;
   const arm=()=>{if(leaving)return;try{watcher?.destroy()}catch{}try{watcher=new window.CloseWatcher();watcher.onclose=async()=>{if(await onBack(arm)){try{watcher?.destroy()}catch{}exitApp(()=>{try{window.history.back()}catch{}})}}}catch{watcher=null}};
   arm();const onTouch=()=>{if(!watcher&&!leaving)arm()};window.addEventListener("pointerdown",onTouch,true);
   return()=>{leaving=true;try{watcher?.destroy()}catch{}window.removeEventListener("pointerdown",onTouch,true)}}
  const GUARDS=3;const depth=()=>Number(window.history.state?.spBack||0);
  const topUp=()=>{if(leaving||asking)return;try{for(let d=depth();d<GUARDS;d++)window.history.pushState({spBack:d+1},"")}catch{}};
  topUp();
  const onPop=async()=>{if(await onBack(()=>{})){window.removeEventListener("popstate",onPop);const d=depth();exitApp(()=>{try{if(d>0)window.history.go(-(d+1));else window.history.back()}catch{}})}else if(!asking)topUp()};
  window.addEventListener("popstate",onPop);window.addEventListener("pointerdown",topUp,true);window.addEventListener("keydown",topUp,true);
  return()=>{window.removeEventListener("popstate",onPop);window.removeEventListener("pointerdown",topUp,true);window.removeEventListener("keydown",topUp,true)}},[signedIn]);
 // Phones: a page always opens at the top.
 useEffect(()=>{try{window.scrollTo(0,0)}catch{}},[page]);
 // Phones: wide list tables become labelled cards (CSS table.m-cards). Tables with inputs, POS, Dashboard, Finance and Price Tags are left as they are.
 useEffect(()=>{const mq=window.matchMedia("(max-width:760px)");let raf=0;const skip=".ar-pos-shell,.price-tags-overlay,.spmanager-dashboard,.finance-page,.pcs-table";
  const label=()=>{raf=0;document.querySelectorAll("main table").forEach(t=>{const ok=mq.matches&&!!t.tHead&&!t.closest(skip)&&!t.querySelector("tbody input:not([type=checkbox]),tbody select,tbody textarea");if(t.classList.contains("m-cards")!==ok)t.classList.toggle("m-cards",ok);if(!ok)return;const hr=t.tHead.rows[t.tHead.rows.length-1];if(!hr)return;const heads=[...hr.cells].map(c=>c.textContent.trim());for(const body of t.tBodies)for(const tr of body.rows){let col=0;for(const td of tr.cells){const l=td.colSpan>1?"":(heads[col]||"");if(td.getAttribute("data-label")!==l)td.setAttribute("data-label",l);col+=td.colSpan||1}}})};
  const queue=()=>{if(!raf)raf=requestAnimationFrame(label)};const mo=new MutationObserver(queue);mo.observe(document.body,{childList:true,subtree:true});mq.addEventListener?.("change",queue);queue();
  return()=>{mo.disconnect();if(raf)cancelAnimationFrame(raf);mq.removeEventListener?.("change",queue)}},[]);
 // A booking link opens Booking once. Booking has read it by now, so a later reload starts at POS as usual.
 useEffect(()=>{if(signedIn&&(bookingEmailTarget()||reminderTarget()))window.history.replaceState(null,"",window.location.pathname+window.location.search)},[signedIn]);
 const[customerDraft,setCustomerDraft]=useState(null);
 const[posMenu,setPosMenu]=useState(false);
 const[showEndOfDay,setShowEndOfDay]=useState(false);
 const openEndOfDayFromPOS=()=>{sessionStorage.setItem("sp_eod_source","pos");setShowEndOfDay(true)};
 // Price Check, Booking and Customers open full screen over the POS (like End of day); Close returns to the POS.
 const POS_MODULES={"Price Check":"accessPriceCheck","Warranty":"accessPriceCheck","Booking":"viewBookings","Customers":"manageCustomers"};
 const [posModule,setPosModule]=useState(null);
 const openPosModule=name=>{if(POS_MODULES[name]&&isPermissionAllowed(activeUser,POS_MODULES[name]))setPosModule(name)};
 const closePosModule=()=>setPosModule(null);
 useEffect(()=>{if(!posModule)return;const key=e=>{if(e.key==="Escape"&&!document.querySelector(".sp-action-dialog-backdrop,dialog[open],.pc-backdrop,.pcs-backdrop"))setPosModule(null)};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[posModule]);
 useEffect(()=>{if(page!=="POS / Sales")setPosModule(null)},[page]);
 const[mobileNavOpen,setMobileNavOpen]=useState(false);
 useEffect(()=>{setPosMenu(false);setMobileNavOpen(false);if(page==="End of day"&&sessionStorage.getItem("sp_eod_source")!=="pos"){setPage("POS / Sales")}},[page]);
 const[products,setProducts]=useState(()=>load("products",[]).map(normalizeProductStockControl));
 const[stockHistory,setStockHistory]=useState(()=>load("stockHistory",[]));
 const[categories,setCategories]=useState(()=>load("categories",[]));
 const[customers,setCustomers]=useState(()=>load("customers",[]));
 const[suppliers,setSuppliers]=useState(()=>load("suppliers",[]));
 const[sales,setSales]=useState(()=>load("sales",[]));
 const[cashMovements,setCashMovements]=useState(()=>load("cashMovements",[]));
 const[paymentTypes,setPaymentTypes]=useState(()=>load("paymentTypes",[]));
 const[purchases,setPurchases]=useState(()=>load("purchases",[]));
 const[promos,setPromos]=useState(()=>load("promos",[]));
 const[users,setUsers]=useState(()=>load("users",[]));
 const[orders,setOrders]=useState(()=>load("orders",[]));
 const signOut=async()=>{try{await centralUsersRequest("logout",{outlet_id:activeOutletId()});}catch(e){console.warn("Server sign-out failed",e)}sessionStorage.removeItem("sp_auth");sessionStorage.removeItem("sp_auth_version");sessionStorage.removeItem("sp_api_token");sessionStorage.removeItem("sp_auth_mode");sessionStorage.removeItem("sp_offline_grant");clearChosenOutlet();activeOfflineGrant="";activeOfflineExpiry=0;save("activeUser",null);setCurrentUser(null);setSignedIn(false);setPage("POS / Sales")};
 useEffect(()=>{if("serviceWorker" in navigator)navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(()=>{});},[]);
 useEffect(()=>{if(!signedIn||!dbOnline||sessionStorage.getItem("sp_auth_mode")==="offline")return;let alive=true;const renew=async()=>{const token=sessionStorage.getItem("sp_api_token")||"";if(!token||activeOfflineExpiry-Date.now()>36*3600*1000)return;try{const device=await offlineStore.deviceId();if(!device)return;const registered=await centralOfflineRequest("register",{device_id:device,outlet_id:activeOutletId()},token);if(!alive||!registered?.grant)return;activeOfflineGrant=registered.grant;activeOfflineExpiry=Number(registered.expires_epoch||0)*1000;sessionStorage.setItem("sp_offline_grant",activeOfflineGrant);await offlineStore.setQuota(registered.quotas||{});}catch(e){console.warn("Offline access renewal failed:",e?.message||e)}};renew();const timer=setInterval(renew,30*60*1000);return()=>{alive=false;clearInterval(timer)}},[signedIn,dbOnline]);
 useEffect(()=>{if(!signedIn||!dbOnline||!activeOfflineGrant||activeOfflineExpiry<=Date.now())return;let alive=true,running=false;const sync=async()=>{if(running)return;running=true;try{const queued=await offlineStore.pendingSales();const remaining=[...queued];for(const row of queued){if(row.status!=="pending")continue;try{const result=await centralSalesSave(row.sale);const saved={...(result.sale||row.sale),dbId:Number(result.sale_id)||null,no:String(result.sale_no||row.sale.no),invoiceNo:String(result.sale_no||row.sale.no),offlinePending:false};const index=remaining.findIndex(item=>item.id===row.id);if(index>=0)remaining.splice(index,1);await offlineStore.replacePendingSales(remaining);setSales(current=>{const next=current.map(item=>String(item.id)===String(row.sale.id)?saved:item);cacheSetJSON("sales",JSON.stringify(next));return next});}catch(error){console.warn("Offline sale sync will retry:",error?.message||error);if(error?.definitiveRejection){const index=remaining.findIndex(item=>item.id===row.id);if(index>=0)remaining[index]={...remaining[index],status:"conflict",error:String(error?.message||"Central MySQL rejected this sale.")};await offlineStore.replacePendingSales(remaining);if(alive)setNotice("Offline sale needs review: "+String(error?.message||"Stock or quota changed."));}break}}if(alive)setOfflinePendingCount(await offlineStore.pendingCount());}catch(error){console.warn("Offline queue unavailable:",error?.message||error)}finally{running=false}};sync();const id=setInterval(sync,15000);window.addEventListener("online",sync);return()=>{alive=false;clearInterval(id);window.removeEventListener("online",sync)}},[signedIn,dbOnline,offlinePendingCount]);useEffect(()=>{if(sessionStorage.getItem("sp_auth_mode")==="offline"&&page!=="POS / Sales")setPage("POS / Sales")},[page]);useEffect(()=>{if(!signedIn){setDbOnline(false);return}let alive=true;const check=async()=>{try{if(sessionStorage.getItem("sp_auth_mode")==="offline"){const response=await fetch(centralApiBase().replace(/app-state\.php$/i,"offline.php?action=health"),{cache:"no-store"});if(!response.ok)throw Error();const data=await response.json();if(!data?.ok)throw Error();if(alive)setDbOnline(true);}else{await centralRequest("health",{outlet_id:activeOutletId()});if(alive)setDbOnline(true)}}catch{if(alive)setDbOnline(false)}try{if(alive)setOfflinePendingCount(await offlineStore.pendingCount())}catch{}};check();window.addEventListener("online",check);const id=setInterval(check,15000);return()=>{alive=false;window.removeEventListener("online",check);clearInterval(id)}},[signedIn]);

 const[settings,setSettings]=useState(()=>upgradePosLayout(deepMerge(defaultSettings,load("settings",{}))).settings);
 // Closing SP-Manager also closes the Customer Display window on the second monitor (Local Agent 1.4.1 or newer).
 // Sent whenever this PC has a Local Agent pairing token; an agent without a display window simply does nothing.
 // A closing page can only send a beacon (no headers), so the pairing token goes in the address of this one request.
 const displayCloseRef=useRef(settings);displayCloseRef.current=settings;
 useEffect(()=>{if(!signedIn)return;const close=()=>{try{const s=displayCloseRef.current||{};const token=localStorage.getItem("sp_agent_pairing_token")||"";if(!token||!navigator.sendBeacon)return;const base=String(s.hardware?.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");navigator.sendBeacon(base+"/display-window/close?token="+encodeURIComponent(token))}catch{}};
  window.addEventListener("pagehide",close);return()=>window.removeEventListener("pagehide",close)},[signedIn]);
 // While SP-Manager is open it tells the Local Agent so every 2 s, from a Web Worker (worker timers are not slowed in
 // minimized windows). When that stops (window closed, browser killed) Local Agent 1.4.5+ closes the Customer Display
 // after about 8 s. Older agents use their own 150 s limit. Without Worker support the page sends it every 20 s.
 useEffect(()=>{if(!signedIn)return;let worker=null,id=null;
  const config=()=>{const s=displayCloseRef.current||{};const token=localStorage.getItem("sp_agent_pairing_token")||"";const base=String(s.hardware?.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");return token?{url:base+"/display-heartbeat",token}:null};
  try{worker=new Worker(`${import.meta.env.BASE_URL||"/"}display-heartbeat-worker.js`);worker.onerror=()=>{try{worker.terminate()}catch{}worker=null;startPage()}}catch{worker=null}
  const send=()=>{const c=config();if(worker)worker.postMessage(c?{...c,interval:2000}:null)};
  function startPage(){if(id)return;const beat=()=>{const c=config();if(c)fetch(c.url,{method:"POST",headers:agentHeaders(),body:"{}"}).catch(()=>{})};beat();id=setInterval(beat,20000)}
  if(worker){send();id=setInterval(send,30000)}else startPage();
  return()=>{if(id)clearInterval(id);try{worker?.terminate()}catch{}}},[signedIn]);
 const[displaySettingsReady,setDisplaySettingsReady]=useState(false);
 const displayAutoOpen=React.useRef(null);
 if(!displayAutoOpen.current)displayAutoOpen.current=createDisplayAutoOpen({getToken:()=>localStorage.getItem("sp_agent_pairing_token")||"",onError:message=>setNotice(message)});
 useEffect(()=>()=>displayAutoOpen.current.stop(),[]);

 const[cart,setCart]=useState([]);
 const[q,setQ]=useState("");
 const[posSearchMode,setPosSearchMode]=useState(()=>{const saved=load("posSearchMode",null);const def=load("settings",{}).order?.defaultSearch||"Name";return ["All","Barcode","Code","Name","All fields"].includes(saved)?(saved==="All fields"?"All":saved):((def==="All fields"?"All":def))});
 const[posCategory,setPosCategory]=useState("All Categories");
 const[customer,setCustomer]=useState(WALK_IN_CUSTOMER);
 const[discount,setDiscount]=useState(0);
 const[discountFixed,setDiscountFixed]=useState(0);
 const[payment,setPayment]=useState(()=>load("paymentTypes",seedPaymentTypes).filter(x=>x.enabled).sort((a,b)=>a.position-b.position)[0]?.name||"Cash");
 const[taxRate,setTaxRate]=useState(()=>load("taxRate",0));
 const[notice,setNotice]=useState("");
 const[messageBox,setMessageBox]=useState(null);
 const[noteBox,setNoteBox]=useState(null);
 const[lowStockAlert,setLowStockAlert]=useState(null);
 const[businessDay,setBusinessDay]=useState(()=>load("businessDay",{open:true,openingCash:0,date:localDate()}));
 const[company,setCompany]=useState(()=>load("company",{name:"Shining Pearl Tinted",taxNumber:"",streetName:"",buildingNumber:"",additionalStreetName:"",plotIdentification:"",district:"",postalCode:"",city:"",state:"",country:"Malaysia",phoneNumber:"",email:"",bankAccountNumber:"",bankDetails:"",logo:""}));
 const[agentHeaderStatus,setAgentHeaderStatus]=useState({connected:false});
 const[editing,setEditing]=useState(null);
 const[productGroups,setProductGroups]=useState(()=>load("productGroups",[]));
 const[groupMeta,setGroupMeta]=useState(()=>load("productGroupMeta",{}));
  useEffect(()=>{if(!signedIn||sessionStorage.getItem("sp_auth_mode")==="offline")return;offlineStore.saveSnapshot({products,paymentTypes,customers,settings,company,taxRate,businessDay,promos,categories,productGroups,productGroupMeta:groupMeta}).catch(()=>{});},[signedIn,dbOnline,products,paymentTypes,customers,settings,company,taxRate,businessDay,promos,categories,productGroups,groupMeta]);
 const[lastSale,setLastSale]=useState(null);const saleInFlight=useRef(false);const[saleProcessing,setSaleProcessing]=useState(false);
 const[showCashInOutModal,setShowCashInOutModal]=useState(false);
 const[posOrderMeta,setPosOrderMeta]=useState({name:"",comment:"",serviceType:"Dine In",table:""});
 // The sale in progress lives in memory, so keep a copy per outlet and user to survive a reload or browser crash.
 const posDraftKey=signedIn&&activeUser?`${POS_DRAFT_PREFIX}${activeOutletId()}_${activeUser.id||activeUser.username||"user"}`:"";
 const[posDraftLoaded,setPosDraftLoaded]=useState("");
 useEffect(()=>{if(!cart.length&&posOrderMeta.quotationId)setPosOrderMeta(({quotationId,quotationNo,quotedTotal,quotationDeposit,quotationPayments,openPayment,...rest})=>rest)},[cart.length,posOrderMeta.quotationId]);
 useEffect(()=>{if(!posDraftKey||posDraftLoaded===posDraftKey)return;let draft=null;try{draft=JSON.parse(localStorage.getItem(posDraftKey)||"null")}catch{}
  const usable=Array.isArray(draft?.cart)&&draft.cart.length&&Date.now()-Number(draft.savedAt||0)<POS_DRAFT_MAX_AGE;
  if(draft&&!usable){try{localStorage.removeItem(posDraftKey)}catch{}}
  setCart(usable?draft.cart:[]);setDiscount(usable?Number(draft.discount)||0:0);setDiscountFixed(usable?Number(draft.discountFixed)||0:0);setCustomer(usable&&draft.customer!=null&&(!customers.length||customers.some(c=>c.id===draft.customer))?draft.customer:WALK_IN_CUSTOMER);setPosOrderMeta(usable&&draft.meta?draft.meta:{name:"",comment:"",serviceType:"Dine In",table:""});
  setPosDraftLoaded(posDraftKey)},[posDraftKey]);
 useEffect(()=>{if(!posDraftKey||posDraftLoaded!==posDraftKey)return;try{if(cart.length)localStorage.setItem(posDraftKey,JSON.stringify(stripCachedImages({savedAt:Date.now(),cart,customer,discount,discountFixed,meta:posOrderMeta})));else localStorage.removeItem(posDraftKey)}catch(e){console.warn("POS draft could not be saved",e?.message||e)}},[posDraftKey,posDraftLoaded,cart,customer,discount,discountFixed,posOrderMeta]);
 const[customerDisplayTerminal,setCustomerDisplayTerminal]=useState(()=>deepMerge(customerDisplayDefaults(),load("customerDisplayTerminal",{})));
 const[priceTagSettings,setPriceTagSettings]=useState(()=>load("priceTagSettings",{}));
 const publishCustomerDisplay=useCallback(async(state)=>{const t=deepMerge(customerDisplayDefaults(),customerDisplayTerminal||{});if(t.enabled===false||!t.displayId)return;let lastError=null;for(let attempt=0;attempt<3;attempt++){try{await customerDisplayRequest("/customer-display.php?action=state",{method:"POST",body:JSON.stringify({display_code:t.displayId,terminal_id:t.terminalId,terminal_name:t.terminalName,terminal_type:t.terminalType,outlet_id:activeOutletId()||t.outletId,state})});return true}catch(e){lastError=e;if(attempt<2)await new Promise(r=>setTimeout(r,350));}}console.warn("Customer Display update failed",lastError?.message||lastError);if(!isNetworkFailure(lastError))setNotice("Customer Display update failed: "+String(lastError?.message||lastError||"Unknown error"));return false},[customerDisplayTerminal]);


 useEffect(()=>{if(!notice)return;const ms=Math.max(1,Number(settings.general.messageDuration||5))*1000;const t=setTimeout(()=>setNotice(""),ms);return()=>clearTimeout(t)},[notice,settings.general.messageDuration]);
 // CRUD database failures are handled by the action dialog at the operation site.
 // Do not show a second global/top notification for the same Save/Edit/Delete action.
 useEffect(()=>()=>{},[]);
 useEffect(()=>{if(!signedIn)return;const key="sp_startup_settings_checked";if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,"1");let next={...businessDay};let changed=false;if(settings.general.selectBusinessDay){const answer=window.prompt("Select business day (YYYY-MM-DD)",businessDay.date||localDate());if(answer&&/^\d{4}-\d{2}-\d{2}$/.test(answer)){next.date=answer;changed=true}}if(settings.general.showCashIn){const answer=window.prompt("Starting cash",String(businessDay.openingCash||0));if(answer!==null&&!Number.isNaN(Number(answer))){next.openingCash=Math.max(0,Number(answer));changed=true}}if(changed){persist("businessDay",next,setBusinessDay)}},[signedIn]);
 useEffect(()=>{let alive=true;const enabled=!!settings?.hardware?.agentEnabled;if(!enabled){setAgentHeaderStatus({connected:false});return()=>{alive=false}};const check=async()=>{const base=String(settings?.hardware?.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");try{const r=await fetch(base+"/status",{cache:"no-store",headers:agentHeaders()});if(!r.ok)throw Error();const x=await r.json();if(alive)setAgentHeaderStatus(x?.connected?x:{...x,connected:false});}catch{if(alive)setAgentHeaderStatus({connected:false});}};check();const id=setInterval(check,5000);return()=>{alive=false;clearInterval(id)}},[settings?.hardware?.agentEnabled,settings?.hardware?.agentUrl]);
 const activeSales=sales.filter(x=>!x.voided&&!x.refunded);
 const today=activeSales.reduce((a,x)=>a+x.total,0);
 const lowStock=products.filter(p=>p.stock<=p.reorder).length;
 const filtered=useMemo(()=>{const mode=posSearchMode||"All";const list=products.filter(p=>p.active!==false).filter(p=>{const text=mode==="Barcode"?((p.barcode||"")+" "+(Array.isArray(p.barcodes)?p.barcodes.join(" "):"")):mode==="Code"?(p.code||""):mode==="Name"?(p.name||""):[p.name,p.code,p.barcode,Array.isArray(p.barcodes)?p.barcodes.join(" "):"",p.group,p.category].join(" ");const cat=!q||posCategory==="All Categories"||((p.category||p.group||"")===posCategory);return cat&&text.toLowerCase().includes(q.toLowerCase())});return [...list].sort((a,b)=>{const ar=Number(a.rank||0),br=Number(b.rank||0);if(ar!==br)return ar-br;return settings.products.sorting==="Code"?String(a.code||"").localeCompare(String(b.code||""),undefined,{numeric:true}):String(a.name||"").localeCompare(String(b.name||""))})},[products,q,posCategory,posSearchMode,settings.order.defaultSearch,settings.products.sorting]);
 const emailReceipt=async(sale)=>{
  const c=customers.find(x=>String(x.id)===String(sale.customerId));const to=c?.email&&c.email!=="-"?String(c.email).trim():"";
  if(!to){setMessageBox({title:"Email",message:"Customer email is missing. Please add a valid customer email before sending.",type:"warning"});return}
  const e=settings?.email||{};
  if(!String(e.host||"").trim()||!Number(e.port)||!String(e.emailAddress||"").trim()||!e.passwordConfigured){
   setMessageBox({title:"Email Settings",message:"Email settings are not configured correctly. Please check Settings > Email: Host, Port, Email address and Password.",type:"warning"});return;
  }
  const subjectTemplate=e.subject||"Receipt attached - {receipt}";
  const subject=String(subjectTemplate).replaceAll("{receipt}",sale.no).replaceAll("{date}",formatInvoiceDate(sale.date)).replaceAll("{total}",money(sale.total));
  const defaultBody=`Dear ${c?.name||"Customer"},<br><br>Please find your invoice details below.<br><b>Invoice:</b> ${escapeHtml(sale.no)}<br><b>Date:</b> ${escapeHtml(formatInvoiceDate(sale.date))}<br><b>Total:</b> ${escapeHtml(money(sale.total))}<br><b>Payment:</b> ${escapeHtml(sale.payment||"Cash")}<br><br>Thank you,<br>${escapeHtml(company?.name||"Shining Pearl Tinted")}`;
  const bodyTemplate=e.message||defaultBody;
  const body=String(bodyTemplate).replaceAll("{receipt}",escapeHtml(sale.no)).replaceAll("{date}",escapeHtml(formatInvoiceDate(sale.date))).replaceAll("{total}",escapeHtml(money(sale.total))).replace(/\n/g,"<br>");
  try{
   const url=centralSalesApi().replace(/sales\.php$/, "email.php");
   const r=await fetch(url,{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),sale_id:sale.dbId||sale.id,subject,body,invoiceHtml:`<!doctype html><html><head><meta charset="utf-8"><style>${invoiceCss.replace("__INVOICE_PAPER__",defaultDocumentPaper(settings))}</style></head><body>${buildInvoiceHtml(sale,company,customers,settings)}</body></html>`})});
   const data=await r.json().catch(()=>({}));
   if(!r.ok||!data.ok)throw new Error(data.error||"Email sending failed.");
   setNotice("Email sent successfully to "+to+".");
  }catch(err){setMessageBox({title:"Email Sending Failed",message:"Unable to send email. Please check Settings > Email and make sure the SMTP details are correct.\n\n"+String(err?.message||err),type:"error"});}
 };

 const subtotal=cart.reduce((a,x)=>a+x.price*x.qty,0);
 const customerForTotals=customers.find(c=>String(c.id)===String(customer));
 const customerDiscountPct=Math.min(100,Math.max(0,Number(customerForTotals?.discount||0)));
 const customerDiscount=Math.min(subtotal,subtotal*customerDiscountPct/100);
 const afterCustomer=Math.max(0,subtotal-customerDiscount);
 const itemDiscount=cart.reduce((a,i)=>a+lineDiscountAmount(i),0);
 const manualDiscount=Math.min(afterCustomer,itemDiscount+Number(discountFixed||0)+Math.max(0,afterCustomer-itemDiscount)*Number(discount||0)/100);
 const totalDiscount=Math.min(subtotal,customerDiscount+manualDiscount);
 const taxRateValue=customerForTotals?.taxExempt?0:Math.max(0,Number(taxRate||0));
 let taxable=0,tax=0,grand=0;
 if(settings.products.taxInclusive){
   const grossAfterCustomer=Math.max(0,subtotal-customerDiscount);
   if((settings.products.discountRule||"After tax")==="Before tax"){
     const grossAfterDiscount=Math.max(0,grossAfterCustomer-manualDiscount);
     tax=grossAfterDiscount*(taxRateValue/(100+taxRateValue||100));
     taxable=Math.max(0,grossAfterDiscount-tax);
     grand=grossAfterDiscount;
   }else{
     const taxBeforeDiscount=grossAfterCustomer*(taxRateValue/(100+taxRateValue||100));
     tax=Math.max(0,taxBeforeDiscount-manualDiscount*(taxRateValue/(100+taxRateValue||100)));
     taxable=Math.max(0,grossAfterCustomer-manualDiscount-tax);
     grand=Math.max(0,grossAfterCustomer-manualDiscount);
   }
 }else if((settings.products.discountRule||"After tax")==="Before tax"){
   taxable=Math.max(0,subtotal-totalDiscount);
   tax=taxable*taxRateValue/100;
   grand=taxable+tax;
 }else{
   taxable=Math.max(0,subtotal-customerDiscount);
   tax=taxable*taxRateValue/100;
   grand=Math.max(0,taxable+tax-manualDiscount);
 }
 const disc=totalDiscount;
 const customerDisplayState={state:cart.length?"CART":"IDLE",items:cart,subtotal,discount:disc,tax,total:grand,deposit:Number(posOrderMeta?.quotationDeposit||0),paymentAmount:0,change:0,currency:"RM",companyName:company?.name||"Shining Pearl Tinted",displayName:customerDisplayTerminal?.displayName||customerDisplayTerminal?.displayId||"Customer Display"};
 useEffect(()=>{if(!signedIn||customerDisplayTerminal?.enabled===false||!customerDisplayTerminal?.displayId)return; if(cart.length){publishCustomerDisplay(customerDisplayState);return;} let hold=false;try{hold=Number(sessionStorage.getItem("sp_customer_display_payment_hold")||0)>Date.now()}catch{} if(hold)return; publishCustomerDisplay({state:"IDLE",items:[],subtotal:0,discount:0,tax:0,total:0,paymentAmount:0,change:0,currency:"RM",companyName:company?.name||"Shining Pearl Tinted",displayName:customerDisplayTerminal?.displayName||customerDisplayTerminal?.displayId||"Customer Display"});},[signedIn,cart,subtotal,disc,tax,grand,customerDisplayTerminal?.enabled,customerDisplayTerminal?.displayId]);

 const[displayIdleImage,setDisplayIdleImage]=useState("");
 useEffect(()=>{const t=customerDisplayTerminal||{};if(!signedIn||t.enabled===false||!t.displayId||!t.displayKey){setDisplayIdleImage("");return}let alive=true;const load=()=>customerDisplayRequest(`/customer-display.php?action=state&display=${encodeURIComponent(t.displayId)}&key=${encodeURIComponent(t.displayKey)}`).then(r=>{if(alive)setDisplayIdleImage(String(r?.data?.imageData||""))}).catch(()=>{});load();const id=setInterval(load,10*60*1000);window.addEventListener("sp-display-image-updated",load);return()=>{alive=false;clearInterval(id);window.removeEventListener("sp-display-image-updated",load)}},[signedIn,customerDisplayTerminal?.enabled,customerDisplayTerminal?.displayId,customerDisplayTerminal?.displayKey]);
 const persist=(key,val,setter)=>{save(key,val);setter(val)};
 useEffect(()=>{
  if(!signedIn)return;
  let alive=true;
  const pageKeys={
   "POS / Sales":["paymentTypes","promos","orders"],"Dashboard":["sales","stockHistory"],
   "Products":[],"Inventory":["stockHistory"],"Customers":["sales"],
   "Purchases":["purchases","suppliers","paymentTypes"],"Documents":["suppliers"],"Quotation":["paymentTypes"],"Invoice":["paymentTypes"],
   "Payments":["sales","paymentTypes"],"Payment Types":[],"Refund / Void":["sales"],
   "Discount / Promotion":["promos"],"Cash In / Out":["cashMovements"],"Credit payments":["sales","paymentTypes"],
   "Reports":["sales","purchases","suppliers","paymentTypes"],"End of day":["sales","orders","cashMovements","paymentTypes"],
   "X / Z Report":["sales","paymentTypes"],"Named Order / Takeaway":["orders"]
  };
  const targets={sales:setSales,purchases:setPurchases,orders:setOrders,cashMovements:setCashMovements,stockHistory:setStockHistory,paymentTypes:setPaymentTypes,promos:setPromos,suppliers:setSuppliers};
  const pageKey=page.startsWith("Documents:Purchase")?"Purchases":page;
  const keys=[...new Set(pageKeys[pageKey]||[])];
  const syncTransactionalState=async()=>{
   for(const key of keys){if(!alive)break;const setter=targets[key];if(!setter)continue;try{const value=await centralRelationalRead(key);if(Array.isArray(value)){cacheSet(key,value);setter(value)}}catch(e){console.warn("Relational database refresh failed",key,e?.message||e)}}
   if(page==="X / Z Report"||page==="Reports")try{const reports=await centralRelationalRead("zReports");if(alive&&Array.isArray(reports))cacheSet("zReports",reports)}catch(e){console.warn("Relational database refresh failed","zReports",e?.message||e)}
  };
  syncTransactionalState();
  return()=>{alive=false};
 },[page,signedIn]);
 useEffect(()=>{
  if(!signedIn)return;
  let alive=true;
  const syncMasterData=async()=>{
   try{
    const customerResult=await centralCustomersRequest("list",{outlet_id:activeOutletId()});
    if(alive){const rows=Array.isArray(customerResult?.customers)?customerResult.customers.map(centralCustomerToApp).filter(Boolean):[];cacheSet("customers",rows);setCustomers(rows)}
   }catch(e){console.warn("Customer database refresh failed",e?.message||e)}
   try{
    const catalog=await centralProductsRequest("catalog",{outlet_id:activeOutletId()});
    const remoteCats=Array.isArray(catalog?.categories)?catalog.categories.map(x=>String(x.category_name||"").trim()).filter(Boolean):[];
    const remoteGroups=Array.isArray(catalog?.groups)?catalog.groups.map(x=>String(x.group_name||"").trim()).filter(Boolean):[];
    if(alive){cacheSet("categories",remoteCats);setCategories(remoteCats);cacheSet("productGroups",remoteGroups);setProductGroups(remoteGroups)}
    const groupMeta={};const groupCats={};
    for(const g of Array.isArray(catalog?.groups)?catalog.groups:[]){const n=String(g.group_name||"").trim();if(!n)continue;groupMeta[n]={parent:String(g.parent_name||g.parent||"").trim(),image:String(g.image_url||g.image||"").trim(),rank:Number(g.sort_order||g.rank||0),category:String(g.category_name||"").trim()};if(groupMeta[n].category)groupCats[n]=groupMeta[n].category}
    if(alive){cacheSet("productGroupMeta",groupMeta);cacheSet("productGroupCategories",groupCats);setGroupMeta(groupMeta)}
    const productResult=await centralProductsRequest("list",{outlet_id:activeOutletId()});
    const rows=Array.isArray(productResult?.products)?productResult.products.map(centralProductToApp).filter(Boolean):[];
    if(alive){cacheSet("products",rows);setProducts(rows)}
   }catch(e){console.warn("Product database refresh failed",e?.message||e)}
   try{
    const stateResult=await centralRequest("all",{outlet_id:activeOutletId()});
    for(const [key,value] of Object.entries(stateResult?.data||{})){if(!CENTRAL_STATE_EXCLUDE.has(key))cacheSet(key,value)}
   }catch(e){console.warn("Central state database refresh failed",e?.message||e)}
  };
  syncMasterData();
  return()=>{alive=false};
 },[signedIn]);
 useEffect(()=>{
  if(!signedIn){setDisplaySettingsReady(false);return;}
  setDisplaySettingsReady(false);
  let alive=true;
  const syncSettings=async()=>{
   try{
    const result=await centralSettingsRequest("all",{outlet_id:activeOutletId()});
    if(!alive)return;
    const merged=deepMerge(defaultSettings,result?.settings||{});
    if(result?.email&&typeof result.email==="object")merged.email=deepMerge(defaultSettings.email,result.email);
    if(result?.hardware&&typeof result.hardware==="object"){
     const localAgent=result.hardware.LOCAL_AGENT||{};const cash=result.hardware.CASH_DRAWER||{};const display=result.hardware.CUSTOMER_DISPLAY||{};
     merged.hardware=deepMerge(merged.hardware,{agentEnabled:localAgent.enabled===true,agentUrl:localAgent.address||merged.hardware.agentUrl,cashDrawerEnabled:cash.enabled===true,cashDrawerPrinter:cash.address||merged.hardware.cashDrawerPrinter,customerDisplayEnabled:display.enabled===true,customerDisplayMode:display.connectionType||merged.hardware.customerDisplayMode,customerDisplayPort:display.port||display.address||merged.hardware.customerDisplayPort});
    }
    if(result?.database&&typeof result.database==="object")merged.database=deepMerge(defaultSettings.database,result.database);
    const upgraded=upgradePosLayout(merged);if(upgraded.changed&&isPermissionAllowed(activeUser,"manageSettings"))save("settings",upgraded.settings).catch(()=>{});
    setSettings(upgraded.settings);cacheSet("settings",upgraded.settings);setDisplaySettingsReady(true);
    const companyResult=result?.company&&typeof result.company==="object"?result.company:{name:"Shining Pearl Tinted",country:"Malaysia",currencyCode:"MYR",currencySymbol:"RM"};
    setCompany(companyResult);cacheSet("company",companyResult);
    const day=result?.businessDay&&typeof result.businessDay==="object"?result.businessDay:{open:true,openingCash:0,date:localDate()};
    setBusinessDay(day);cacheSet("businessDay",day);
    const tax=Number(result?.taxRate||0);setTaxRate(tax);cacheSet("taxRate",tax);
    const display=deepMerge(customerDisplayDefaults(),result?.customerDisplayTerminal&&typeof result.customerDisplayTerminal==="object"?result.customerDisplayTerminal:{});
    setCustomerDisplayTerminal(display);cacheSet("customerDisplayTerminal",display);
    const tags=result?.priceTagSettings&&typeof result.priceTagSettings==="object"?result.priceTagSettings:{};setPriceTagSettings(tags);cacheSet("priceTagSettings",tags);
    if(result?.posSearchMode)setPosSearchMode(String(result.posSearchMode)==="All fields"?"All":String(result.posSearchMode));
   }catch(e){console.warn("Settings database refresh failed",e?.message||e)}
   try{
    const result=await centralUsersRequest("list",{outlet_id:activeOutletId()});
    if(alive){const rows=Array.isArray(result?.users)?result.users:[];setUsers(rows);cacheSet("users",rows)}
   }catch(e){if(alive)setUsers([]);console.warn("User database refresh failed",e?.message||e)}
  };
  syncSettings();
  return()=>{alive=false};
 },[signedIn]);

 useEffect(()=>{
  const cd=settings.customerDisplay||{};
  displayAutoOpen.current.start({session:signedIn?sessionStorage.getItem("sp_api_token"):"",ready:displaySettingsReady,settings,payload:{mode:"secondary",line1:cd.topLine||"WELCOME!",line2:cd.bottomLine||"",chars:Number(cd.characters||20),companyName:company?.name||"Shining Pearl Tinted",logo:company?.loginLogo||company?.logo||"",items:cart.map(i=>({name:i.name,qty:Number(i.qty||1),price:Number(i.price||0)})),total:Number(grand||0),currency:"RM",state:cart.length?"CART":"IDLE"}});
 },[signedIn,displaySettingsReady,settings.customerDisplay?.secondaryMonitor,settings.customerDisplay?.autoOpenOnLogin,settings.hardware?.agentUrl,company?.name,company?.logo]);
 const nextDocumentCounter=async()=>centralNextDocumentCounter("Order");
 const formatDocumentNumber=(type="Order",counterOverride)=>{
   const current=Math.max(0,Number(counterOverride||0));
   const d=settings?.documents||{};
   const pattern=d.overrides?.[type]||d.numberFormat||"%YEAR%-%TYPE%-%COUNTER%";
   return String(pattern).replaceAll("%YEAR%",String(new Date().getFullYear())).replaceAll("%TYPE%",type).replaceAll("%COUNTER%",String(current).padStart(6,"0"));
 };
 
 
 useEffect(()=>{if(signedIn)save("posSearchMode",posSearchMode)},[posSearchMode,signedIn]);
 useEffect(()=>{const def=settings.order.defaultSearch||"Name";const mode=def==="All fields"?"All":def;if(["All","Barcode","Code","Name"].includes(mode))setPosSearchMode(mode)},[settings.order.defaultSearch]);
 useEffect(()=>{if(!signedIn||activeUser?.role!=="Administrator"||!settings.database.backupOnClose)return;const run=()=>{try{const base=centralReportsApi().replace(/\/reports\.php$/i,"");const url=base+"/database.php?action=backup&outlet_id="+encodeURIComponent(activeOutletId());fetch(url,{method:"POST",keepalive:true,cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),store:true,prune_days:(settings.database.deleteOldBackups?Math.max(1,Number(settings.database.deleteAfterDays||30)):36500)})}).catch(e=>console.warn("SQL backup on close failed",e?.message||e));}catch(e){console.warn("SQL backup on close failed",e?.message||e)}};window.addEventListener("pagehide",run);return()=>window.removeEventListener("pagehide",run)},[signedIn,activeUser?.role,settings.database.backupOnClose,settings.database.deleteOldBackups,settings.database.deleteAfterDays]);
 useEffect(()=>{if(!signedIn||activeUser?.role!=="Administrator"||!settings.database.autoBackup)return;const every=Math.max(1,Number(settings.database.backupEveryHours||24))*3600000;const run=()=>{centralDatabaseRequest("backup",{outlet_id:activeOutletId(),store:true,prune_days:(settings.database.deleteOldBackups?Math.max(1,Number(settings.database.deleteAfterDays||30)):36500)}).then(()=>{const stamp=new Date().toISOString();setSettings(prev=>{const next={...prev,database:{...prev.database,lastBackup:stamp}};save("settings",next).catch(()=>{});return next;});}).catch(e=>console.warn("Automatic SQL backup failed",e?.message||e));};if(settings.database.backupOnStart)run();const timer=setInterval(run,every);return()=>clearInterval(timer)},[signedIn,activeUser?.role,settings.database.autoBackup,settings.database.backupEveryHours,settings.database.backupOnStart,settings.database.deleteOldBackups,settings.database.deleteAfterDays]);
 const recordStockHistory=(entries)=>{if(!entries.length)return;const next=[...entries,...stockHistory].slice(0,2000);persist("stockHistory",next,setStockHistory)};
 const promotionPrice=(p,qty=1)=>{
  const now=new Date();
  const day=now.getDay();
  const active=promos.filter(pr=>{
   if(pr.active===false)return false;
   if(pr.startDate&&new Date(pr.startDate+"T00:00:00")>now)return false;
   if(pr.endDate&&new Date(pr.endDate+"T23:59:59")<now)return false;
   if(Array.isArray(pr.daysOfWeek)&&pr.daysOfWeek.length&&!pr.daysOfWeek.includes(day))return false;
   return (pr.items||[]).some(i=>i.productId===p.id);
  });
  let price=Number(p.price||0);
  active.forEach(pr=>{const it=(pr.items||[]).find(i=>i.productId===p.id);if(!it)return;const required=Number(it.quantity||0);if(it.conditional&&required>0&&qty<required)return;price=it.priceType==="fixed"?Number(it.value||0):Math.max(0,price-(price*Number(it.value||0)/100));});
  return price;
 };
 const add=(p,quantityOverride,manualPriceOverride)=>{if(p?.active===false){setNotice("This product is inactive and cannot be sold.");return false}if(!settings.products.allowNegativePrice&&Number(p.price||0)<0){setNotice("Negative price is not allowed for "+p.name+".");return false}const service=Boolean(p.isService||p.service||p.serviceItem);if(settings.order.preventSaleBelowCost&&!service&&Number(p.price||0)<Number(p.cost||0)){setNotice("Sale below cost price is prevented for "+p.name+".");return false}const existing=settings.order.separateRow?null:cart.find(x=>x.id===p.id);const productDefaultQuantity=p.defaultQuantity===false?1:Math.max(1,Number(settings.order.defaultQuantity||1));const step=Math.max(1,Number(quantityOverride||productDefaultQuantity));const nextQty=(existing?.qty||0)+step;if(settings.order.preventNegativeInventory&&!service&&nextQty>Number(p.stock||0)){setNotice("Insufficient stock for "+p.name+".");return false}const hasManualPrice=manualPriceOverride!==undefined&&manualPriceOverride!==null&&Number.isFinite(Number(manualPriceOverride));const forcedPrice=hasManualPrice?Number(manualPriceOverride):null;setCart(c=>{const old=settings.order.separateRow?null:c.find(x=>x.id===p.id);const qty=(old?.qty||0)+step;const price=hasManualPrice?forcedPrice:(old?.manualPrice?old.price:promotionPrice(p,qty));const line=old?{...old,qty,price,isService:service,manualPrice:hasManualPrice?true:old.manualPrice}:{...p,id:p.id,productId:p.id,lineId:settings.order.separateRow?uid():p.id,qty,originalPrice:p.price,price,isService:service,manualPrice:hasManualPrice};return old?c.map(x=>x.id===p.id?line:x):[...c,line]});return true;};
 const changeQty=(key,d)=>{setCart(c=>c.flatMap(x=>{if((x.lineId||x.id)!==key)return [x];const qty=x.qty+d;if(qty<=0)return [];const base=products.find(p=>p.id===x.productId||p.id===x.id)||x;const service=Boolean(base.isService||base.service||base.serviceItem);const price=x.manualPrice?x.price:promotionPrice(base,qty);return [{...x,qty,price,originalPrice:base.price,isService:service}]}));};
 const updateLinePrice=(key,value)=>{const n=Number(value);if(!Number.isFinite(n)||n<0){setNotice("Enter a valid sale price.");return false}setCart(c=>c.map(x=>(x.lineId||x.id)===key?{...x,price:n,manualPrice:true}:x));return true};

 const completeSale=async(paymentInfo={})=>{
  if(saleInFlight.current){setNotice("Payment is still processing. Please wait.");return false;}
  saleInFlight.current=true;setSaleProcessing(true);
  try{return await completeSaleOnce(paymentInfo)}finally{saleInFlight.current=false;setSaleProcessing(false)}
 };
 const completeSaleOnce=async(paymentInfo={})=>{
  if(!cart.length){setNotice("The cart is empty.");return false;}
  // Always resolve payment types from the CURRENT outlet before creating the sale.
  // This prevents a stale SP01 payment id/name from being submitted after switching to SP02.
  let runtimePaymentTypes=Array.isArray(paymentTypes)?paymentTypes:[];
  try{
    const fresh=await centralRelationalRead("paymentTypes");
    if(Array.isArray(fresh)&&fresh.length)runtimePaymentTypes=fresh;
  }catch{}
  const enabledRuntime=runtimePaymentTypes.filter(x=>x&&x.enabled!==false);
  const primaryName=paymentInfo.payment||payment;
  const primary=runtimePaymentTypes.find(x=>String(x.name)===String(primaryName)&&x.enabled!==false)
    ||enabledRuntime[0]
    ||runtimePaymentTypes[0]
    ||paymentTypes.find(x=>x.name===primaryName)
    ||paymentTypes.find(x=>x.enabled)
    ||paymentTypes[0];
  if(primary?.name&&String(primary.name)!==String(payment))setPayment(String(primary.name));
  if(primary?.customerRequired&&isWalkInCustomer(customers,customer))return setNotice("Please select a customer for this payment type.");
  const paidAmount=Number(paymentInfo.paidAmount??(primary?.markPaid?grand:0));
  const rawPayments=(paymentInfo.payments&&paymentInfo.payments.length)?paymentInfo.payments.map(x=>({...x,amount:Number(x.amount||0)})):[{paymentTypeId:primary?.id,payment:primary?.name||primaryName,amount:paidAmount,paid:Boolean(primary?.markPaid)}];
  const collectedPayments=rawPayments.map(x=>{
    const match=runtimePaymentTypes.find(t=>t&&Number(t.id)===Number(x.paymentTypeId)&&t.enabled!==false)
      ||runtimePaymentTypes.find(t=>t&&String(t.name)===String(x.payment||x.paymentTypeName||"" )&&t.enabled!==false)
      ||runtimePaymentTypes.find(t=>t&&String(t.code||"")===String(x.paymentCode||"")&&t.enabled!==false);
    return match?{...x,paymentTypeId:Number(match.id),payment:match.name,paid:Boolean(match.markPaid)}:{...x,paymentTypeId:null};
  });
  const depositLines=(posOrderMeta.quotationPayments||[]).map(x=>({paymentTypeId:x.paymentTypeId,payment:x.payment,amount:Number(x.amount||0),paid:true,isDeposit:true,referenceNo:`Deposit ${posOrderMeta.quotationNo||""}`,paidAt:x.paidAt}));
  const payments=depositLines.length?[...depositLines,...collectedPayments.filter(x=>Number(x.amount||0)>0)]:collectedPayments;
  const totalPaymentAmount=payments.reduce((sum,x)=>sum+Number(x.amount||0),0);
  const allPaid=payments.every(x=>{const pt=runtimePaymentTypes.find(t=>Number(t.id)===Number(x.paymentTypeId));return pt?.markPaid!==false;})&&totalPaymentAmount+0.005>=grand;
  const customerObj=customers.find(c=>c.id===customer);
  const dueDays=Number(customerObj?.dueDatePeriod>0?customerObj.dueDatePeriod:settings.order.defaultDueDate||0);
  const dueDate=new Date(Date.now()+dueDays*86400000).toISOString();
  // Generate the sale number on the SQL server during the relational sync.
  // Do not call document-counter.php directly from the browser here; the deployed
  // API may be hosted on another origin and older deployments can reject CORS
  // preflight, which previously made every payment appear to do nothing.
  let sale={id:uid(),no:"Auto generated",invoiceNo:"Auto generated",orderNumber:"",date:new Date().toISOString(),dueDate,customerId:customer,items:cart.map(i=>{const d=Math.round(lineDiscountAmount(i)*100)/100;return d>0?{...i,lineDiscount:d}:i}),subtotal,discount:disc,tax,total:grand,payment:payments.length>1?"Split payment":(primary?.name||primaryName),paymentTypeId:primary?.id,paid:allPaid,paymentStatus:allPaid?"PAID":"UNPAID",status:"COMPLETED",paymentAmount:totalPaymentAmount,change:Math.max(0,totalPaymentAmount-grand),payments,voided:false,refunded:false,note:String(paymentInfo.note??posOrderMeta.comment??""),internalNote:String(paymentInfo.internalNote??""),orderName:String(paymentInfo.orderName??posOrderMeta.name??""),serviceType:String(paymentInfo.serviceType??posOrderMeta.serviceType??""),table:String(paymentInfo.table??posOrderMeta.table??""),receiptAllowed:paymentInfo.printReceipt!==false,...(posOrderMeta.quotationId?{quotationId:Number(posOrderMeta.quotationId),quotationNo:posOrderMeta.quotationNo}:{})};
  const pendingKey="sp_pending_checkout_"+activeOutletId();let pending=null;try{pending=JSON.parse(localStorage.getItem(pendingKey)||"null")}catch{};
  const signature=x=>JSON.stringify({items:x.items.map(i=>({id:i.id,qty:i.qty,price:i.price})),total:x.total,customerId:x.customerId,payments:x.payments.map(p=>({payment:p.payment,amount:p.amount}))});
  if(pending){if(signature(pending)!==signature(sale)){setNotice("A previous checkout has an uncertain response. Restore that cart and retry to confirm its result before a new checkout.");return false;}sale=pending;}
  const ns=[...sales,sale];
  const np=products.map(p=>{const i=cart.find(x=>x.id===p.id);return i?{...p,stock:Math.max(0,p.stock-i.qty)}:p});
  const lowStockItems=cart.map(i=>{const product=products.find(p=>p.id===i.id);const before=Number(product?.stock||0);const after=Math.max(0,before-Number(i.qty||0));const warningEnabled=product?.lowStockWarning!==false;const warningQty=Math.max(0,Number(product?.lowStockWarningQuantity??product?.reorder??0));return {product,before,after,warningEnabled,warningQty}}).filter(x=>x.product&&x.warningEnabled&&x.warningQty>0&&x.before>=x.warningQty&&x.after<x.warningQty);
  const notifiedIds=(()=>{try{return JSON.parse(sessionStorage.getItem("sp_low_stock_notified")||"[]")}catch{return[]}})();
  const freshLowStockItems=lowStockItems.filter(x=>!notifiedIds.includes(x.product.id));
  if(freshLowStockItems.length){try{sessionStorage.setItem("sp_low_stock_notified",JSON.stringify([...new Set([...notifiedIds,...freshLowStockItems.map(x=>x.product.id)])]))}catch{};setLowStockAlert(freshLowStockItems.map(x=>x.product))}
  let syncedSale=sale;
  try{
   if(sessionStorage.getItem("sp_auth_mode")==="offline"){if(!activeOfflineGrant||activeOfflineExpiry<=Date.now())throw new Error("Offline access expired. Connect to the database and sign in again.");await offlineStore.enqueueSale(sale,{enforceQuota:Boolean(settings?.order?.preventNegativeInventory)});try{localStorage.removeItem(pendingKey);localStorage.removeItem(posDraftKey)}catch{};syncedSale={...sale,offlinePending:true};const offlineSales=ns.map(x=>String(x.id)===String(sale.id)?syncedSale:x);cacheSetJSON("sales",JSON.stringify(offlineSales));setSales(offlineSales);setOfflinePendingCount(await offlineStore.pendingCount());}
   else {
   // Force the current outlet catalog/payment types to be current before committing a sale.
   // This prevents a stale SP01 product/payment ID from being submitted after switching to SP02.
   const [freshProducts,freshPaymentTypes]=await Promise.all([
     centralProductsRequest("list",{outlet_id:activeOutletId()}),
     centralRelationalRead("paymentTypes")
   ]);
   const remoteProducts=(freshProducts?.products||[]).map(centralProductToApp).filter(Boolean);
   if(remoteProducts.length){
     const byCode=new Map(remoteProducts.filter(p=>p.code).map(p=>[String(p.code),p]));
     const byBarcode=new Map(remoteProducts.filter(p=>p.barcode).map(p=>[String(p.barcode),p]));
     const byName=new Map(remoteProducts.filter(p=>p.name).map(p=>[String(p.name).trim().toLowerCase(),p]));
     sale.items=(sale.items||[]).map(it=>{
       const match=byCode.get(String(it.code||it.productCode||it.sku||""))||byBarcode.get(String(it.barcode||""))||byName.get(String(it.name||it.productName||"").trim().toLowerCase());
       return match?{...it,id:match.id,productId:match.id,productDbId:match.id}:it;
     });
     setProducts(remoteProducts);
     cacheSetJSON("products",JSON.stringify(remoteProducts));
   }
   if(Array.isArray(freshPaymentTypes)&&freshPaymentTypes.length){
     setPaymentTypes(freshPaymentTypes);
     cacheSetJSON("paymentTypes",JSON.stringify(freshPaymentTypes));
   }
   localStorage.setItem(pendingKey,JSON.stringify(sale));
   const syncResult=await centralSalesSave(sale);
   try{localStorage.removeItem(pendingKey);localStorage.removeItem(posDraftKey);}catch{}
   if(syncResult?.sale_no){
     syncedSale={...(syncResult.sale||sale),no:String(syncResult.sale_no),invoiceNo:String(syncResult.sale_no),dbId:Number(syncResult.sale_id)||null,orderNumber:sale.orderNumber||""};
   }
   const finalSales=ns.map(x=>String(x.id)===String(sale.id)?syncedSale:x);
   try{cacheSetJSON("sales",JSON.stringify(finalSales));}catch(cacheError){console.warn("Sale committed; browser cache unavailable",cacheError);} 
   setSales(finalSales);
   }
  }catch(e){if(activeOfflineGrant&&activeOfflineExpiry>Date.now()&&isNetworkFailure(e)){try{await offlineStore.enqueueSale(sale,{enforceQuota:Boolean(settings?.order?.preventNegativeInventory)});try{localStorage.removeItem(pendingKey);localStorage.removeItem(posDraftKey)}catch{};syncedSale={...sale,offlinePending:true};const offlineSales=ns.map(x=>String(x.id)===String(sale.id)?syncedSale:x);cacheSetJSON("sales",JSON.stringify(offlineSales));setSales(offlineSales);setOfflinePendingCount(await offlineStore.pendingCount());}catch(queueError){setNotice(queueError?.message||"Offline stock quota is insufficient for this sale.");return false;}}else{
    if(e?.definitiveRejection){try{localStorage.removeItem(pendingKey)}catch{}}
    console.error("Sale database sync failed:", e);
    if(isNetworkFailure(e)){setNotice("No internet connection. Offline sales are not available on this terminal because the offline access has expired. Connect to the internet and sign in again, then retry.");return false;}
    setNotice("Sale could not be completed: "+professionalDatabaseError(e,"the database could not complete the request. Please try again."));
    return false;
  }}
  if(posOrderMeta.openOrderId){const left=orders.filter(o=>String(o.id)!==String(posOrderMeta.openOrderId));save("orders",left).then(()=>setOrders(left)).catch(()=>{})}
  // A committed sale must remain a success even if a post-save cache refresh
  // fails. Refresh failures are non-transactional and must not make the cashier
  // think the sale was rejected after SQL has already committed it.
  if(!syncedSale.offlinePending)try{
    const productResponse=await centralProductsRequest("list",{outlet_id:activeOutletId()});
    const remoteProducts=(productResponse.products||[]).map(centralProductToApp).filter(Boolean);
    if(remoteProducts.length){cacheSetJSON("products",JSON.stringify(remoteProducts));setProducts(remoteProducts);}
  }catch(e){console.warn("Post-sale product refresh failed:",e?.message||e)}
  if(!syncedSale.offlinePending)try{
    const lr=await centralLoyaltyRequest("sync",activeOutletId());
    const syncedCustomers=(lr?.customers||[]).map(centralCustomerToApp).filter(Boolean);
    if(syncedCustomers.length){cacheSetJSON("customers",JSON.stringify(syncedCustomers));setCustomers(syncedCustomers);}
  }catch(e){console.warn("Post-sale loyalty refresh failed:",e?.message||e)}
  // Payment flow: complete the document first, then present
  // the post-payment receipt choices. The payment screen is only closed by
  // finishPayment after this async operation confirms success.
  if(settings.order.showReceiptDialog===false){setLastSale(null);if(paymentInfo.printReceipt!==false)printReceipt(syncedSale)}else setLastSale(syncedSale);
  if(paymentInfo.openCashDrawer===true)setTimeout(()=>cashDrawer(),0);
  publishCustomerDisplay({state:"PAYMENT",paymentTypeId:syncedSale.paymentTypeId||primary?.id,items:syncedSale.items||[],subtotal:syncedSale.subtotal||0,discount:syncedSale.discount||0,tax:syncedSale.tax||0,total:syncedSale.total||0,paymentAmount:syncedSale.paymentAmount||0,change:syncedSale.change||0,currency:"RM",companyName:company?.name||"Shining Pearl Tinted",displayName:customerDisplayTerminal?.displayName||customerDisplayTerminal?.displayId||"Customer Display"});
  try{sessionStorage.setItem("sp_customer_display_payment_hold",String(Date.now()+6000))}catch{}
  setTimeout(()=>{publishCustomerDisplay({state:"IDLE",items:[],subtotal:0,discount:0,tax:0,total:0,paymentAmount:0,change:0,currency:"RM",companyName:company?.name||"Shining Pearl Tinted",displayName:customerDisplayTerminal?.displayName||customerDisplayTerminal?.displayId||"Customer Display"});try{sessionStorage.removeItem("sp_customer_display_payment_hold")}catch{}},6000);
  setCart([]);setDiscount(0);setDiscountFixed(0);setCustomer(WALK_IN_CUSTOMER);setNotice(syncedSale.offlinePending?"Sale saved offline and waiting to sync: "+money(grand):"Sale completed successfully: "+syncedSale.no+" — "+money(grand));setPage("POS / Sales");
  return syncedSale;
 };
 const saveOpenOrder=async({newSale=false,name="",comment="",serviceType="",table=""}={})=>{
  if(!cart.length){if(newSale){setNotice("There is no active sale to save.");}return false;}
  const existing=orders.find(o=>String(o.id)===String(posOrderMeta.openOrderId||""));
  const savedItems=cart.map(i=>({...i,savedQty:Number(i.qty||0)}));
  const order={...(existing||{}),id:existing?.id||uid(),name:String(name||posOrderMeta.name||existing?.name||("Order "+String(uid()).slice(-6))).trim(),number:existing?.number||"",date:existing?.date||new Date().toISOString(),updatedAt:new Date().toISOString(),customerId:customer,items:savedItems,subtotal:Number(subtotal||0),discount:Number(disc||0),discountPercent:Number(discount||0),discountFixed:Number(discountFixed||0),taxRate:Number(taxRate||0),tax:Number(tax||0),total:Number(grand||0),status:"Open",confirmed:true,comment:String(comment||posOrderMeta.comment||""),serviceType:String(serviceType||posOrderMeta.serviceType||""),table:String(table||posOrderMeta.table||"")};
  const next=existing?orders.map(o=>o.id===existing.id?order:o):[...orders,order];
  try{
   await save("orders",next);setOrders(next);
   if(newSale){setCart([]);setDiscount(0);setDiscountFixed(0);setCustomer(WALK_IN_CUSTOMER);setPosOrderMeta({name:"",comment:"",serviceType:"Dine In",table:""});}
   else{setCart(savedItems);setPosOrderMeta(m=>({...m,name:order.name,openOrderId:order.id}));}
   setPage("POS / Sales");setNotice(`Sale "${order.name}" saved.`);return true;
  }catch(e){setNotice("Sale could not be saved because the database could not complete the request.");return false}
 };
 const retrieveOpenOrder=async(orderId)=>{
  const order=orders.find(o=>o.id===orderId);
  if(!order)return false;
  const normalized=(order.items||[]).map(i=>{const qty=Math.max(1,Number(i.qty||1));return {...i,id:i.productId??i.id,productId:i.productId??i.id,lineId:i.lineId??i.id,qty,savedQty:qty,price:Number(i.price??0),originalPrice:Number(i.originalPrice??i.price??0)}});
  if(!normalized.length){setNotice("This open order has no items.");return false;}
  if(cart.length&&!window.confirm("Current sale contains items. Replace it with "+(order.name||"the selected order")+"?"))return false;
  setCart(normalized);setCustomer(order.customerId??WALK_IN_CUSTOMER);setDiscount(Number(order.discountPercent??order.discount??0));setDiscountFixed(Number(order.discountFixed||0));setTaxRate(Number(order.taxRate||taxRate||0));setPosOrderMeta({name:order.name||"",comment:order.comment||"",serviceType:order.serviceType||"Dine In",table:order.table||"",openOrderId:order.id});
  setPage("POS / Sales");setNotice("Saved sale "+(order.name||"")+" opened.");return true;
 };
 const loadQuotationIntoPos=async d=>{
  const problems=[];const seen=new Set();
  const lines=(d.items||[]).map(item=>{
   const p=products.find(x=>String(x.id)===String(item.productId));const qty=Number(item.qty||0),price=Number(item.price||0);
   if(!p||p.active===false){problems.push(`${item.name||"Item"}: product is not active in this outlet.`);return null}
   if(!priceChangeAllowedFor(p)&&Math.abs(price-Number(p.price||0))>0.005&&Math.abs(price-promotionPrice(p,qty))>0.005)problems.push(`${item.name}: quoted price ${money(price)} differs from ${money(p.price)} and this product does not allow price changes.`);
   const lineId=settings.order.separateRow||seen.has(p.id)?uid():p.id;seen.add(p.id);
   return {...p,id:p.id,productId:p.id,lineId,qty,originalPrice:p.price,price,isService:Boolean(p.isService||p.service||p.serviceItem),manualPrice:true};
  });
  if(!lines.length)problems.push("This quotation has no items.");
  if(problems.length){await showActionMessage("Cannot Convert to POS",problems.join("\n"));return false}
  if(cart.length&&!await showActionConfirm("Replace Current Sale","POS already has items in the current sale. Replace them with this quotation?","Replace"))return false;
  const lineDiscount=(d.items||[]).reduce((a,x)=>a+Number(x.discount||0),0);
  setCart(lines);setDiscount(0);setDiscountFixed(Number(d.discount||0)+lineDiscount);
  setCustomer(customers.find(c=>String(c.id)===String(d.customerId))?.id??WALK_IN_CUSTOMER);
  setPosOrderMeta({name:"",comment:String(d.note||""),serviceType:"Dine In",table:"",quotationId:d.id,quotationNo:d.no,quotedTotal:Number(d.total||0),quotationDeposit:Number(d.paidAmount||0),quotationPayments:(d.payments||[]).filter(x=>Number(x.amount||0)>0),openPayment:true});
  setPage("POS / Sales");return true;
 };
 const clearCurrentSale=()=>{if(posOrderMeta.openOrderId){const left=orders.filter(o=>String(o.id)!==String(posOrderMeta.openOrderId));save("orders",left).then(()=>setOrders(left)).catch(()=>setNotice("The saved sale could not be removed because the database could not complete the request."))}setPosOrderMeta({name:"",comment:"",serviceType:"Dine In",table:""});setCart([]);setDiscount(0);setDiscountFixed(0);setCustomer(WALK_IN_CUSTOMER);publishCustomerDisplay({state:"IDLE",items:[],subtotal:0,discount:0,tax:0,total:0,paymentAmount:0,change:0,currency:"RM",companyName:company?.name||"Shining Pearl Tinted",displayName:customerDisplayTerminal?.displayName||customerDisplayTerminal?.displayId||"Customer Display"});setNotice("Current sale cleared.");};
 const updateSaleNote=async(sale,note,internalNote="")=>{
  const next=sales.map(x=>x.id===sale.id?{...x,note,internalNote}:x);
  try{await persist("sales",next,setSales);setLastSale({...sale,note,internalNote});setNotice("Sale note updated successfully and synchronized with database.");}catch(e){setNotice("Sale note could not be updated because the database could not complete the request.");}
 };
 const hardwareRequest=async(path,body)=>{
  const base=String(settings?.hardware?.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");
  const r=await fetch(base+path,{method:body?"POST":"GET",headers:agentHeaders(),body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw new Error("Hardware agent HTTP "+r.status);
  return r.json();
 };
 const cashDrawer=async()=>{
  try{const printer=settings?.hardware?.cashDrawerPrinter||settings?.print?.printer||"";if(!printer)throw new Error("No cash drawer printer configured.");await hardwareRequest("/cash-drawer",{printer,bytes:settings?.hardware?.cashDrawerPulse||[27,112,0,25,250]});setNotice("Cash drawer opened successfully.");}
  catch(e){setNotice("Cash drawer unavailable: "+e.message+". Check SP-Manager Local Agent and printer settings.");}
 };
 const recordCashMovement=async(type,amount,reason)=>{
  const value=Number(amount);
  if(!Number.isFinite(value)||value<=0){setNotice("Enter a valid amount for Cash In / Out.");return false}
  const row={id:uid(),date:new Date().toISOString(),type,amount:value,reason:String(reason||"").trim()||"<No description>",user:activeUser?.name||activeUser?.username||"User"};
  const next=[row,...cashMovements];
  try{
   await persist("cashMovements",next,setCashMovements);
   return true;
  }catch(e){
   setNotice(`Cash ${type} could not be recorded because the database could not complete the request.`);
   return false;
  }
 };
 const openCashInOut=()=>{if(!isPermissionAllowed(activeUser,"cashInOut")){setNotice("You do not have permission to use Cash In / Out.");return}setShowCashInOutModal(true)};
 const printReceipt=(sale)=>{
  const c=customers.find(x=>x.id===sale.customerId);
  const prt=settings?.print||{};
  const loc=prt.localize||{};
  const receiptItems=settings?.order?.mergeItemsOnReceipt===false?(sale.items||[]):Object.values((sale.items||[]).reduce((m,i)=>{const k=String(i.id)+"|"+Number(i.price||0).toFixed(6);const old=m[k];m[k]=old?{...old,qty:Number(old.qty||0)+Number(i.qty||0)}:{...i};return m},{}));
  const decimals=Math.max(0,Math.min(4,Number(prt.decimalPlaces??2)));
  const fmt=n=>`RM${Number(n||0).toFixed(decimals)}`;
  const printedNo=prt.shortReceiptNumber?String(sale.no||"").split("-").pop():String(sale.no||"");
  const qtyTotal=receiptItems.reduce((a,i)=>a+Number(i.qty||0),0);
  const itemCount=receiptItems.length;
  const taxTotal=Number(sale.tax||0);
  const addressTokens={STREET_NAME:c?.streetName||"",BUILDING_NUMBER:c?.buildingNumber||"",ADDITIONAL_STREET_NAME:c?.additionalStreetName||"",ADDITIONAL_BUILDING_NUMBER:c?.additionalBuildingNumber||"",DISTRICT:c?.district||"",CITY:c?.city||"",POSTAL_CODE:c?.postalCode||"",COUNTRY_SUBENTITY:c?.state||"",COUNTRY:c?.country||""};
  const customerAddress=String(prt.addressFormat||"").replace(/%([A-Z_]+)%/g,(_,k)=>addressTokens[k]??"").split("\n").map(x=>x.trim()).filter(Boolean).join("\n");
  const label=(k,fallback)=>String(loc[k]??fallback);
  const receiptLines=[
   prt.header||"",
   company?.name||"Shining Pearl Tinted",
   company?.phoneNumber||"",
   company?.taxNumber?`${label("companyTaxNumber","Tax No.")}: ${company.taxNumber}`:"",
   "--------------------------------",
   `${label("receiptNumber","Receipt No.")}: ${printedNo}`,
   `${label("user","User")}: ${sale.user||""}`.replace(/: $/,""),
   prt.printOrderNumber&&sale.orderNumber?`${label("orderNumber","Order No.")}: ${sale.orderNumber}`:"",
   "Date: "+new Date(sale.date).toLocaleString("en-GB"),
   prt.customerName!==false?`${label("customer","Customer")}: ${c?.name||"Walk-in Customer"}`:"",
   prt.customerAddress&&customerAddress?`${prt.customerLabelAddress!==false?label("address","Address")+": ":""}${customerAddress}`:"",
   prt.customerTaxNumber&&c?.taxNumber?`${prt.customerLabelTaxNumber!==false?label("taxNumber","Tax No.")+": ":""}${c.taxNumber}`:"",
   prt.customerCode&&c?.code?`${prt.customerLabelCode!==false?label("code","Code")+": ":""}${c.code}`:"",
   prt.customerPhone&&c?.phone?`${prt.customerLabelPhone!==false?label("phone","Phone")+": ":""}${c.phone}`:"",
   prt.customerEmail&&c?.email?`${prt.customerLabelEmail!==false?label("email","Email")+": ":""}${c.email}`:"",
   "--------------------------------",
   ...receiptItems.map(i=>`${String(i.qty||0).padStart(3)} ${String(i.name||"").slice(0,24).padEnd(24)} ${fmt(Number(i.price||0)*Number(i.qty||0))}`),
   "--------------------------------",
   prt.printItemsCount?`${label("itemsCount","Items count")}: ${prt.printTotalQuantity?qtyTotal:itemCount}`:"",
   `${label("subtotal","Subtotal")}: ${fmt(sale.subtotal)}`,
   Number(sale.discount||0)>0?`${label("discount","Cart discount")}: ${fmt(sale.discount)}`:"",
   prt.printTaxTotals&&taxTotal?`${label("taxRate","Tax")}: ${fmt(taxTotal)}`:"",
   `${label("total","TOTAL")}: ${fmt(sale.total)}`,
   `${label("paidAmount","Paid amount")}: ${fmt(sale.paymentAmount)}`,
   `${label("change","Change")}: ${fmt(sale.change)}`,
   prt.printOutstandingBalance&&Number(sale.outstandingBalance||0)>0?`${label("outstandingBalance","Outstanding balance")}: ${fmt(sale.outstandingBalance)}`:"",
   `Payment: ${sale.payment||"Cash"}`,
   prt.footer||"Thank you", ...(Array.from({length:Math.max(0,Number(prt.feedLines||0))},()=>""))
  ].filter(Boolean).join("\n");
  const printer=prt.printerReceipt||settings?.hardware?.printer||prt.printer||"";
  if(prt.printReceipt!==false&&printer){
   hardwareRequest("/print",{printer,text:receiptLines,copies:Number(prt.copies||1),options:{printerType:prt.printerType,paperSize:prt.paperSize,charactersPerLine:prt.charactersPerLine,rightToLeft:prt.rightToLeft,feedLines:prt.feedLines,cutPaper:prt.cutPaper,printBitmap:prt.printBitmap,richFormatting:prt.richFormatting,printBarcode:prt.printBarcode,printLogoFullWidth:prt.printLogoFullWidth,alignment:prt.alignment,codePage:prt.codePage,characterSet:prt.characterSet,marginTop:prt.marginTop,marginRight:prt.marginRight,marginBottom:prt.marginBottom,marginLeft:prt.marginLeft,fontFamily:prt.fontFamily,fontSize:prt.fontSize,logoData:prt.printBitmap?(company?.logo||""):"",barcodeData:prt.printBarcode?String(sale.orderNumber||sale.no||""):""}}).then(()=>setNotice("Receipt printed successfully.")).catch(()=>{const w=window.open("","_blank","width=420,height=720");if(!w){alert("Please allow pop-ups to print the receipt.");return}w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${sale.no}</title><style>body{font-family:Arial,sans-serif;font-size:12px;padding:18px;color:#111}pre{white-space:pre-wrap}</style></head><body><pre>${receiptLines.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</pre></body></html>`);w.document.close();spAutoPrint(w,200);});
   return;
  }
  const w=window.open("","_blank","width=420,height=720");if(!w){alert("Please allow pop-ups to print the receipt.");return}w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${sale.no}</title><style>body{font-family:Arial,sans-serif;font-size:12px;padding:18px;color:#111}pre{white-space:pre-wrap}</style></head><body><pre>${receiptLines.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</pre></body></html>`);w.document.close();spAutoPrint(w,200);
 };
 const refund=async id=>{
  const s=sales.find(x=>x.id===id);if(!s||s.refunded||s.voided)return;
  const reason=String(window.prompt("Refund reason","")||"").trim();if(!reason)return;
  const ns=sales.map(x=>x.id===id?{...x,refunded:true,status:"REFUNDED",refundReason:reason}:x);
  try{await save("sales",ns);setSales(ns);const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(Array.isArray(remote)){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote);}const history=await centralRelationalRead("stockHistory");if(Array.isArray(history)){cacheSetJSON("stockHistory",JSON.stringify(history));setStockHistory(history);}setNotice("Refund completed successfully for "+s.no);}catch(e){setNotice("Refund could not be completed because the database could not complete the request.");}
 };
 const voidSale=async id=>{
  const s=sales.find(x=>x.id===id);if(!s||s.voided||s.refunded)return;
  let reason="";
  if(true){
    const answer=window.prompt("Void reason","");
    if(answer===null)return;
    reason=String(answer).trim();
    if(!reason){setNotice("Void reason is required.");return}
  }else if(settings.order.trackUnconfirmedVoids){
    const answer=window.prompt("Void reason (optional)","");
    if(answer!==null)reason=String(answer).trim();
  }
  const ns=sales.map(x=>x.id===id?{...x,voided:true,status:"VOIDED",voidReason:reason,voidConfirmed:settings.order.trackUnconfirmedVoids?Boolean(reason):true,voidedBy:activeUser?.name||activeUser?.username||"User",voidedAt:new Date().toISOString()}:x);
  try{await save("sales",ns);setSales(ns);const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(Array.isArray(remote)){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote);}const history=await centralRelationalRead("stockHistory");if(Array.isArray(history)){cacheSetJSON("stockHistory",JSON.stringify(history));setStockHistory(history);}setNotice("Transaction "+s.no+" has been voided."+(reason?" Reason: "+reason:""));}catch(e){setNotice("Transaction could not be voided because the database could not complete the request.");}
 };
 
 
 const addProduct=async p=>{
  const localProduct=normalizeProductStockControl({...p,id:uid(),price:Number(p.price),cost:Number(p.cost),stock:Number(p.stock),reorder:Number(p.reorder),preferredQuantity:Number(p.preferredQuantity),lowStockWarning:Boolean(p.lowStockWarning),lowStockWarningQuantity:Number(p.lowStockWarningQuantity),supplierId:String(p.supplierId||""),priceChangeAllowed:Boolean(p.priceChangeAllowed),isService:Boolean(p.isService),defaultQuantity:Boolean(p.defaultQuantity),active:p.active!==false});
  try{const r=await centralProductsRequest("save",{outlet_id:activeOutletId(),product:localProduct});const saved=normalizeProductStockControl({...localProduct,id:Number(r.id)||localProduct.id,categoryId:Number(r.category_id)||localProduct.categoryId||null,groupId:Number(r.group_id)||localProduct.groupId||null});const np=[...products.filter(x=>String(x?.id)!==String(saved.id)&&String(x?.code||"").trim()!==String(saved.code||"").trim()),saved];persist("products",np,setProducts);await showActionMessage("Product Saved","Product saved successfully and synchronized with database.");return true;}
  catch(e){setNotice("Product could not be saved because the database could not complete the request.");return false;}
 };
 const updateProduct=async p=>{
  const normalized=normalizeProductStockControl({...p});
  try{const r=await centralProductsRequest("save",{outlet_id:activeOutletId(),product:normalized});const saved=normalizeProductStockControl({...normalized,id:Number(r.id)||normalized.id,categoryId:Number(r.category_id)||normalized.categoryId||null,groupId:Number(r.group_id)||normalized.groupId||null});const np=[...products.filter(x=>String(x?.id)!==String(saved.id)&&String(x?.code||"").trim()!==String(saved.code||"").trim()),saved];persist("products",np,setProducts);setEditing(null);await showActionMessage("Product Updated","Product updated successfully and synchronized with database.");return true;}
  catch(e){setNotice("Product could not be updated because the database could not complete the request.");return false;}
 };
 const addCustomer=async c=>{
  if(!String(c?.name||"").trim())return;
  const ok=await showActionConfirm("Confirm Customer Save",`Save customer "${String(c.name).trim()}"?`,"Yes");
  if(!ok)return;
  const nc=[...customers,{...c,id:uid(),visits:0,spend:0}];
  try{await persist("customers",nc,setCustomers);await showActionMessage("Customer Saved","Customer was saved successfully and synchronized with database.")}
  catch(e){setNotice("Customer could not be saved because the database could not complete the request.")}
 };
 const receivePurchase=(supplierId,items,total,documentOverride=null)=>{
  const po=documentOverride||{id:uid(),no:"PO-"+String(uid()).slice(-7),date:new Date().toISOString(),supplierId,items,total,status:"Received"};
  const np=products.map(p=>{
    const i=items.find(x=>x.productId===p.id);
    if(!i)return p;
    const qty=Number(i.qty||0),purchaseCost=Number(i.cost||p.lastPurchasePrice||p.cost||0),oldStock=Math.max(0,Number(p.stock||0)),oldCost=Number(p.cost||0),newStock=oldStock+qty;
    let newCost=oldCost;
    if(settings.products.autoUpdateCost){
      newCost=settings.products.movingAverage&&newStock>0?((oldCost*oldStock)+(purchaseCost*qty))/newStock:purchaseCost;
    }
    let newPrice=Number(p.price||0);
    if(settings.products.costMarkup&&settings.products.updateSalePriceMarkup&&oldCost>0){
      const markup=(Number(p.price||0)/oldCost)-1;
      newPrice=Math.max(0,newCost*(1+markup));
    }
    return {...p,stock:newStock,cost:newCost,lastPurchasePrice:purchaseCost,price:newPrice,updatedAt:new Date().toISOString()};
  });
  persist("products",np,setProducts);recordStockHistory(items.map(i=>{const p=products.find(x=>x.id===i.productId);return {id:uid(),date:new Date().toISOString(),productId:i.productId,productName:p?.name||"",code:p?.code||"",type:"Purchase",change:Number(i.qty),quantityAfter:Number(p?.stock||0)+Number(i.qty),reference:po.no}}));
 };
 const savePromo=async p=>{const response=await centralPromotionsRequest("save",{outlet_id:activeOutletId(),promotion:{...p,id:p.id||undefined,daysOfWeek:[...(p.daysOfWeek||[])],items:(p.items||[]).map(i=>({...i,value:Number(i.value||0),quantity:Number(i.quantity||0),quantityLimit:Number(i.quantityLimit||0)}))}});const saved=response?.promotion;if(!saved?.id)throw new Error("Promotion was saved but the database did not return the saved record.");setPromos(current=>{const next=p.id?current.map(x=>x.id===p.id?saved:x):[...current,saved];cacheSetJSON("promos",JSON.stringify(next));return next});return saved};
 const toggleBusiness=async()=>{
  const closing=businessDay.open;
  const b={...businessDay,open:!businessDay.open,closedAt:closing?new Date().toISOString():null};
  try{await save("businessDay",b);setBusinessDay(b);if(closing&&settings.order.resetOrderNumberOnClose){/* SQL document counters are monotonic and remain authoritative. */}setNotice(b.open?"Business day opened successfully.":"Business day closed successfully.");}catch(e){setNotice("Business day could not be changed because the database could not complete the request.");}
 };
 useEffect(()=>{},[businessDay.open,settings.order.resetOrderNumberOnClose]);

 if(new URLSearchParams(window.location.search).has("display")||new URLSearchParams(window.location.search).has("terminal")||window.location.pathname.includes("/customer-display"))return <CustomerDisplay/>;
 const authenticate=async(username,password)=>{
   const offlineOutletMatchesUser=pack=>{const value=String(pack?.outletId??"").trim();const user=pack?.user||{};if(!value)return false;if(value===String(user.default_outlet_id??"").trim())return true;return(Array.isArray(user.outlets)?user.outlets:[]).some(outlet=>value===String(outlet?.id??"").trim()||value.toLowerCase()===String(outlet?.outlet_code??"").trim().toLowerCase())};
  let device="";try{device=await offlineStore.deviceId()}catch{}
  try{
   const r=await centralUserAuth(username,password,7000,device);
   if(!r?.user||!r?.api_token)throw new Error("The database did not issue a secure sign-in token.");
   if(r.must_change_password)return {...r.user,_apiToken:r.api_token,_mustChangePassword:true};
   try{if(!device)throw new Error("Persistent browser storage is unavailable.");const registered=await centralOfflineRequest("register",{device_id:device,outlet_id:activeOutletId()},r.api_token);activeOfflineGrant=registered.grant||"";activeOfflineExpiry=Number(registered.expires_epoch||0)*1000;sessionStorage.setItem("sp_offline_grant",activeOfflineGrant);await offlineStore.setQuota(registered.quotas||{});await offlineStore.rememberLogin(username,password,{user:r.user,grant:registered.grant,expiresAt:Number(registered.expires_epoch||0)*1000,deviceId:device,outletId:String(registered.outlet_id??r.user?.default_outlet_id??activeOutletId())});}catch(error){console.warn("Offline terminal registration unavailable:",error?.message||error)}
   return {...r.user,_apiToken:r.api_token};
  }catch(e){
   if(Number(e?.status||0)>=400&&Number(e?.status||0)<500)throw e;
   if(e?.name==="AbortError"){try{const pack=await offlineStore.unlock(username,password);if(pack.deviceId!==device||!offlineOutletMatchesUser(pack))throw new Error("Offline access is registered to another terminal or outlet.");return {...pack.user,_offlineGrant:pack.grant,_offlineExpiry:pack.expiresAt,_offlineSnapshot:await offlineStore.getSnapshot()};}catch(offlineError){if(offlineError?.message!=="Offline sign-in is not available on this device.")throw offlineError;}throw new Error("Database sign-in timed out. Please check your connection and try again.");}
   try{const pack=await offlineStore.unlock(username,password);if(pack.deviceId!==device||!offlineOutletMatchesUser(pack))throw new Error("Offline access is registered to another terminal or outlet.");return {...pack.user,_offlineGrant:pack.grant,_offlineExpiry:pack.expiresAt,_offlineSnapshot:await offlineStore.getSnapshot()};}catch(offlineError){if(offlineError?.message!=="Offline sign-in is not available on this device.")throw offlineError;}
   throw new Error("Unable to connect securely to the database. Check the API configuration and connection.");
  }
 }; if(!signedIn)return <Login users={users} company={company} onAuthenticate={authenticate} onLogin={u=>{const {_apiToken,_offlineGrant,_offlineExpiry,_offlineSnapshot,...user}=u||{};if(!_apiToken&&!_offlineGrant)throw new Error("Secure sign-in information is missing.");activeOfflineGrant=_offlineGrant||activeOfflineGrant;activeOfflineExpiry=Number(_offlineExpiry||activeOfflineExpiry);if(activeOfflineGrant)sessionStorage.setItem("sp_offline_grant",activeOfflineGrant);clearChosenOutlet();cacheSet("activeUser",user);if(_apiToken){sessionStorage.setItem("sp_api_token",_apiToken);sessionStorage.removeItem("sp_auth_mode");}else{sessionStorage.removeItem("sp_api_token");sessionStorage.setItem("sp_auth_mode","offline");setDbOnline(false);const snap=_offlineSnapshot||{};for(const [key,value] of Object.entries(snap)){try{cacheSet(key,value)}catch{}}if(snap.products)setProducts(snap.products.map(normalizeProductStockControl));if(snap.paymentTypes)setPaymentTypes(snap.paymentTypes);if(snap.customers)setCustomers(snap.customers);if(snap.settings)setSettings(upgradePosLayout(deepMerge(defaultSettings,snap.settings)).settings);if(snap.company)setCompany(snap.company);if(snap.taxRate!==undefined)setTaxRate(snap.taxRate);if(snap.businessDay)setBusinessDay(snap.businessDay);if(snap.promos)setPromos(snap.promos);if(snap.categories)setCategories(snap.categories);if(snap.productGroups)setProductGroups(snap.productGroups);if(snap.productGroupMeta)setGroupMeta(snap.productGroupMeta);}sessionStorage.setItem("sp_auth","1");sessionStorage.setItem("sp_auth_version",AUTH_VERSION);setCurrentUser(user);setSignedIn(true);setPage(_offlineGrant?"POS / Sales":(bookingEmailTarget()?"Booking":"POS / Sales"))}}/>;
 const notificationCenter=signedIn&&(isPermissionAllowed(activeUser,"viewBookings")||isPermissionAllowed(activeUser,"viewReminders"))?<NotificationCenter base={centralApiBase()} headers={apiHeaders} user={activeUser} outletId={activeOutletId()} online={dbOnline&&sessionStorage.getItem("sp_auth_mode")!=="offline"}/>:null;
 return <div data-page={page.startsWith("Documents:")?"Documents":page} data-ui={["HR Management","Booking","Management","Outlet Management","Price Check","Warranty","Reminders","Products","Inventory","Customers","Documents","Quotation","Invoice","Payments","Payment Types","Refund / Void","Discount / Promotion","Tax","Loyalty","Users & Permissions","Cash In / Out","Credit payments","End of day","Reports","Finance","X / Z Report","Named Order / Takeaway","Label Printing","My company","Settings"].includes(page.startsWith("Documents:")?"Documents":page)||(page==="POS / Sales"&&posModule)?"management":undefined} className={"app app-theme-"+String(settings.general.colorScheme||"Light").toLowerCase().replace(/\s+/g,"-")} dir={settings.general.direction||"ltr"} style={{zoom:Number(settings.general.zoom||100)/100}}>
   <aside className={"app-sidebar mobile-nav"+(mobileNavOpen?" is-open":"")}><div className="brand"><button type="button" className="mobile-nav-close" aria-label="Close menu" onClick={()=>setMobileNavOpen(false)}>×</button>{(company?.loginLogo||company?.logo)&&<img className="sidebar-company-logo" src={company.loginLogo||company.logo} alt="Company logo"/>}</div>
     {nav.filter(n=>{const map={"POS / Sales":"accessPosSales","Booking":"viewBookings","Price Check":"accessPriceCheck","Warranty":"accessPriceCheck","Reminders":"viewReminders","Dashboard":"viewDashboard","HR Management":"viewHrEmployees","Products":"manageProducts","Inventory":"manageInventory","Customers":"manageCustomers","Documents":"manageDocuments","Quotation":"manageQuotation","Invoice":"manageInvoice","Payments":"managePayments","Payment Types":"accessPaymentTypes","Refund / Void":"accessRefundVoid","Cash In / Out":"cashInOut","Credit payments":"creditPayments","Discount / Promotion":"manageDiscount","Tax":"manageTax","Loyalty":"manageLoyalty","Users & Permissions":"manageUsers","Management":"manageManagement","Outlet Management":"accessOutletManagement","Reports":"manageReports","Finance":"manageReports","X / Z Report":"accessXzReport","Named Order / Takeaway":"accessNamedOrder","Label Printing":"manageProducts","My company":"accessCompanySettings","Settings":"manageSettings"};if(n==="Discount / Promotion"&&/cashier|staff/i.test(String(activeUser?.role||"")))return false;/* Cashier / Staff never see this in the sidebar, even with the permission. */return n==="Management"?hasManagementAccess(activeUser):(!map[n]||isPermissionAllowed(activeUser,map[n]))}).map(n=><button className={page===n||(n==="Documents"&&page.startsWith("Documents:"))?"active":""} onClick={()=>{setPage(n);setQ("");setMobileNavOpen(false)}} key={n}>▸ {n}</button>)}
  </aside>
  <main><header className={page==="Booking"?"spmb-app-header":undefined}><button type="button" className="mobile-nav-open" aria-label="Open menu" onClick={()=>setMobileNavOpen(true)}>☰</button><div><small>SHINING PEARL TINTED</small><h1>{page.startsWith("Documents:")?"Documents":page}</h1></div><div className="head-actions">{page!=="POS / Sales"&&notificationCenter}<span className={"header-status-pill header-status-business "+(businessDay.open?"is-open":"is-closed")}><i/> {businessDay.open?"Business Day Open":"Closed"}</span><span className={"header-status-pill header-status-online "+(dbOnline?"is-open":"is-closed")}><i/> {dbOnline?(offlinePendingCount?`Online · Sync Pending ${offlinePendingCount}`:"Online"):(offlinePendingCount?`Offline · Sync Pending ${offlinePendingCount}`:"Offline")}</span><OutletSwitcher user={activeUser} openSale={cart.length>0}/></div></header>
   {notice&&page!=="POS / Sales"&&<Toast message={notice} onClose={()=>setNotice("")} duration={Math.max(1,Number(settings.general.messageDuration||5))*1000}/>}
   {notice&&page==="POS / Sales"&&<div className={"notice notice-"+String(settings.general.notificationPosition||settings.general.messagePosition||"Top").toLowerCase()+(settings.general.slideIn?" notice-slide-in":"")} onClick={()=>settings.general.clickToClose&&setNotice("")}>
    <span>{notice}</span>{settings.general.showClose!==false&&<button onClick={e=>{e.stopPropagation();setNotice("")}}>×</button>}
   </div>}
   {page==="HR Management"&&isPermissionAllowed(activeUser,"viewHrEmployees")&&<HrModule activeUser={activeUser} initialOutlet={activeOutletId()} company={company} request={createHrRequest({base:centralApiBase(),headers:apiHeaders})}/>}
   {page==="Booking"&&isPermissionAllowed(activeUser,"viewBookings")&&<BookingModule companyLogo={company?.loginLogo||company?.logo||""} activeUser={activeUser} initialOutlet={activeOutletId()} request={createBookingRequest({base:centralApiBase(),headers:apiHeaders})} onConvertCustomer={isPermissionAllowed(activeUser,"manageCustomers")?row=>{setCustomerDraft({name:row.customer_name,phone:row.phone,email:row.email,vehicleNumber:row.plate,carBrand:row.car_model});setPage("Customers")}:null}/>}
   {page==="Dashboard"&&isPermissionAllowed(activeUser,"viewDashboard")&&<Dashboard sales={activeSales} total={today} products={products} customers={customers} lowStock={lowStock} setPage={setPage} businessDay={businessDay} toggleBusiness={toggleBusiness}/>}
   {page==="Management"&&hasManagementAccess(activeUser)&&<Management activeUser={activeUser} setPage={setPage}/>}
   {page==="Outlet Management"&&isPermissionAllowed(activeUser,"accessOutletManagement")&&<OutletManagement onBack={()=>setPage(previousPageRef.current&&previousPageRef.current!=="Outlet Management"?previousPageRef.current:"POS / Sales")}/> }
   {page==="POS / Sales"&&isPermissionAllowed(activeUser,"accessPosSales")&&<POS notificationCenter={notificationCenter} setCart={setCart} updateLinePrice={updateLinePrice} activeUser={activeUser} posOrderMeta={posOrderMeta} setPosOrderMeta={setPosOrderMeta} retrieveOpenOrder={retrieveOpenOrder} signOut={signOut} filtered={filtered} q={q} setQ={setQ} posSearchMode={posSearchMode} setPosSearchMode={setPosSearchMode} add={add} cart={cart} changeQty={changeQty} customers={customers} setCustomers={v=>{persist("customers",v,setCustomers)}} setCustomersLocal={v=>{cacheSet("customers",v);setCustomers(v)}} customer={customer} setCustomer={setCustomer} discount={discount} setDiscount={setDiscount} discountFixed={discountFixed} setDiscountFixed={setDiscountFixed} payment={payment} setPayment={setPayment} paymentTypes={paymentTypes} subtotal={subtotal} disc={disc} taxRate={taxRate} setTaxRate={setTaxRate} tax={tax} grand={grand} sale={completeSale} saleProcessing={saleProcessing} saveOpenOrder={saveOpenOrder} orders={orders} setOrders={setOrders} updateSaleNote={updateSaleNote} setNoteBox={setNoteBox} clearCurrentSale={clearCurrentSale} printReceipt={printReceipt} closeLastSale={()=>setLastSale(null)} categories={categories} settings={settings} posCategory={posCategory} setPosCategory={setPosCategory} products={products} productGroups={productGroups} company={company} lastSale={lastSale} menuOpen={posMenu} setMenuOpen={setPosMenu} setPage={setPage} sales={sales} emailReceipt={emailReceipt} openCashInOut={openCashInOut} openCashDrawer={cashDrawer} openEndOfDayFromPOS={openEndOfDayFromPOS} openPosModule={openPosModule} groupMeta={groupMeta} publishCustomerDisplay={publishCustomerDisplay} customerDisplayState={customerDisplayState} displayIdleImage={displayIdleImage}/>}
   {page==="Warranty"&&isPermissionAllowed(activeUser,"accessPriceCheck")&&<WarrantyCheck key={String(activeOutletId())} lookup={warrantyLookup} loadReceipt={warrantyReceipt}/>}
   {page==="Reminders"&&isPermissionAllowed(activeUser,"viewReminders")&&<Reminders key={String(activeOutletId())} request={remindersRequest} canManage={isPermissionAllowed(activeUser,"manageReminders")} focusId={reminderFocus} defaultOutletId={activeOutletId()}/>}
   {page==="Price Check"&&isPermissionAllowed(activeUser,"accessPriceCheck")&&<PriceCheck key={String(activeOutletId())} outlet={activeOutletId()} request={centralBatteryRequest} loadProducts={priceCheckProducts} loadOutletStock={priceCheckOutletStock} canManage={isPermissionAllowed(activeUser,"manageProducts")}/>}
   {page==="Products"&&<Products products={products} setProducts={setProducts} addProduct={addProduct} updateProduct={updateProduct} editing={editing} setEditing={setEditing} categories={categories} setCategories={setCategories} productGroups={productGroups} setProductGroups={setProductGroups} groupMeta={groupMeta} setGroupMeta={setGroupMeta} suppliers={suppliers} setNotice={setNotice} settings={settings} priceTagSettings={priceTagSettings} onPriceTagSettings={setPriceTagSettings}/>}
   {page==="Inventory"&&<Inventory products={products} setProducts={setProducts} stockHistory={stockHistory} setStockHistory={setStockHistory} categories={categories}/>}
   {page==="Customers"&&<Customers customers={customers} addCustomer={addCustomer} setCustomers={setCustomers} setSuppliers={setSuppliers} setNotice={setNotice} sales={sales} draft={customerDraft} onDraftUsed={()=>setCustomerDraft(null)}/>}
   {page==="Documents"&&<DocumentsRegister activeUser={activeUser} customers={customers} products={products} setPage={setPage} setNotice={setNotice} company={company} settings={settings} suppliers={suppliers}/>}
   {page==="Quotation"&&isPermissionAllowed(activeUser,"manageQuotation")&&<DocumentsModule mode="Quotation" products={products} customers={customers} company={company} settings={settings} activeUser={activeUser} setPage={setPage} paymentTypes={paymentTypes} onConvertToPos={isPermissionAllowed(activeUser,"accessPosSales")?loadQuotationIntoPos:undefined}/>}
   {page==="Invoice"&&isPermissionAllowed(activeUser,"manageInvoice")&&<DocumentsModule mode="Invoice" products={products} customers={customers} company={company} settings={settings} activeUser={activeUser} setPage={setPage} paymentTypes={paymentTypes}/>}
   {page.startsWith("Documents:Purchase")&&<Purchases products={products} suppliers={suppliers} receivePurchase={receivePurchase} purchases={purchases} setPurchases={setPurchases} setNotice={setNotice} paymentTypes={paymentTypes} activeUser={activeUser} setProducts={setProducts} setPage={setPage} initialId={page.split(":")[2]||"new"} company={company}/>}
   {page.startsWith("Documents:Quotation")&&<DocumentsModule mode="Quotation" products={products} customers={customers} company={company} settings={settings} activeUser={activeUser} setPage={setPage} paymentTypes={paymentTypes} initialId={page.split(":")[2]||"new"} backPage="Documents"/>}
   {page.startsWith("Documents:Invoice")&&<DocumentsModule mode="Invoice" products={products} customers={customers} company={company} settings={settings} activeUser={activeUser} setPage={setPage} paymentTypes={paymentTypes} initialId={page.split(":")[2]||"new"} backPage="Documents"/>}
   {page==="Payments"&&<Payments sales={sales} setSales={setSales} activeUser={activeUser} customers={customers} emailReceipt={emailReceipt} company={company} settings={settings}/>}
   {page==="Payment Types"&&isPermissionAllowed(activeUser,"accessPaymentTypes")&&<PaymentTypes paymentTypes={paymentTypes} setPaymentTypes={setPaymentTypes} onRefresh={async({silent=false}={})=>{try{const latest=(await centralPaymentTypesRequest("list",{outlet_id:activeOutletId()}))?.data||[];if(Array.isArray(latest)){cacheSet("paymentTypes",latest);setPaymentTypes(latest)}}catch(e){console.warn("Payment Types refresh failed",e?.message||e);if(!silent)await showActionMessage("Payment Types Refresh Failed",professionalDatabaseError(e))}}}/>}
   {page==="Refund / Void"&&isPermissionAllowed(activeUser,"accessRefundVoid")&&isPermissionAllowed(activeUser,"managePayments")&&<RefundVoid sales={sales} refund={refund} voidSale={voidSale}/>}
   {page==="Discount / Promotion"&&<Promotions promos={promos} setPromos={setPromos} savePromo={savePromo} products={products} categories={categories} productGroups={productGroups} setNotice={setNotice} onRefresh={async()=>{try{const latest=(await centralPromotionsRequest("list",{outlet_id:activeOutletId()}))?.data||[];setPromos(Array.isArray(latest)?latest:[]);cacheSetJSON("promos",JSON.stringify(Array.isArray(latest)?latest:[]));}catch(e){console.warn("Promotion database refresh failed",e?.message||e);setNotice("Promotions could not be refreshed from the database. Existing data was kept.");}}}/>} 
   {page==="Tax"&&<Tax rate={taxRate} setRate={async r=>{setTaxRate(r);await save("taxRate",r);setNotice("Tax rate saved successfully and synchronized with database.")}}/>}
  {page==="Loyalty"&&<Loyalty customers={customers} setCustomers={setCustomers} setNotice={setNotice}/>}
   {page==="Users & Permissions"&&isPermissionAllowed(activeUser,"manageUsers")&&<Users users={users} setUsers={setUsers} setNotice={setNotice} activeUser={activeUser} setCurrentUser={setCurrentUser}/>}
   {page==="Cash In / Out"&&isPermissionAllowed(activeUser,"cashInOut")&&<CashInOut movements={cashMovements} setMovements={setCashMovements} setNotice={setNotice}/>}
   {page==="Credit payments"&&isPermissionAllowed(activeUser,"creditPayments")&&<CreditPayments sales={sales} setSales={setSales} paymentTypes={paymentTypes} setNotice={setNotice}/>}
   {page==="Reports"&&<Reports activeUser={activeUser}/>}
   {page==="End of day"&&isPermissionAllowed(activeUser,"endOfDay")&&<EndOfDay sales={sales} businessDay={businessDay} paymentTypes={paymentTypes} activeUser={activeUser} orders={orders} cashMovements={cashMovements} setCashMovements={setCashMovements} setSales={setSales} setBusinessDay={setBusinessDay} setNotice={setNotice} onClose={()=>{sessionStorage.removeItem("sp_eod_source");setPage("POS / Sales")}}/> }
   {page==="POS / Sales"&&showEndOfDay&&isPermissionAllowed(activeUser,"endOfDay")&&<div className="eod-pos-overlay" role="dialog" aria-modal="true" aria-label="End of day"><EndOfDay sales={sales} businessDay={businessDay} paymentTypes={paymentTypes} activeUser={activeUser} orders={orders} cashMovements={cashMovements} setCashMovements={setCashMovements} setSales={setSales} setBusinessDay={setBusinessDay} setNotice={setNotice} onClose={()=>{sessionStorage.removeItem("sp_eod_source");setShowEndOfDay(false)}}/></div>}
   {page==="POS / Sales"&&posModule&&<div className="pos-module-overlay" role="dialog" aria-modal="true" aria-labelledby="pos-module-title">
    <div className="pos-module-head"><div><div className="eyebrow">POS · {activeOutletInfo(activeUser).code}</div><h2 id="pos-module-title">{posModule}</h2></div><button type="button" className="pos-module-close" onClick={closePosModule} aria-label={"Close "+posModule+" and return to POS"} title="Close and return to POS (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
    <div className="pos-module-body">
     {posModule==="Warranty"&&<WarrantyCheck key={String(activeOutletId())} lookup={warrantyLookup} loadReceipt={warrantyReceipt}/>}
     {posModule==="Price Check"&&<PriceCheck key={String(activeOutletId())} outlet={activeOutletId()} request={centralBatteryRequest} loadProducts={priceCheckProducts} loadOutletStock={priceCheckOutletStock} canManage={isPermissionAllowed(activeUser,"manageProducts")}/>}
     {posModule==="Booking"&&<BookingModule companyLogo={company?.loginLogo||company?.logo||""} activeUser={activeUser} initialOutlet={activeOutletId()} request={createBookingRequest({base:centralApiBase(),headers:apiHeaders})} onConvertCustomer={isPermissionAllowed(activeUser,"manageCustomers")?row=>{setCustomerDraft({name:row.customer_name,phone:row.phone,email:row.email,vehicleNumber:row.plate,carBrand:row.car_model});setPosModule("Customers")}:null}/>}
     {posModule==="Customers"&&<Customers customers={customers} addCustomer={addCustomer} setCustomers={setCustomers} setSuppliers={setSuppliers} setNotice={setNotice} sales={sales} draft={customerDraft} onDraftUsed={()=>setCustomerDraft(null)}/>}
    </div>
   </div>}
   {page==="X / Z Report"&&isPermissionAllowed(activeUser,"accessXzReport")&&<XZ sales={sales} businessDay={businessDay} paymentTypes={paymentTypes}/> }
   {page==="Named Order / Takeaway"&&isPermissionAllowed(activeUser,"accessNamedOrder")&&<NamedOrders orders={orders} setOrders={setOrders} setNotice={setNotice} customers={customers} onOpenOrder={retrieveOpenOrder}/>}
   {page==="Finance"&&isPermissionAllowed(activeUser,"manageReports")&&<FinancePage base={centralApiBase()} headers={apiHeaders} setNotice={setNotice} company={company}/>}
   {page==="Label Printing"&&isPermissionAllowed(activeUser,"manageProducts")&&<LabelPrinting base={centralApiBase()} headers={apiHeaders} outletId={activeOutletId()} settings={settings} PriceTagsModal={PriceTagsModal} money={money} setNotice={setNotice}/>}
   {page==="My company"&&isPermissionAllowed(activeUser,"accessCompanySettings")&&<MyCompany company={company} setCompany={setCompany} activeUser={activeUser}/>}
   {page==="Settings"&&isPermissionAllowed(activeUser,"manageSettings")&&<Settings settings={settings} setSettings={async next=>{const merged=deepMerge(defaultSettings,next);await save("settings",merged);setSettings(merged);return merged}} businessDay={businessDay} toggleBusiness={toggleBusiness} taxRate={taxRate} setTaxRate={async r=>{await save("taxRate",r);setTaxRate(r)}} company={company} customerDisplayTerminal={customerDisplayTerminal} setCustomerDisplayTerminal={v=>persist("customerDisplayTerminal",v,setCustomerDisplayTerminal)} onCancel={()=>setPage("POS / Sales")}/>}
   {!nav.includes(page)&&!page.startsWith("Documents:")&&page!=="Management"&&!['Cash In / Out','Credit payments','End of day'].includes(page)&&<div className="panel"><div className="eyebrow">SP-MANAGER</div><h2>Page not available</h2><p>The selected module could not be loaded.</p><button className="primary" onClick={()=>setPage("POS / Sales")}>Back to POS / Sales</button></div>}
   {showCashInOutModal&&page==="POS / Sales"&&<CashInOutModal movements={cashMovements} activeUser={activeUser} onClose={()=>setShowCashInOutModal(false)} onSave={recordCashMovement} onCashDrawer={cashDrawer}/>}
   {lowStockAlert&&page==="POS / Sales"&&<div className="ar-low-stock-backdrop" role="dialog" aria-modal="true" aria-labelledby="ar-low-stock-title"><div className="ar-low-stock-dialog"><div className="ar-low-stock-icon" aria-hidden="true">!</div><div className="ar-low-stock-content"><h2 id="ar-low-stock-title">Products are reaching low stock quantity</h2><p>Some products have reached their reorder point.</p><p>Consider purchasing the following items: <b>{lowStockAlert.map(p=>p.name).join(", ")}</b>.</p></div><button className="ar-low-stock-ok" onClick={()=>setLowStockAlert(null)}>OK</button></div></div>}
   {messageBox&&<div className="sp-messagebox-backdrop" role="dialog" aria-modal="true" aria-labelledby="sp-messagebox-title"><div className="sp-messagebox"><div className={"sp-messagebox-icon "+(messageBox.type||"warning")} aria-hidden="true">{messageBox.type==="error"?"!":"i"}</div><div className="sp-messagebox-content"><div className="sp-messagebox-kicker">SP-MANAGER</div><h2 id="sp-messagebox-title">{messageBox.title||"Message"}</h2><p>{messageBox.message}</p></div><button type="button" className="sp-messagebox-close" aria-label="Close" onClick={()=>setMessageBox(null)}>×</button><div className="sp-messagebox-actions"><button type="button" className="sp-messagebox-ok" onClick={()=>setMessageBox(null)}>OK</button></div></div></div>}
   {noteBox&&<div className="sp-notes-backdrop" role="dialog" aria-modal="true" aria-labelledby="sp-notes-title"><div className="sp-notes-modal"><div className="sp-notes-header"><div><div className="sp-notes-kicker">SP-MANAGER</div><h2 id="sp-notes-title">Notes</h2></div><button type="button" className="sp-notes-close" aria-label="Close" onClick={()=>setNoteBox(null)}>×</button></div><div className="sp-notes-body"><section className="sp-notes-section sp-notes-document"><div className="sp-notes-section-title">Document</div><div className="sp-notes-document-grid"><div><span>Document number:</span><b>{noteBox.sale?.no||"—"}</b></div><div><span>Customer:</span><b>{(customers||[]).find(c=>c.id===noteBox.sale?.customerId)?.name||"Walk-in customer"}</b></div><div><span>Total:</span><b>{money(noteBox.sale?.total||0)}</b></div></div></section><section className="sp-notes-section"><label className="sp-notes-label">Public note <span>Printed on invoice / receipt</span></label><textarea autoFocus className="sp-notes-textarea" value={noteBox.note||""} onChange={e=>setNoteBox({...noteBox,note:e.target.value})} placeholder="Enter public note..." /></section><section className="sp-notes-section"><label className="sp-notes-label">Internal note <span>For internal reference only</span></label><textarea className="sp-notes-textarea" value={noteBox.internalNote||""} onChange={e=>setNoteBox({...noteBox,internalNote:e.target.value})} placeholder="Enter internal note..." /></section></div><div className="sp-notes-footer"><button type="button" className="sp-notes-cancel" onClick={()=>setNoteBox(null)}>✕&nbsp; Cancel</button><button type="button" className="sp-notes-ok" onClick={()=>{updateSaleNote(noteBox.sale,noteBox.note||"",noteBox.internalNote||"");setNoteBox(null)}}>✓&nbsp; OK</button></div></div></div>}
  </main>
 </div>
}

function Login({users,company,onLogin,onAuthenticate}){
 const[username,setUsername]=useState("");const[password,setPassword]=useState("");
 // The sign-in fields start read-only so the browser cannot fill a saved username or password;
 // each becomes editable when the user taps or tabs into it. Random field names leave the browser no history to suggest.
 const[typing,setTyping]=useState({user:false,pass:false});
 // Browsers list saved passwords for any type="password" field, whatever autocomplete says. Where CSS
 // masking is supported the field is a plain text box drawn as dots, so no saved-password list appears.
 const maskByCss=useMemo(()=>{try{return typeof CSS!=="undefined"&&CSS.supports("-webkit-text-security","disc")}catch{return false}},[]);const fieldId=useMemo(()=>Math.random().toString(36).slice(2,10),[]);const[showPassword,setShowPassword]=useState(false);const[error,setError]=useState("");const[busy,setBusy]=useState(false);
 const[changeToken,setChangeToken]=useState("");const[newPassword,setNewPassword]=useState("");const[confirmPassword,setConfirmPassword]=useState("");
 const companyLogo=company?.loginLogo||company?.logo||"";
 const submit=async e=>{e.preventDefault();setError("");setBusy(true);try{const u=onAuthenticate?await onAuthenticate(username,password):users.find(x=>String(x.username||"").toLowerCase()===username.trim().toLowerCase()&&x.enabled);if(!u)throw new Error("Invalid username or password.");if(u._mustChangePassword){setChangeToken(u._apiToken);setNewPassword("");setConfirmPassword("");return}onLogin(u);}catch(err){setError(String(err?.message||"Invalid username or password."));}finally{setBusy(false)}};
 // An Administrator reset the password: the temporary password only allows choosing a new one.
 const submitNewPassword=async e=>{e.preventDefault();setError("");if(newPassword.length<4){setError("Use a new password of at least 4 characters.");return}if(newPassword!==confirmPassword){setError("The new passwords do not match.");return}if(newPassword===password){setError("Choose a password that is different from the temporary one.");return}setBusy(true);try{const r=await fetch(centralUsersApi()+"?action=change-password",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",Authorization:`Bearer ${changeToken}`},body:JSON.stringify({current_password:password,new_password:newPassword})});const data=await r.json().catch(()=>null);if(!r.ok||data?.ok!==true)throw new Error(data?.error||`HTTP ${r.status}`);const u=await onAuthenticate(username,newPassword);if(u?._mustChangePassword)throw new Error("The password change was not saved. Please try again.");setChangeToken("");setPassword(newPassword);onLogin(u)}catch(err){setError(String(err?.message||"The password could not be changed."))}finally{setBusy(false)}};
 if(changeToken)return <div className="login-screen"><div className="login-glow login-glow-a"></div><div className="login-glow login-glow-b"></div><div className="login-card login-card-premium"><div className={"login-brand-mark "+(companyLogo?"login-brand-mark-image":"login-brand-mark-fallback")}>{companyLogo?<img src={companyLogo} alt="Company logo"/>:<span>SP</span>}</div><div className="login-brand-name login-company-title">SET A NEW PASSWORD</div><p className="login-change-note">Your password was reset by an Administrator. Choose a new password to continue, at least 4 characters.</p><form onSubmit={submitNewPassword}><label><span>New password</span><div className="login-password-wrap login-input-wrap"><i>●</i><input autoFocus type={showPassword?"text":"password"} value={newPassword} onChange={e=>setNewPassword(e.target.value)} autoComplete="new-password" placeholder="At least 4 characters"/><button type="button" className="login-password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?"Hide":"Show"}</button></div></label><label><span>Confirm new password</span><div className="login-input-wrap"><i>●</i><input type={showPassword?"text":"password"} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} autoComplete="new-password" placeholder="Type it again"/></div></label>{error&&<div className="login-error">⚠ {error}</div>}<button className="login-submit" type="submit" disabled={busy}>{busy?<><span className="login-spinner"></span>Saving…</>:<>Save and sign in <span>→</span></>}</button><button type="button" className="login-change-cancel" onClick={()=>{setChangeToken("");setPassword("");setError("")}} disabled={busy}>Back to sign in</button></form></div></div>;
 return <div className="login-screen"><div className="login-glow login-glow-a"></div><div className="login-glow login-glow-b"></div><div className="login-card login-card-premium"><div className={"login-brand-mark "+(companyLogo?"login-brand-mark-image":"login-brand-mark-fallback")}>{companyLogo?<img src={companyLogo} alt="Company logo"/>:<span>SP</span>}</div><div className="login-brand-name login-company-title">SHINING PEARL TINTED</div><form onSubmit={submit} autoComplete="off"><label><span>Username</span><div className="login-input-wrap"><i>◉</i><input autoFocus name={"u-"+fieldId} value={username} readOnly={!typing.user} onFocus={()=>setTyping(t=>t.user?t:{...t,user:true})} onChange={e=>setUsername(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-lpignore="true" data-1p-ignore placeholder="Enter your username"/></div></label><label><span>Password</span><div className="login-password-wrap login-input-wrap"><i>●</i><input name={"p-"+fieldId} type={maskByCss||showPassword?"text":"password"} className={maskByCss&&!showPassword?"login-masked":undefined} value={password} readOnly={!typing.pass} onFocus={()=>setTyping(t=>t.pass?t:{...t,pass:true})} onChange={e=>setPassword(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-lpignore="true" data-1p-ignore data-form-type="other" placeholder="Enter your password"/><button type="button" className="login-password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?"Hide":"Show"}</button></div></label>{error&&<div className="login-error">⚠ {error}</div>}<button className="login-submit" type="submit" disabled={busy}>{busy?<><span className="login-spinner"></span>Signing in…</>:<>Sign in <span>→</span></>}</button></form><InstallAppButton variant="login"/><div className="login-footer"><span>●</span> Offline-ready business system</div></div></div>
}


function NamedOrders({orders,setOrders,customers,onOpenOrder,setNotice}){
 const refreshOrders=async()=>{const latest=await centralStateRefresh("orders",load("orders",orders));setOrders(Array.isArray(latest)?latest:orders)};
 const[name,setName]=useState("");const[customerId,setCustomerId]=useState(1);const[search,setSearch]=useState("");const nameInputRef=React.useRef(null);
 const visible=orders.filter(o=>String(o.name||o.orderName||"").toLowerCase().includes(search.toLowerCase()));
 const add=async()=>{
   const orderName=name.trim();
   if(!orderName){
     nameInputRef.current?.focus();
     await showActionMessage("Order Name Required","Please enter an order name before creating the new order.","warning");
     return;
   }
   const duplicate=orders.some(o=>String(o.name||o.orderName||"").trim().toLowerCase()===orderName.toLowerCase()&&String(o.status||"Open").toLowerCase()==="open");
   if(duplicate){
     nameInputRef.current?.focus();
     await showActionMessage("Duplicate Order Name","An open order with the same name already exists. Please enter a different order name.","warning");
     return;
   }
   const ok=await showActionConfirm("Confirm New Order",`Create named order "${orderName}"?`,"Yes");
   if(!ok)return;
   const next=[...orders,{id:uid(),name:orderName,customerId,date:new Date().toISOString(),status:"Open",items:[]}];
   try{
     await save("orders",next);
     const latest=await centralStateRefresh("orders",next);
     setOrders(Array.isArray(latest)?latest:next);
     setName("");
     await showActionMessage("Named Order Saved","Named order saved successfully and synchronized with database.");
   }catch(e){
     setNotice?.("Named order could not be saved because the database could not complete the request.");
   }
 };
 const closeOrder=async id=>{const target=orders.find(x=>x.id===id);if(!target)return;const ok=await showActionConfirm("Confirm Order Close",`Close named order "${target.name}"?`,"Yes");if(!ok)return;const next=orders.filter(x=>x.id!==id);try{await save("orders",next);setOrders(next);await showActionMessage("Named Order Closed","Named order closed successfully and synchronized with database.")}catch(e){setNotice?.("Named order could not be closed because the database could not complete the request.")}};
 return <section className="named-orders-page">
  <div className="named-orders-toolbar">
   <div className="named-order-create"><input ref={nameInputRef} placeholder="Order name" value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")add()}}/><select value={customerId} onChange={e=>setCustomerId(Number(e.target.value))}>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" className="primary" onClick={add}>＋ New order</button></div>
   <div className="named-order-search"><ListSearch value={search} onChange={v=>(e=>setSearch(e.target.value))({target:{value:v}})} placeholder={"Search open orders…"}/></div>
  </div>
  <div className="named-orders-card">
   <div className="named-orders-card-head"><div><b>Open orders</b><small>{visible.length} order{visible.length===1?"":"s"}</small></div><button type="button" className="named-orders-refresh" onClick={refreshOrders} title="Refresh orders" aria-label="Refresh orders">↻</button></div>
   <div className="named-orders-table-wrap"><table className="named-orders-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th>Action</th></tr></thead><tbody>{<PagedRows items={visible}>{o=>{const c=customers.find(x=>x.id===o.customerId);return <tr key={o.id}><td><div className="order-name-cell"><span className="order-icon">▤</span><div><b>{o.name}</b><small>#{String(o.id).slice(-6)}</small></div></div></td><td>{c?.name||"Walk-in Customer"}</td><td>{new Date(o.date).toLocaleString("en-MY")}</td><td><span className="order-status">● {o.status||"Open"}</span></td><td><button className="table-action" onClick={()=>onOpenOrder?.(o.id)}>Open in POS</button><button className="table-action" onClick={()=>closeOrder(o.id)}>Close</button></td></tr>}}</PagedRows>}</tbody></table>{!visible.length&&<div className="named-orders-empty"><div>▤</div><b>No named orders</b></div>}</div>
  </div>
 </section>
}
function Field({label,children,wide=false}){return <label className={"settings-field"+(wide?" wide":"")}><span>{label}</span>{children}</label>}
function CashInOutModal({movements,activeUser,onClose,onSave,onCashDrawer}){
 const[type,setType]=useState("In");
 const[amount,setAmount]=useState("");
 const[reason,setReason]=useState("");
 useEffect(()=>{const onKey=e=>{if(e.key==="Escape")onClose();if(e.key==="Enter"&&document.activeElement?.tagName!=="TEXTAREA")e.preventDefault()};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[onClose]);
 const balance=movements.reduce((a,x)=>a+(x.type==="In"?Number(x.amount):-Number(x.amount)),0);
 const save=async()=>{const value=Number(amount);if(!Number.isFinite(value)||value<=0)return;const ok=await showActionConfirm(`Confirm Cash ${type}`,`Record ${type==="In"?"Cash In":"Cash Out"} of RM ${value.toFixed(2)}?`,"Yes");if(!ok)return;const saved=await onSave(type,amount,reason);if(saved){setAmount("");if(Number(amount)>0)setReason("");await showActionMessage(`Cash ${type} Saved`,`Cash ${type==="In"?"In":"Out"} was recorded successfully and synchronized with database.`)}};
 return <div className="sp-cash-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sp-cash-modal-title" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="sp-cash-modal" onMouseDown={e=>e.stopPropagation()}>
   <div className="sp-cash-modal-head"><div><span className="eyebrow">POS / CASH MANAGEMENT</span><h2 id="sp-cash-modal-title">Cash In / Out</h2><small>{activeUser?.name||activeUser?.username||"User"} · {new Date().toLocaleDateString("en-GB")}</small></div><button type="button" className="sp-cash-close" onClick={onClose} aria-label="Close">×</button></div>
   <div className="sp-cash-modal-body">
    <div className="sp-cash-actions"><button type="button" className={type==="In"?"is-active":""} onClick={()=>setType("In")}><span>↓</span><b>Add cash</b></button><button type="button" className={type==="Out"?"is-active is-out":""} onClick={()=>setType("Out")}><span>↑</span><b>Remove cash</b></button><button type="button" className="sp-cash-drawer" onClick={()=>onCashDrawer?.()}><span>▤</span><b>Cash drawer</b></button></div>
    <div className="sp-cash-form-grid"><label><span>Amount</span><input autoFocus type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" onKeyDown={e=>{if(e.key==="Enter")save()}}/></label><label className="wide"><span>Description</span><textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Enter the reason for adding or removing cash..."></textarea></label></div>
    <div className="sp-cash-entry-head"><div><b>Cash entries ({movements.length})</b><small>Current balance: {money(balance)}</small></div><span>{activeUser?.name||activeUser?.username||"User"}</span></div>
    <div className="sp-cash-entry-list">{movements.length?movements.slice(0,50).map(x=><div className="sp-cash-entry" key={x.id}><span className={x.type==="In"?"in":"out"}>{x.type==="In"?"↓":"↑"}</span><div><b>{money(x.amount)} · {x.reason||"<No description>"}</b><small>{x.user||activeUser?.name||activeUser?.username||"User"} @ {new Date(x.date).toLocaleString("en-MY")}</small></div></div>):<div className="sp-cash-empty">No cash entries recorded.</div>}</div>
   </div>
   <div className="sp-cash-modal-foot"><span>Balance <b>{money(balance)}</b></span><div><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={!Number(amount)||Number(amount)<=0} onClick={save}>✓ Save</button></div></div>
  </div>
 </div>
}

function CashInOut({movements,setMovements,setNotice}){const [listQ,setListQ]=useState("");
 const[type,setType]=useState("In");
 const[amount,setAmount]=useState("");
 const[reason,setReason]=useState("");
 const saveMovement=async()=>{
  const value=Number(amount);
  if(!Number.isFinite(value)||value<=0){setNotice("Enter a valid amount for Cash In / Out.");return}
  const ok=await showActionConfirm(`Confirm Cash ${type}`,`Record ${type==="In"?"Cash In":"Cash Out"} of RM ${value.toFixed(2)}?`,"Yes");
  if(!ok)return;
  const row={id:uid(),date:new Date().toISOString(),type,amount:value,reason:reason.trim()||"Manual cash movement"};
  const next=[row,...movements];
  try{await persist("cashMovements",next,setMovements);setAmount("");setReason("");await showActionMessage(`Cash ${type} Saved`,`Cash ${type==="In"?"In":"Out"} was recorded successfully and synchronized with database.`)}catch(e){setNotice(`Cash ${type} could not be recorded because the database could not complete the request.`)}
 };
 const balance=movements.reduce((a,x)=>a+(x.type==="In"?Number(x.amount):-Number(x.amount)),0);
 return <section className="content"><div className="panel"><div className="toolbar"><div><div className="eyebrow">MANAGEMENT</div><h2>Cash In / Out</h2><small>Record non-sales cash movements for the current business day.</small></div><div className="cards"><Card t="Cash balance" v={money(balance)}/></div></div><div className="settings-grid">
  <label className="settings-field"><span>Type</span><select value={type} onChange={e=>setType(e.target.value)}><option>In</option><option>Out</option></select></label>
  <label className="settings-field"><span>Amount</span><input type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00"/></label>
  <label className="settings-field wide"><span>Reason</span><input value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Petty cash, cash deposit, expense"/></label>
 </div><button className="primary" onClick={saveMovement}>＋ Record Cash {type}</button><div className="table-wrap" style={{marginTop:16}}><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table><thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Reason</th></tr></thead><tbody>{<PagedRows items={movements} query={listQ}>{x=><tr key={x.id}><td>{new Date(x.date).toLocaleString("en-MY")}</td><td>{x.type}</td><td>{money(x.amount)}</td><td>{x.reason}</td></tr>}</PagedRows>}</tbody></table>{!movements.length&&<Empty text="No cash movements recorded."/>}</div></div></section>
}
function CreditPayments({sales,setSales,paymentTypes,setNotice}){const [listQ,setListQ]=useState("");
 const[amounts,setAmounts]=useState({});
 const unpaid=sales.filter(s=>!s.voided&&!s.refunded&&!s.paid&&Number(s.total||0)>Number(s.paymentAmount||0));
 const collect=async(sale)=>{
  const amount=Number(amounts[sale.id]||0);
  const outstanding=Math.max(0,Number(sale.total||0)-Number(sale.paymentAmount||0));
  if(!Number.isFinite(amount)||amount<=0||amount>outstanding){setNotice("Enter a payment amount not greater than the outstanding balance.");return}
  const pt=paymentTypes.find(x=>x.enabled&&x.name!=="Unpaid")||paymentTypes.find(x=>x.enabled)||paymentTypes[0];
  const newPaid=Number(sale.paymentAmount||0)+amount;
  const fullyPaid=newPaid>=Number(sale.total||0);
  const entry={paymentTypeId:pt?.id,payment:pt?.name||"Cash",amount,paid:true,date:new Date().toISOString(),creditPayment:true};
  const next=sales.map(x=>x.id===sale.id?{...x,paymentAmount:newPaid,paid:fullyPaid,payments:[...(x.payments||[]),entry],creditPayments:[...(x.creditPayments||[]),entry]}:x);
  try{await persist("sales",next,setSales);setAmounts(a=>({...a,[sale.id]:""}));setNotice(`Credit payment recorded for ${sale.no}.`);}catch(e){setNotice("Credit payment could not be recorded because the database could not complete the request.");}
 };
 return <section className="content"><div className="panel"><div className="eyebrow">MANAGEMENT</div><h2>Credit payments</h2><p>Collect outstanding balances from unpaid POS sales.</p><div className="table-wrap"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table><thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Paid</th><th>Outstanding</th><th>Payment</th><th>Action</th></tr></thead><tbody>{<PagedRows items={unpaid} query={listQ}>{s=>{const outstanding=Math.max(0,Number(s.total||0)-Number(s.paymentAmount||0));return <tr key={s.id}><td>{s.no}</td><td>{s.customerName||s.customer||s.customerId||"Walk-in"}</td><td>{money(s.total)}</td><td>{money(s.paymentAmount||0)}</td><td><b>{money(outstanding)}</b></td><td><input type="number" min="0" max={outstanding} step="0.01" value={amounts[s.id]??outstanding} onChange={e=>setAmounts(a=>({...a,[s.id]:e.target.value}))}/></td><td><button onClick={()=>collect(s)}>Collect</button></td></tr>}}</PagedRows>}</tbody></table>{!unpaid.length&&<Empty text="No outstanding credit payments."/>}</div></div></section>
}
function Reports({activeUser}){
 return <ReportingPage canView={isPermissionAllowed(activeUser,"manageReports")} apiBase={centralReportsApi()} headers={apiHeaders} outlet={activeOutletId()}/>;
}
function EndOfDay({sales,businessDay,paymentTypes,activeUser,orders,cashMovements,setCashMovements,setSales,setBusinessDay,setNotice,onClose}){
 const [tab,setTab]=useState("End of day");
 const [option,setOption]=useState("");
 const [busy,setBusy]=useState(false);
 const [reports,setReports]=useState(()=>load("zReports",[]));
 useEffect(()=>{let alive=true;(async()=>{try{const latest=await centralStateRefresh("zReports",load("zReports",[]));if(alive&&Array.isArray(latest))setReports(latest);}catch(e){console.warn("Z report refresh failed",e?.message||e)}})();return()=>{alive=false}},[]);
 const active=sales.filter(s=>!s.voided&&!s.refunded);
 const openOrders=orders.filter(o=>String(o.status||"Open").toLowerCase()==="open");
 const userName=activeUser?.name||activeUser?.username||"User";
 const currentUserSales=active.filter(s=>{
  const owner=s.userName||s.cashier||s.user||"";
  return !owner||owner===userName;
 });
 const baseSales=currentUserSales.length?currentUserSales:active;
 const cashSales=baseSales.filter(s=>s.payment==="Cash"||Array.isArray(s.payments)&&s.payments.some(p=>p.payment==="Cash"));
 const tenderRows=paymentTypes.filter(p=>p.enabled!==false).map(p=>{
  const rows=baseSales.filter(s=>s.payment===p.name||(Array.isArray(s.payments)&&s.payments.some(x=>x.payment===p.name)));
  const amount=rows.reduce((sum,s)=>sum+(Array.isArray(s.payments)&&s.payments.length?s.payments.filter(x=>x.payment===p.name&&!isDepositPayment(x)).reduce((a,x)=>a+Number(x.amount||0),0):Number(s.total||0)),0);
  return {name:p.name,count:rows.length,amount};
 });
 const total=baseSales.reduce((a,s)=>a+Number(s.total||0),0);
 const cashTotal=cashSales.reduce((a,s)=>a+(Array.isArray(s.payments)&&s.payments.length?s.payments.filter(x=>x.payment==="Cash"&&!isDepositPayment(x)).reduce((q,x)=>q+Number(x.amount||0),0):Number(s.total||0)),0);
 const totalTax=baseSales.reduce((a,s)=>a+Number(s.tax||0),0);
 const totalDiscount=baseSales.reduce((a,s)=>a+Number(s.discount||0),0);
 const nonCashTotal=tenderRows.filter(x=>String(x.name||"").trim().toLowerCase()!=="cash").reduce((a,x)=>a+Number(x.amount||0),0);
 const formatDate=d=>new Date(d).toLocaleDateString("en-GB");
 const createReport=async()=>({id:uid(),number:await centralNextDocumentCounter("ZReport"),date:new Date().toISOString(),user:userName,total,totalTax,totalDiscount,cashTotal,nonCashTotal,expectedCash:cashTotal,transactions:baseSales.length,tenders:tenderRows,status:"CLOSED",businessDate:businessDay?.date||localDate()});
 const persistReports=async next=>{await save("zReports",next);setReports(next)};
 const cashOutUser=async()=>{
  if(!baseSales.length){setNotice("No completed transactions to cash out.");return}
  const row={id:uid(),date:new Date().toISOString(),type:"Out",amount:cashTotal,reason:`End of day cash out - ${userName}`,user:userName};
  const next=[row,...cashMovements];try{await save("cashMovements",next);setCashMovements(next);setNotice(`${userName} cashed out successfully.`);setOption("")}catch{setNotice("Cash out could not be completed because the database could not complete the request.")}
 };
 const cashOutAll=async()=>{
  if(!active.length){setNotice("No completed transactions to cash out.");return}
  const allCash=active.reduce((sum,s)=>sum+(Array.isArray(s.payments)&&s.payments.length?s.payments.filter(x=>x.payment==="Cash"&&!isDepositPayment(x)).reduce((a,x)=>a+Number(x.amount||0),0):(s.payment==="Cash"?Number(s.total||0):0)),0);
  const row={id:uid(),date:new Date().toISOString(),type:"Out",amount:allCash,reason:"End of day cash out - all users",user:userName};
  const next=[row,...cashMovements];try{await save("cashMovements",next);setCashMovements(next);setNotice("All users successfully cashed out.");setOption("")}catch{setNotice("Cash out could not be completed because the database could not complete the request.")}
 };
 const closeRegister=async()=>{
  if(openOrders.length){setNotice("There are users with open orders! All orders must be closed before closing the day.");return}
  setBusy(true);
  try{const report=await createReport();const nextReports=[report,...reports];await persistReports(nextReports);const closed={...businessDay,open:false,closedAt:new Date().toISOString(),lastZReport:report.number};await save("businessDay",closed);setBusinessDay(closed);setNotice("Register successfully closed");setOption("")}catch{setNotice("Register could not be closed because the database could not complete the request.")}finally{setBusy(false)}
 };
 const continueAction=async()=>{if(option==="user")await cashOutUser();else if(option==="all")await cashOutAll();else if(option==="close")await closeRegister();};
 const printReport=report=>{if(!report)return;window.print();};
 return <section className="eod-page">
  <div className="eod-shell">
   <div className="eod-head"><div><div className="eyebrow">POS / CLOSING</div><h2>End of day</h2><p>{userName} · {formatDate(new Date())} · {businessDay.open?"Business day open":"Business day closed"}</p></div><button className="eod-close" onClick={onClose||(()=>{})} aria-label="Close">×</button></div>
   <div className="eod-alert"><span>!</span><div><b>Printer status</b><small>Printer is disabled or not selected. Reports may not be printed.</small></div></div>
   <div className="eod-tabs"><button className={tab==="End of day"?"active":""} onClick={()=>setTab("End of day")}>End of day</button><button className={tab==="History"?"active":""} onClick={()=>setTab("History")}>History</button></div>
   {tab==="End of day"&&<div className="eod-body">
    <div className="eod-section-title">Select cash out option</div>
    <div className="eod-options">
      <button className={option==="user"?"selected":""} onClick={()=>setOption("user")}><span>♟</span><b>Cash out</b><small>{userName}</small></button>
      <button className={option==="all"?"selected":""} onClick={()=>setOption("all")}><span>♟♟</span><b>Cash out all users</b><small>All active users</small></button>
      <button className={option==="close"?"selected":""} onClick={()=>setOption("close")}><span>⇥</span><b>Close register</b><small>Create Z report & close business day</small></button>
      <button className="eod-report" onClick={()=>{const r=reports[0]||createReport();printReport(r)}}><span>×</span><b>REPORT</b><small>Print latest Z report</small></button>
    </div>
    <div className="eod-summary-grid">
      <div className="eod-summary-card"><small>Open transactions</small><strong>{openOrders.length}</strong><span>{openOrders.length?"Must be closed before register close":"Ready to close"}</span></div>
      <div className="eod-summary-card"><small>Transactions</small><strong>{baseSales.length}</strong><span>Current user / shift</span></div>
      <div className="eod-summary-card"><small>Day total</small><strong>{money(total)}</strong><span>Sales for this closing</span></div>
      <div className="eod-summary-card"><small>Cash</small><strong>{money(cashTotal)}</strong><span>Cash tender total</span></div>
    </div>
    <div className="eod-tender-panel"><div className="eod-panel-head"><b>Tender types</b><span>{baseSales.length} transactions</span></div>{tenderRows.map(x=><div className="eod-tender-row" key={x.name}><span>{x.name}</span><small>{x.count} transaction{x.count===1?"":"s"}</small><b>{money(x.amount)}</b></div>)}</div>
    {option==="close"&&openOrders.length>0&&<div className="eod-warning"><b>Open orders</b><span>There are users with open orders. All orders must be closed before closing the day.</span></div>}
   </div>}
   {tab==="History"&&<div className="eod-history"><div className="eod-info">ⓘ <span>Use the list below to select and print a copy of any previously generated Z report.</span></div><div className="eod-history-toolbar"><b>{reports.length?`${formatDate(reports[reports.length-1].date)} - ${formatDate(reports[0].date)}`:"No reports yet"}</b><div><button disabled={!reports.length} onClick={()=>printReport(reports[0])}>▣ Print</button><button disabled={!reports.length} onClick={()=>{if(!reports.length)return;const r=reports[0];const tenders=(r.tenders||[]).map(x=>[x.name,Number(x.count||0),Number(Number(x.amount||0).toFixed(2))]);saveExcelTable(`Z-Report-${String(r.number).padStart(4,"0")}`,["Tender type","Transactions","Amount"],[...tenders,[],["Z Report",String(r.number),""],["Date",new Date(r.date).toLocaleString("en-GB"),""],["User",r.user||"User",""],["Total","",Number(Number(r.total||0).toFixed(2))]],{sheet:"Z Report",text:[0],money:[2]}).catch(e=>window.alert("Save failed: "+(e?.message||e)))}}>⌁ Save</button></div></div><div className="eod-history-table"><div className="eod-history-head"><span>Number</span><span>Date</span><span>User</span><span>Total</span><span>Action</span></div>{reports.length?reports.map(r=><div className="eod-history-row" key={r.id}><span>{String(r.number).padStart(4,"0")}</span><span>{new Date(r.date).toLocaleString("en-GB")}</span><span>{r.user||"User"}</span><span>{money(r.total)}</span><button onClick={()=>printReport(r)}>Print</button></div>):<div className="eod-empty">No Z reports generated yet.</div>}</div></div>}
   <div className="eod-foot"><span>{option?`Selected: ${option==="user"?"Cash out":option==="all"?"Cash out all users":"Close register"}`:"Choose one of the options above to continue"}</span><div><button className="eod-cancel" onClick={onClose||(()=>{})}>Cancel</button><button className="eod-continue" disabled={!option||busy} onClick={continueAction}>✓ Continue</button></div></div>
  </div>
 </section>
}
function XZ({sales,businessDay,paymentTypes}){
 const active=sales.filter(s=>!s.voided&&!s.refunded);const total=active.reduce((a,s)=>a+Number(s.total||0),0);const cash=active.filter(s=>s.payment==="Cash").reduce((a,s)=>a+Number(s.total||0),0);
 return <section className="content"><div className="panel"><div className="eyebrow">END OF DAY</div><h2>X / Z Report</h2><p>Current business-day totals.</p><div className="cards"><Card t="Transactions" v={active.length}/><Card t="Total sales" v={money(total)}/><Card t="Cash sales" v={money(cash)}/><Card t="Business day" v={businessDay.open?"OPEN":"CLOSED"}/></div><Table cols={["Payment type","Transactions","Amount"]} rows={paymentTypes.map(p=>{const a=active.filter(s=>s.payment===p.name);return [p.name,a.length,money(a.reduce((x,s)=>x+Number(s.total||0),0))]})}/></div></section>
}
function MyCompany({company,setCompany,activeUser}){
 const resetRequest=async(action,payload)=>{
  await centralWriteQueue.catch(()=>{});await centralRelationalQueue.catch(()=>{});
  const r=await fetch(centralDatabaseApi().replace(/database\.php$/,"database-reset.php"),{method:"POST",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({...payload,action,outlet_id:activeOutletId()})});
  const data=await r.json().catch(()=>null);if(!r.ok||data?.ok===false){const e=new Error(data?.error||`Reset response unavailable (HTTP ${r.status}).`);e.status=r.status;throw e;}return data;
 };
 const resetComplete=async(receipt)=>{
  const prefix=`sp_outlet_${String(receipt.outlet_id)}_`;
  for(const key of Object.keys(localStorage))if(key.startsWith(prefix))localStorage.removeItem(key);
  sessionStorage.setItem("sp_last_reset_receipt",JSON.stringify(receipt));
  Object.keys(localStorage).filter(k=>k.startsWith(POS_DRAFT_PREFIX)).forEach(k=>localStorage.removeItem(k));
  await showActionMessage("Outlet reset completed",`Verified backup: ${receipt.backup_file}. Sign in again before continuing.`);
  sessionStorage.removeItem("sp_api_token");sessionStorage.removeItem("sp_auth");sessionStorage.removeItem("sp_auth_version");window.__spLeaveOk=true;window.location.reload();
 };

 const[draft,setDraft]=useState(()=>({...company}));
 const[tab,setTab]=useState("General");
 useEffect(()=>{
  let cancelled=false;
  (async()=>{
   try{
    const r=await centralSettingsRequest("all",{outlet_id:activeOutletId()});
    const fromDb=r?.company;
    if(!cancelled&&fromDb&&typeof fromDb==="object"&&Object.keys(fromDb).length){
     setCompany(prev=>({...prev,...fromDb}));
     setDraft(prev=>({...prev,...fromDb}));
     try{cacheSetJSON("company",JSON.stringify({...company,...fromDb}));}catch{}
    }
   }catch{}
  })();
  return()=>{cancelled=true};
 },[]);
 const[logoName,setLogoName]=useState("");
 const[loginLogoName,setLoginLogoName]=useState("");
 const[message,setMessage]=useState("");
 useEffect(()=>setDraft({...company}),[company]);
 const update=(key,value)=>setDraft(v=>({...v,[key]:value}));
 const saveCompany=async()=>{const ok=await showActionConfirm("Confirm Company Update","Save company information and logo changes?","Yes");if(!ok)return;try{const r=await centralSettingsRequest("company",{outlet_id:activeOutletId(),company:{...draft}});const saved=r?.company||draft;setCompany(saved);setDraft(saved);try{cacheSetJSON("company",JSON.stringify(saved));}catch{}await showActionMessage("Company Information Saved","Company information saved successfully and synchronized with database.");setTimeout(()=>setMessage(""),2600)}catch(e){setMessage("Company information could not be saved because the database could not complete the request.")}};
 const removeLogo=()=>{update("logo","");setLogoName("")};
 const handleLogo=e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){setMessage("Please select an image file.");return}if(file.size>2*1024*1024){setMessage("Logo image must be 2 MB or smaller.");return}const reader=new FileReader();reader.onload=()=>{update("logo",String(reader.result||""));setLogoName(file.name)};reader.readAsDataURL(file)};
 const handleLoginLogo=e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){setMessage("Please select an image file.");return}if(file.size>2*1024*1024){setMessage("Login logo image must be 2 MB or smaller.");return}const reader=new FileReader();reader.onload=()=>{update("loginLogo",String(reader.result||""));setLoginLogoName(file.name)};reader.readAsDataURL(file)};
 const removeLoginLogo=()=>{update("loginLogo","");setLoginLogoName("")};
 const addressFields=[
  ["streetName","Street"],["buildingNumber","Building number"],["additionalStreetName","Additional street name"],["plotIdentification","Plot identification"],
  ["district","District"],["postalCode","Postal code"],["city","City"],["state","State / Province"],["country","Country"]
 ];
 return <section className="my-company-page">
  <div className="company-shell company-shell-ar">
   <div className="company-topbar">
    <div><div className="eyebrow">BUSINESS PROFILE</div><h2>My company</h2><p>Company information used on receipts, invoices and business documents.</p></div>
    <div className="company-top-actions"><span className="company-status"><i></i> Local data</span>{tab!=="Reset database"&&<button className="company-save" title="Save company details" onClick={saveCompany}><span>Save</span></button>}</div>
   </div>
   <div className="company-tabs company-tabs-ar">
    {["General","Address","Logo","Login screen logo","Bank details",...(activeUser?.role==="Administrator"?["Reset database"]:[])].map(x=><button key={x} type="button" className={tab===x?"active":""} onClick={()=>setTab(x)}>{x}</button>)}
   </div>
   {tab==="Reset database"&&activeUser?.role==="Administrator"&&<DatabaseReset request={resetRequest} onComplete={resetComplete}/>}
   {message&&<div className="company-message">✓ {message}</div>}
   {tab==="General"&&<div className="company-body company-general-layout">
    <div className="company-form-block">
     <div className="company-section-title">Company information</div>
     <div className="company-grid company-grid-ar">
      <label>Company name<input value={draft.name||""} onChange={e=>update("name",e.target.value)} placeholder="Company name"/></label>
      <label>Tax number<input value={draft.taxNumber||""} onChange={e=>update("taxNumber",e.target.value)} placeholder="Tax number"/></label>
      <label>Phone<input value={draft.phoneNumber||""} onChange={e=>update("phoneNumber",e.target.value)} placeholder="Phone number"/></label>
      <label>Email<input type="email" value={draft.email||""} onChange={e=>update("email",e.target.value)} placeholder="Email address"/></label>
     </div>
     <div className="company-section-title">Receipt / document identity</div>
     <div className="company-grid company-grid-ar">
      <label>Document company name<input value={draft.name||""} onChange={e=>update("name",e.target.value)}/></label>
      <label>Country<select value={draft.country||"Malaysia"} onChange={e=>update("country",e.target.value)}><option>Malaysia</option><option>Singapore</option><option>Thailand</option><option>Indonesia</option><option>Other</option></select></label>
     </div>
     <div className="company-section-title">Address</div>
     <div className="company-grid company-grid-ar">
      {addressFields.slice(0,4).map(([k,l])=><label key={k}>{l}<input value={draft[k]||""} onChange={e=>update(k,e.target.value)}/></label>)}
     </div>
    </div>
    <div className="company-side-card">
     <div className="company-side-title">Company logo</div>
     <div className="company-logo-mini">{draft.logo?<img src={draft.logo} alt="Company logo"/>:<div className="logo-placeholder"><b>SP</b><span>No logo added</span></div>}</div>
     <label className="logo-add logo-add-ar">＋ Add logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogo}/></label>
     <button type="button" className="logo-remove-ar" disabled={!draft.logo} onClick={removeLogo}>Remove logo</button>
     <small>PNG, JPG, WEBP or SVG · Maximum 2 MB</small>
    </div>
   </div>}
   {tab==="Address"&&<div className="company-body"><div className="company-section-title">Business address</div><div className="company-grid company-grid-ar">{addressFields.map(([k,l])=><label key={k}>{l}<input value={draft[k]||""} onChange={e=>update(k,e.target.value)} /></label>)}</div></div>}
   {tab==="Logo"&&<div className="company-body company-logo-tab"><div className="company-section-title">Company logo</div><div className="company-logo-large">{draft.logo?<img src={draft.logo} alt="Company logo"/>:<div className="logo-placeholder large"><b>SP</b><span>Add your company logo</span></div>}</div><div className="logo-actions logo-actions-ar"><label className="logo-add logo-add-ar">＋ Add logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogo}/></label><button type="button" className="logo-remove-ar" disabled={!draft.logo} onClick={removeLogo}>Remove</button></div>{logoName&&<div className="logo-file-name">Selected: {logoName}</div>}<p className="company-help">The logo is stored locally with this SP-Manager installation and can be used on receipts and business documents.</p></div>}
   {tab==="Login screen logo"&&<div className="company-body company-logo-tab company-login-logo-tab"><div className="company-section-title">Login screen logo</div><p className="company-help company-login-intro">Set a separate logo for the SP-Manager login screen. If no login logo is set, the Company logo will be used automatically.</p><div className="company-logo-large company-login-logo-preview">{draft.loginLogo?<img src={draft.loginLogo} alt="Login screen logo"/>:draft.logo?<img src={draft.logo} alt="Company logo fallback"/>:<div className="logo-placeholder large"><b>SP</b><span>No login logo set</span></div>}</div><div className="logo-actions logo-actions-ar"><label className="logo-add logo-add-ar">＋ Add login logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLoginLogo}/></label><button type="button" className="logo-remove-ar" disabled={!draft.loginLogo} onClick={removeLoginLogo}>Remove</button></div>{loginLogoName&&<div className="logo-file-name">Selected: {loginLogoName}</div>}<p className="company-help">Recommended: transparent PNG or SVG · Maximum 2 MB</p></div>}
   {tab==="Bank details"&&<div className="company-body"><div className="company-section-title">Bank information</div><div className="company-grid company-grid-ar"><label className="wide">Bank account number<input value={draft.bankAccountNumber||""} onChange={e=>update("bankAccountNumber",e.target.value)} /></label><label className="wide">Bank details<textarea value={draft.bankDetails||""} onChange={e=>update("bankDetails",e.target.value)} placeholder="Bank name, branch and payment details"/></label></div></div>}
   {tab!=="Reset database"&&<div className="company-footer"><span>Changes are not applied until you press the <b>Save</b> button above.</span><span className="company-save-note">All company and logo changes are saved together.</span></div>}
  </div>
 </section>
}
function OutletManagement({onBack}){
 const blank={id:0,outlet_code:"",outlet_name:"",address:"",phone:"",email:"",active:true};
 const[outlets,setOutlets]=useState([]);
 const[editing,setEditing]=useState(null);
 const[loading,setLoading]=useState(true);
 const[saving,setSaving]=useState(false);
 const[query,setQuery]=useState("");
 const[productTarget,setProductTarget]=useState(null);
 const[sourceOutletId,setSourceOutletId]=useState("");
 const[sourceProducts,setSourceProducts]=useState([]);
 const[selectedProducts,setSelectedProducts]=useState(new Set());
 const[productQuery,setProductQuery]=useState("");
 const[productsLoading,setProductsLoading]=useState(false);
 const[productSaving,setProductSaving]=useState(false);
 const loadOutlets=async()=>{setLoading(true);try{const r=await centralOutletsRequest("list");setOutlets(Array.isArray(r?.outlets)?r.outlets:[]);}catch(e){await showActionMessage("Database Error","Outlet data could not be loaded from the database. Please try again.");}finally{setLoading(false)}};
 useEffect(()=>{loadOutlets()},[]);
 const visible=outlets.filter(o=>{const text=[o.outlet_code,o.outlet_name,o.address,o.phone,o.email].join(" ").toLowerCase();return text.includes(query.trim().toLowerCase())});
 const saveOutlet=async()=>{if(!editing)return;const isEdit=Boolean(editing.id);const ok=await showActionConfirm(isEdit?"Confirm Outlet Update":"Confirm Outlet Save",isEdit?`Update outlet "${editing.outlet_name||editing.outlet_code}"?`:`Save outlet "${editing.outlet_name||editing.outlet_code}"?`);if(!ok)return;setSaving(true);try{const r=await centralOutletsRequest("save",{outlet:{...editing,outlet_code:String(editing.outlet_code||"").trim().toUpperCase(),outlet_name:String(editing.outlet_name||"").trim()}});const saved=r?.outlet;if(!saved)throw new Error("Database did not return the saved outlet.");setEditing(null);await loadOutlets();await showActionMessage(isEdit?"Outlet Updated":"Outlet Saved",`Outlet ${isEdit?"updated":"saved"} successfully and synchronized with database.`);}catch(e){await showActionMessage(isEdit?"Outlet Update Failed":"Outlet Save Failed","The database could not complete the outlet request. Please check the information and try again.");}finally{setSaving(false)}};
 const toggle=async o=>{const target=!o.active;const ok=await showActionConfirm(target?"Confirm Outlet Activation":"Confirm Outlet Deactivation",`${target?"Activate":"Deactivate"} outlet "${o.outlet_name}"?`);if(!ok)return;try{await centralOutletsRequest("set-status",{id:o.id,active:target});await loadOutlets();await showActionMessage(target?"Outlet Activated":"Outlet Deactivated",`Outlet ${target?"activated":"deactivated"} successfully and synchronized with database.`);}catch(e){await showActionMessage("Outlet Status Update Failed","The database could not complete the outlet status change. Please check the outlet users and try again.")}};
 
 const loadSourceProducts=async outletValue=>{
   if(!outletValue){setSourceProducts([]);return;}
   const source=outlets.find(o=>String(o.id)===String(outletValue));
   if(!source){setSourceProducts([]);return;}
   setProductsLoading(true);setSelectedProducts(new Set());
   try{
     const r=await centralProductsRequest("list",{outlet_id:source.outlet_code||source.id});
     const list=Array.isArray(r?.products)?r.products.map(p=>centralProductToApp(p)).filter(Boolean):[];
     setSourceProducts(list);
   }catch(e){setSourceProducts([]);await showActionMessage("Product Loading Failed","Products for the selected source outlet could not be loaded from the database.");}
   finally{setProductsLoading(false)}
 };
 const filteredSourceProducts=sourceProducts.filter(p=>{
   const text=[p.code,p.name,p.barcode,p.category,p.group].join(" ").toLowerCase();
   return text.includes(productQuery.trim().toLowerCase());
 });
 const allVisibleSelected=filteredSourceProducts.length>0&&filteredSourceProducts.every(p=>selectedProducts.has(String(p.id)));
 const toggleSourceProduct=id=>setSelectedProducts(prev=>{const n=new Set(prev);const k=String(id);if(n.has(k))n.delete(k);else n.add(k);return n});
 const toggleAllVisible=()=>setSelectedProducts(prev=>{const n=new Set(prev);if(allVisibleSelected)filteredSourceProducts.forEach(p=>n.delete(String(p.id)));else filteredSourceProducts.forEach(p=>n.add(String(p.id)));return n});
 const copySelectedProducts=async()=>{
   if(!productTarget)return;
   const source=outlets.find(o=>String(o.id)===String(sourceOutletId));
   const chosen=sourceProducts.filter(p=>selectedProducts.has(String(p.id)));
   if(!source||!chosen.length){await showActionMessage("Assign Products","Select at least one product to assign to the outlet.");return}
   const ok=await showActionConfirm("Confirm Product Assignment",`Copy ${chosen.length} product${chosen.length>1?"s":""} from "${source.outlet_name}" to "${productTarget.outlet_name}"? Target stock will start at 0.`);
   if(!ok)return;
   setProductSaving(true);
   try{
     let success=0;
     const failed=[];
     for(const product of chosen){
       const payload={...product,id:0,outlet_id:undefined,categoryId:null,groupId:null,category_id:null,group_id:null,supplierId:"",stock:0,barcodes:Array.isArray(product.barcodes)?[...product.barcodes]:[],_skipBarcodeRelations:true};
       try{
         await centralProductsRequest("save",{outlet_id:productTarget.outlet_code||productTarget.id,product:payload});
         success++;
       }catch(err){failed.push(`${product.code||product.name}: ${err?.message||"database error"}`)}
     }
     try{
       await centralOutletProvision(source.id,productTarget.id);
     }catch(err){
       failed.push(`Payment types: ${err?.message||"could not provision"}`);
     }
     await loadOutlets();
     setProductTarget(null);
     setSourceProducts([]);setSelectedProducts(new Set());
     if(failed.length){await showActionMessage("Product Assignment Completed",`${success} product${success!==1?"s":""} assigned successfully. ${failed.length} product${failed.length>1?"s":""} could not be assigned.`)}
     else{await showActionMessage("Products Assigned",`${success} product${success!==1?"s":""} copied to ${productTarget.outlet_name} successfully. Target stock starts at 0.`)}
   }catch(e){await showActionMessage("Product Assignment Failed","The database could not complete the product assignment. No local product changes were applied.");}
   finally{setProductSaving(false)}
 };
 const activeCount=outlets.filter(o=>o.active).length;
 return <section className="outlet-management-page">
   <div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Outlets"><DrTool icon="back" label="Back to Management" onClick={onBack}/><span className="dr-sep"/><DrTool icon="add" label="New outlet" onClick={()=>setEditing({...blank})}/></div>
   <div className="outlet-summary"><div><span>Total outlets</span><b>{outlets.length}</b></div><div><span>Active outlets</span><b>{activeCount}</b></div><div><span>Inactive outlets</span><b>{outlets.length-activeCount}</b></div></div>
   <div className="outlet-toolbar"><div className="outlet-search"><ListSearch value={query} onChange={v=>(e=>setQuery(e.target.value))({target:{value:v}})} placeholder={"Search outlet code, name, phone or email..."}/></div><button type="button" className="outlet-refresh" onClick={loadOutlets} disabled={loading}>↻ Refresh</button></div>
   <div className="outlet-table-card">{loading?<div className="outlet-empty">Loading outlets...</div>:visible.length===0?<div className="outlet-empty"><div className="outlet-empty-icon">▤</div><b>No outlets found</b><span>{query?"Try a different search term.":"Create your first outlet to begin outlet management."}</span></div>:<table><thead><tr><th>Outlet</th><th>Contact</th><th>Status</th><th>Users</th><th>Products</th><th>Sales</th><th>Actions</th></tr></thead><tbody>{<PagedRows items={visible}>{o=><tr key={o.id}><td><div className="outlet-name-cell"><b>{o.outlet_name}</b><span>{o.outlet_code}</span></div></td><td><div className="outlet-contact-cell"><span>{o.phone||"—"}</span><span>{o.email||"—"}</span></div></td><td><span className={o.active?"outlet-status active":"outlet-status inactive"}>{o.active?"Active":"Inactive"}</span></td><td>{o.user_count??0}</td><td>{o.product_count??0}</td><td>{o.sales_count??0}</td><td><div className="outlet-actions"><button type="button" onClick={()=>setEditing({...blank,...o})}>Edit</button><button type="button" className={o.active?"danger-outline":"success-outline"} onClick={()=>toggle(o)}>{o.active?"Deactivate":"Activate"}</button></div></td></tr>}</PagedRows>}</tbody></table>}</div>
   {editing&&<div className="outlet-modal-backdrop"><div className="outlet-modal" role="dialog" aria-modal="true"><div className="outlet-modal-head"><div><div className="eyebrow">OUTLET PROFILE</div><h3>{editing.id?"Edit outlet":"New outlet"}</h3></div><button type="button" className="outlet-modal-close" onClick={()=>setEditing(null)}>×</button></div><div className="outlet-form-grid"><label>Outlet Code*<input value={editing.outlet_code} onChange={e=>setEditing(v=>({...v,outlet_code:e.target.value.toUpperCase()}))} placeholder="e.g. SP02" /></label><label>Outlet Name*<input value={editing.outlet_name} onChange={e=>setEditing(v=>({...v,outlet_name:e.target.value}))} placeholder="e.g. Shining Pearl Tinted Shah Alam" /></label><label className="wide">Address<textarea value={editing.address||""} onChange={e=>setEditing(v=>({...v,address:e.target.value}))} rows={3} placeholder="Full outlet address" /></label><label>Phone<input value={editing.phone||""} onChange={e=>setEditing(v=>({...v,phone:e.target.value}))} placeholder="03-xxxx xxxx" /></label><label>Email<input value={editing.email||""} onChange={e=>setEditing(v=>({...v,email:e.target.value}))} placeholder="outlet@example.com" /></label><label className="outlet-checkbox"><input type="checkbox" checked={editing.active!==false} onChange={e=>setEditing(v=>({...v,active:e.target.checked}))}/><span>Outlet active</span></label></div><div className="outlet-modal-foot"><button type="button" className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button type="button" className="primary" disabled={saving||!editing.outlet_code.trim()||!editing.outlet_name.trim()} onClick={saveOutlet}>{saving?"Saving...":"Save outlet"}</button></div></div></div>}
   {productTarget&&<div className="outlet-modal-backdrop outlet-product-backdrop"><div className="outlet-modal outlet-product-modal" role="dialog" aria-modal="true"><div className="outlet-modal-head"><div><div className="eyebrow">PRODUCT ASSIGNMENT</div><h3>{productTarget.outlet_name}</h3><p>Copy products from another outlet into this outlet. New stock starts at 0.</p></div><button type="button" className="outlet-modal-close" onClick={()=>{setProductTarget(null);setSourceProducts([]);setSelectedProducts(new Set())}}>×</button></div><div className="outlet-product-toolbar"><label>Source outlet<select value={sourceOutletId} onChange={e=>{setSourceOutletId(e.target.value);loadSourceProducts(e.target.value)}}><option value="">Select source outlet</option>{outlets.filter(o=>Number(o.id)!==Number(productTarget.id)&&o.active!==false).map(o=><option key={o.id} value={o.id}>{o.outlet_code} — {o.outlet_name}</option>)}</select></label><label>Search products<ListSearch value={productQuery} onChange={v=>(e=>setProductQuery(e.target.value))({target:{value:v}})} placeholder={"Search code, name, barcode, group..."}/></label><button type="button" className="secondary" onClick={toggleAllVisible} disabled={!filteredSourceProducts.length}>{allVisibleSelected?"Clear visible":"Select visible"}</button></div><div className="outlet-product-summary"><span>{selectedProducts.size} selected</span><span>{sourceProducts.length} source product{sourceProducts.length!==1?"s":""}</span></div><div className="outlet-product-list">{!sourceOutletId?<div className="outlet-empty">Select a source outlet.</div>:productsLoading?<div className="outlet-empty">Loading source products...</div>:filteredSourceProducts.length===0?<div className="outlet-empty"><b>No products found</b><span>{productQuery?"Try a different search term.":"The source outlet has no products available."}</span></div>:filteredSourceProducts.map(p=><label className="outlet-product-row" key={p.id}><input type="checkbox" checked={selectedProducts.has(String(p.id))} onChange={()=>toggleSourceProduct(p.id)}/><span className="outlet-product-main"><b>{p.name||"Product"}</b><small>{p.code||"—"} {p.barcode?`• ${p.barcode}`:""}</small></span><strong>RM {Number(p.price||0).toFixed(2)}</strong></label>)}</div><div className="outlet-modal-foot"><button type="button" className="secondary" onClick={()=>{setProductTarget(null);setSourceProducts([]);setSelectedProducts(new Set())}}>Cancel</button><button type="button" className="primary" disabled={productSaving||selectedProducts.size===0||!sourceOutletId} onClick={copySelectedProducts}>{productSaving?"Assigning...":`Assign ${selectedProducts.size||""} product${selectedProducts.size===1?"":"s"}`}</button></div></div></div>}
 </section>
}
const managementIconPaths={"HR Management":"M4 4h16v17H4zM8 8h8M8 12h8M8 16h5","Booking":"M8 3v3m8-3v3M4 6h16v15H4zM8 11h3m-3 4h8","View sales history":"M4 20V11h4v9m2 0V5h4v15m2 0V8h4v12","View open sales":"M8 4v16m-4-12 4-4 4 4m4 12V4m-4 12 4 4 4-4","Cash In / Out":"M3 6h18v13H3zM3 10h18m-13 5h4","Credit payments":"M3 6h18v13H3zM3 10h18m-13 5h4","User info":"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 8 0 0 1 16 0v2","Users & Permissions":"M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2m0-12.8-2 2m-8.8 8.8-2 2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8","Outlet Management":"M3 9l2-6h14l2 6M4 9v12h16V9M9 21v-7h6v7","Products":"M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5m-9 5v8","Inventory":"M3 4h18v17H3zM3 10h18M9 4v17m6-17v17","Customers":"M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6m6 0a3 3 0 1 0 0-6m-15 16v-2a6 6 0 0 1 12 0v2m2-6a5 5 0 0 1 5 5v1","Purchases":"M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5","Payments":"M3 6h18v13H3zM3 10h18m-13 5h4","Discount / Promotion":"M5 19 19 5M7 7h.01M17 17h.01M7 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6m10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6","Tax":"M9 3 7 21m10-18-2 18M3 8h18M2 16h18","Loyalty":"m12 3 3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z","Reports":"M4 20V11h4v9m2 0V5h4v15m2 0V8h4v12","Settings":"M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2m0-12.8-2 2m-8.8 8.8-2 2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8","Price Check":"M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M16 16l5 5","Warranty":"M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4","Reminders":"M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5 3 2 6m17-3 3 3"};
function ManagementIcon({label}){return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={managementIconPaths[label]||managementIconPaths.Settings}/></svg>}function Management({activeUser,setPage}){
 const[view,setView]=useState("home");
 if(view==="outlets"&&isPermissionAllowed(activeUser,"accessOutletManagement"))return <OutletManagement onBack={()=>setView("home")}/>;
 const items=[
  ["♙","HR Management","HR Management","viewHrEmployees"],
  ["▦","Booking","Booking","viewBookings"],
  ["▣","View sales history","Payments","viewSalesHistory"],
  ["▱","View open sales","Named Order / Takeaway","viewOpenSales"],
  ["↕","Cash In / Out","Cash In / Out","cashInOut"],
  ["▤","Credit payments","Credit payments","creditPayments"],
  ["♙","User info","Users & Permissions","userInfo"],
  ["⚙","Users & Permissions","Users & Permissions","manageUsers"],
  ["◎","Outlet Management",null,"accessOutletManagement"],
  ["◈","Products","Products","manageProducts"],
  ["◫","Inventory","Inventory","manageInventory"],
  ["♙","Customers","Customers","manageCustomers"],
  ["▤","Documents","Documents","manageDocuments"],
  ["◉","Payments","Payments","managePayments"],
  ["%","Discount / Promotion","Discount / Promotion","manageDiscount"],
  ["#","Tax","Tax","manageTax"],
  ["★","Loyalty","Loyalty","manageLoyalty"],
  ["▥","Reports","Reports","manageReports"],
  ["▰","Settings","Settings","manageSettings"],
  ["⌕","Price Check","Price Check","accessPriceCheck"],
  ["⛨","Warranty","Warranty","accessPriceCheck"],
  ["⏲","Reminders","Reminders","viewReminders"]
 ];
 const safePermission=key=>key===null||isPermissionAllowed(activeUser,key);
 return <section className="management-page"><div className="management-head"><div><div className="eyebrow">MANAGEMENT</div><h2>Management</h2></div><span className="management-role">{activeUser?.role||"User"}</span></div><div className="management-grid">{/* Only the modules this user is permitted to open are shown. */}{items.filter(([,label,,perm])=>label!=="End of day"&&safePermission(perm)).map(([ic,label,target,perm])=>{const allowed=safePermission(perm);return <button type="button" key={label} className={"management-card "+(allowed?"":"is-disabled")} disabled={!allowed} onClick={()=>{if(!allowed)return;if(label==="Outlet Management")setView("outlets");else if(target)setPage(target)}}><span aria-hidden="true"><ManagementIcon label={label}/></span><div><b>{label}</b></div><strong>›</strong></button>})}{!items.some(([,label,,perm])=>label!=="End of day"&&safePermission(perm))&&<p className="management-empty">No modules have been assigned to this user. Ask an Administrator to set the permissions.</p>}</div></section>
}

function Dashboard({sales,total,products,customers,lowStock,setPage,businessDay,toggleBusiness}){
 const now=new Date();
 const currentYear=now.getFullYear();
 const[dashboardYear,setDashboardYear]=useState(currentYear);
 const[showPreviousYear,setShowPreviousYear]=useState(true);
 const[hourOption,setHourOption]=useState("Amount");
 const[periodStart,setPeriodStart]=useState(()=>localDate(new Date(now.getFullYear(),now.getMonth(),1)));
 const[periodEnd,setPeriodEnd]=useState(()=>localDate(new Date(now.getFullYear(),now.getMonth()+1,0)));
 const activeSales=sales.filter(s=>!s.voided&&!s.refunded);
 const inPeriod=s=>{const d=new Date(s.date);return d>=new Date(periodStart+"T00:00:00")&&d<=new Date(periodEnd+"T23:59:59")};
 const periodSales=activeSales.filter(inPeriod);
 const monthly=Array.from({length:12},(_,i)=>activeSales.filter(s=>{const d=new Date(s.date);return d.getFullYear()===dashboardYear&&d.getMonth()===i}).reduce((a,s)=>a+s.total,0));
 const previousMonthly=Array.from({length:12},(_,i)=>activeSales.filter(s=>{const d=new Date(s.date);return d.getFullYear()===dashboardYear-1&&d.getMonth()===i}).reduce((a,s)=>a+s.total,0));
 const yearTotal=monthly.reduce((a,v)=>a+v,0);
 const previousYearTotal=previousMonthly.reduce((a,v)=>a+v,0);
 const max=Math.max(1,...monthly,...(showPreviousYear?previousMonthly:[]));
 const topMonthValue=Math.max(...monthly,0);
 const topMonthIndex=monthly.indexOf(topMonthValue);
 const topMonth=topMonthValue?new Date(dashboardYear,topMonthIndex,1).toLocaleString("en-GB",{month:"long"}).toUpperCase():"-";
 // Total Sales card: compact total (172.61K) and plain amounts (42,612.50).
 const compactAmount=v=>{const n=Number(v||0),a=Math.abs(n);return a>=1e6?(n/1e6).toFixed(2)+"M":a>=1e3?(n/1e3).toFixed(2)+"K":n.toFixed(2)};
 const plainAmount=v=>Number(v||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
 const topProducts=[...products].map(p=>({p,total:periodSales.reduce((sum,s)=>sum+s.items.filter(i=>i.id===p.id).reduce((q,i)=>q+Number(i.price||0)*Number(i.qty||0),0),0)})).filter(x=>x.total>0).sort((a,b)=>b.total-a.total).slice(0,5);
 const topGroups=Object.entries(periodSales.flatMap(s=>s.items).reduce((acc,item)=>{const p=products.find(x=>x.id===item.id);const g=item.group||p?.group||item.category||p?.category||"Uncategorised";acc[g]=(acc[g]||0)+Number(item.price||0)*Number(item.qty||0);return acc},{})).sort((a,b)=>b[1]-a[1]);
 const groupTotal=topGroups.reduce((a,[,v])=>a+v,0);
 const groupColors=["#1b9fd1","#4b9bc8","#8bc34a","#76a843","#a8c66c","#f28aa8","#f47f7f","#7890a8","#46a7df","#d18ac4","#48a6a0","#7a8dd8"];
 const donutGradient=groupTotal?(()=>{let cursor=0;return topGroups.slice(0,12).map(([,v],i)=>{const next=cursor+(v/groupTotal)*100;const part=`${groupColors[i%groupColors.length]} ${cursor}% ${next}%`;cursor=next;return part}).join(",")})():"#e2e8f0 0 100%";
 // Top customers: sales carry the customer id as text, the customer list as a number, so compare as text.
 // Walk-in sales (no customer) are not a customer and are left out of the ranking.
 const customerTotals=Object.entries(periodSales.reduce((acc,s)=>{const id=String(s.customerId??s.customerDbId??"").trim();const customer=id?customers.find(c=>String(c.id)===id||String(c.dbId??"")===id):null;const name=customer?.name||s.customerName||"";if(!name||isWalkInName({name}))return acc;const key=customer?"c"+customer.id:"n"+name;if(!acc[key])acc[key]={name,total:0};acc[key].total+=Number(s.total||0);return acc},{})).map(([,v])=>[v.name,v.total]).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const customerMax=Math.max(1,...customerTotals.map(([,v])=>v));
 const hourly=Array.from({length:24},(_,h)=>periodSales.filter(s=>new Date(s.date).getHours()===h));
 const hourlyValues=hourly.map(items=>hourOption==="Count"?items.length:items.reduce((a,s)=>a+s.total,0));
 const hourlyMax=Math.max(1,...hourlyValues);
 const periodTotal=periodSales.reduce((a,s)=>a+s.total,0);
 const compactPeriodTotal=(periodTotal/1000).toFixed(2)+"K";
 // Total sales today (this device's date), shown large; the selected period total sits underneath.
 const todayKey=(()=>{const n=new Date();return n.getFullYear()+"-"+String(n.getMonth()+1).padStart(2,"0")+"-"+String(n.getDate()).padStart(2,"0")})();
 const saleDayKey=s=>{const d=new Date(s.date);return isNaN(d)?"":d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
 const todaySales=activeSales.filter(s=>saleDayKey(s)===todayKey);
 const todayTotal=todaySales.reduce((a,s)=>a+Number(s.total||0),0);
 // 1,234.56 -> "1.23K", 1,234,567 -> "1.23M", under 1,000 -> whole number ("959").
 const todayText=todayTotal>=999995?(todayTotal/1e6).toFixed(2)+"M":todayTotal>=999.5?(todayTotal/1000).toFixed(2)+"K":String(Math.round(todayTotal));
 const formatDate=d=>new Date(d).toLocaleDateString("en-GB");
 return <section className="content dashboard-modern spmanager-dashboard">
  <div className="ar-dashboard-monthly">
   <div className="panel monthly-main">
    <div className="panel-title monthly-title"><div><h3>Monthly Sales - {dashboardYear}</h3><small>Sales data grouped by month</small></div><div className="monthly-tools"><button className="icon-btn" title="Previous year" onClick={()=>setDashboardYear(y=>y-1)}>‹</button><button className="icon-btn" title="Next year" onClick={()=>setDashboardYear(y=>y+1)}>›</button></div></div>
    <div className="monthly-chart">
     <div className="monthly-gridlines"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0</span></div>
     <div className="monthly-bars">{monthly.map((v,i)=><div className="month-col" key={i}><div className="month-bar-pair"><div className="month-bar current" style={{height:Math.max(v?4:0,(v/max)*100)+"%"}}><span>{v?Math.round(v):""}</span></div>{showPreviousYear&&<div className="month-bar previous" style={{height:Math.max(previousMonthly[i]?4:0,(previousMonthly[i]/max)*100)+"%"}}><span>{previousMonthly[i]?Math.round(previousMonthly[i]):""}</span></div>}</div><small>{new Date(dashboardYear,i,1).toLocaleString("en-GB",{month:"short"})}</small></div>)}</div>
    </div>
    <div className="monthly-legend"><label><input type="checkbox" checked={showPreviousYear} onChange={e=>setShowPreviousYear(e.target.checked)}/> Previous year ({dashboardYear-1})</label><span><i className="legend-dot current-dot"></i>{dashboardYear}</span><span><i className="legend-dot previous-dot"></i>{dashboardYear-1}</span></div>
   </div>
   <div className="panel monthly-total total-sales-card"><div><h3>Total Sales</h3><strong title={money(yearTotal)}>{compactAmount(yearTotal)}</strong></div><div className="top-month-label">Top performing month:<b>{topMonth}</b><strong>{topMonthValue?plainAmount(topMonthValue):"-"}</strong></div></div>
  </div>
  <div className="periodic-heading"><h3>Periodic Reports ({formatDate(periodStart)} - {formatDate(periodEnd)})</h3><div className="period-controls"><label>From <DateInput value={periodStart} onChange={e=>setPeriodStart(e.target.value)}/></label><label>To <DateInput value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)}/></label></div></div>
  <div className="ar-dashboard-grid">
   <div className="panel ar-panel top-products-panel"><div className="panel-title"><div><h3>Top Products</h3></div><span className="report-limit">5</span></div>{topProducts.length?topProducts.map(x=><div className="report-row" key={x.p.id}><div><b>{x.p.name}</b></div><strong>{money(x.total).replace("RM ","")}</strong></div>):<Empty text="No data to display"/>}</div>
   <div className="panel ar-panel hourly-panel"><div className="panel-title"><div><h3>Hourly Sales</h3><small>Sales data grouped by hours</small></div><select value={hourOption} onChange={e=>setHourOption(e.target.value)}><option>Amount</option><option>Count</option></select></div><div className="hourly-chart">{hourlyValues.map((v,h)=><div className="hour-col" key={h}><div className="hour-bar" style={{height:(v/hourlyMax)*100+"%"}}><span>{v?hourOption==="Count"?v:Math.round(v):""}</span></div><small>{String(h).padStart(2,"0")}</small></div>)}</div></div>
  <div className="panel ar-panel total-sales-panel"><div className="panel-title"><h3>Total Sales Today</h3><small>{todaySales.length} sale{todaySales.length===1?"":"s"} today</small></div><div className="big-sales-value" title={"RM "+todayTotal.toFixed(2)}>{todayText}</div><div className="period-sales-sub"><span>Total Sales (Amount)</span><b title={"RM "+periodTotal.toFixed(2)}>{compactPeriodTotal}</b></div></div>
   <div className="panel ar-panel groups-panel"><div className="panel-title"><div><h3>Top Product Groups</h3><small>Top selling product groups in selected period</small></div></div><div className="groups-content"><div className="donut" style={{background:`conic-gradient(${donutGradient})`}}><div className="donut-hole"></div></div><div className="group-legend">{topGroups.slice(0,12).map(([g,v],i)=><div key={g}><i style={{background:groupColors[i%groupColors.length]}}></i><span>{g}</span><b>{money(v).replace("RM ","")}</b></div>)}</div></div></div>
   <div className="panel ar-panel customers-panel"><div className="panel-title"><div><h3>Top Customers</h3><small>Lead customers in selected period (top 5)</small></div></div><div className="customer-bars">{customerTotals.length?customerTotals.map(([name,v])=><div className="customer-bar-row" key={name}><span title={name}>{name}</span><div><i style={{width:(v/customerMax)*100+"%"}}></i><b>{Math.round(v)}</b></div></div>):<Empty text="No data to display"/>}</div></div>
  </div>
  <div className="ar-dashboard-footer"><div>Previous year total: <b>{money(previousYearTotal)}</b></div><div>Selected period transactions: <b>{periodSales.length}</b></div><button className="linkbtn" onClick={()=>setPage("Reports")}>Open Reporting</button></div>
 </section>
}
function Card({t,v}){return <div className="card"><small>{t}</small><strong>{v}</strong></div>}
function POS({saleProcessing,displayIdleImage,setCustomersLocal,notificationCenter,setCart,updateLinePrice,posOrderMeta,setPosOrderMeta,retrieveOpenOrder,filtered,q,setQ,posSearchMode,setPosSearchMode,add,cart,changeQty,customers,setCustomers,customer,setCustomer,discount,setDiscount,discountFixed,setDiscountFixed,payment,setPayment,paymentTypes,subtotal,disc,taxRate,setTaxRate,tax,grand,sale,saveOpenOrder,orders,setOrders,occupiedTables,updateSaleNote,setNoteBox,clearCurrentSale,printReceipt,closeLastSale,categories,posCategory,setPosCategory,products,productGroups,company,lastSale,menuOpen,setMenuOpen,setPage,sales,emailReceipt,settings,activeUser,signOut,openCashInOut,openCashDrawer,openEndOfDayFromPOS,openPosModule,groupMeta,publishCustomerDisplay,customerDisplayState}){
 const[catLevel,setCatLevel]=useState("root");
 const[group,setGroup]=useState("");
 const[posPage,setPosPage]=useState(0);
 // Phones (<=700px) use a fixed 2x3 grid (3x2 in landscape) instead of the desktop rows/columns setting.
 const posPhoneQuery="(max-width:700px)",posPhoneLandscapeQuery="(max-width:700px) and (orientation:landscape)";
 const readPosScreen=()=>({phone:window.matchMedia(posPhoneQuery).matches,landscape:window.matchMedia(posPhoneLandscapeQuery).matches});
 const[posScreen,setPosScreen]=useState(readPosScreen);
 useEffect(()=>{const update=()=>setPosScreen(readPosScreen());const lists=[window.matchMedia(posPhoneQuery),window.matchMedia(posPhoneLandscapeQuery)];lists.forEach(m=>m.addEventListener?m.addEventListener("change",update):m.addListener(update));return()=>lists.forEach(m=>m.removeEventListener?m.removeEventListener("change",update):m.removeListener(update))},[]);
 useEffect(()=>{setPosPage(0)},[q,catLevel,group,posCategory]);
 const[showCustomer,setShowCustomer]=useState(false);
 const[customerSearch,setCustomerSearch]=useState("");
 const[showAddCustomer,setShowAddCustomer]=useState(false);
 const[newCustomer,setNewCustomer]=useState({name:"",phone:"",email:"",vehicleNumber:""});
 const[customersBusy,setCustomersBusy]=useState(false);const[customersError,setCustomersError]=useState("");
 // QR registrations reach the database from outside this screen, so read the list again whenever the picker opens.
 const refreshPosCustomers=async()=>{setCustomersBusy(true);setCustomersError("");try{const r=await centralCustomersRequest("list",{outlet_id:activeOutletId()});const latest=Array.isArray(r?.customers)?r.customers.map(centralCustomerToApp).filter(Boolean):[];if(latest.length){const same=(a,b)=>a.name===b.name&&String(a.phone||"")===String(b.phone||"");const unsaved=customers.filter(c=>!c.dbId&&!latest.some(l=>same(l,c)));const next=[...latest,...unsaved];const chosen=customers.find(c=>c.id===customer);if(chosen&&!next.some(c=>c.id===customer)){const match=next.find(c=>same(c,chosen));if(match)setCustomer(match.id)}setCustomersLocal(next)}}catch(e){console.warn("POS customer refresh failed",e?.message||e);setCustomersError("Could not refresh customers. Showing the saved list.")}finally{setCustomersBusy(false)}};
 useEffect(()=>{if(showCustomer)refreshPosCustomers()},[showCustomer]);
 const[paymentScreen,setPaymentScreen]=useState(false);
 const[splitScreen,setSplitScreen]=useState(false);
 const[discountScreen,setDiscountScreen]=useState(false);
 const[transferScreen,setTransferScreen]=useState(false);
 const[savedScreen,setSavedScreen]=useState(false);
 const[paidAmount,setPaidAmount]=useState(0);
 const[paymentDisplayImage,setPaymentDisplayImage]=useState("");
 const[splitPayments,setSplitPayments]=useState([]);
 const[splitType,setSplitType]=useState(paymentTypes.find(x=>x.enabled)?.name||"Cash");
 const[splitAmount,setSplitAmount]=useState(0);
 const[discountMode,setDiscountMode]=useState(settings.order.defaultDiscountType==="Fixed"?"fixed":"percent");const[discountScope,setDiscountScope]=useState("sale");
 const[discountValue,setDiscountValue]=useState(discount||0);
 const[transferSelection,setTransferSelection]=useState(()=>new Set());
 const[noticeLocal,setNoticeLocal]=useState("");
  const[quantityScreen,setQuantityScreen]=useState(false);
  const[priceScreen,setPriceScreen]=useState(false);
  const[priceValue,setPriceValue]=useState("");
  const[pendingPriceProduct,setPendingPriceProduct]=useState(null);
  const[pendingPriceQuantity,setPendingPriceQuantity]=useState(1);
  const[quantityValue,setQuantityValue]=useState("");
  const[nextQuantity,setNextQuantity]=useState(Math.max(1,Number(settings.order.defaultQuantity||1)));
  const[selectedLineId,setSelectedLineId]=useState(null);
  const[saleLocked,setSaleLocked]=useState(false);
  const[virtualKeyboard,setVirtualKeyboard]=useState(!!settings.general.virtualKeyboard);
 const[posFullscreen,setPosFullscreen]=useState(false);
 // Resizable order panel. 0 = keep the built-in responsive size. The splitter follows the current layout:
 // "x" order panel on the left, "xr" order panel on the right, "y" stacked (order panel at the bottom).
 const posMainRef=React.useRef(null);
 const[posOrderW,setPosOrderW]=useStoredSize("sp_pos_order_width",0,220,760);
 const[posOrderH,setPosOrderH]=useStoredSize("sp_pos_order_height",0,270,700);
 const[posSplit,setPosSplit]=useState("x");
 React.useLayoutEffect(()=>{const el=posMainRef.current;if(!el)return;const apply=()=>{el.style.removeProperty("grid-template-columns");el.style.removeProperty("grid-template-rows");const cs=getComputedStyle(el);const mode=cs.gridTemplateColumns.trim().split(/\s+/).length<2?"y":/products\s+order/.test(cs.gridTemplateAreas)?"xr":"x";setPosSplit(mode);if(mode==="y"){if(posOrderH)el.style.setProperty("grid-template-rows",`minmax(0,1fr) min(${posOrderH}px, calc(100% - 160px))`,"important")}else if(posOrderW){const w=`min(${posOrderW}px, calc(100% - 300px))`;el.style.setProperty("grid-template-columns",mode==="xr"?`minmax(0,1fr) ${w}`:`${w} minmax(0,1fr)`,"important")}};apply();window.addEventListener("resize",apply);return()=>window.removeEventListener("resize",apply)},[posOrderW,posOrderH,posFullscreen]);
 const posSplitSize=el=>{const r=el.parentElement.getBoundingClientRect();return Math.round(posSplit==="y"?r.height:r.width)};
 const posSplitSet=(size,n)=>posSplit==="y"?setPosOrderH(2*size-n):posSplit==="xr"?setPosOrderW(2*size-n):setPosOrderW(n);
 const posSplitDown=e=>{const size=posSplitSize(e.currentTarget);startPanelResize(e,posSplit==="y"?"y":"x",size,n=>posSplitSet(size,n))};
 const posSplitKeys=e=>{const size=posSplitSize(e.currentTarget);splitterKeys(e,posSplit==="y"?"y":"x",size,n=>posSplitSet(size,n))};
 const posSplitReset=()=>posSplit==="y"?setPosOrderH(null):setPosOrderW(null);
 const[showUserMenu,setShowUserMenu]=useState(false);
 const[permissionError,setPermissionError]=useState(null);
 const[orderNameScreen,setOrderNameScreen]=useState(false);
 const[orderNameSaveMode,setOrderNameSaveMode]=useState(false);
 const[commentScreen,setCommentScreen]=useState(false);
 const[serviceTypeScreen,setServiceTypeScreen]=useState(false);
 const[ageGateProduct,setAgeGateProduct]=useState(null);
 const[tableScreen,setTableScreen]=useState(false);
 const[orderNameValue,setOrderNameValue]=useState(posOrderMeta?.name||"");
 const[commentValue,setCommentValue]=useState(posOrderMeta?.comment||"");
 const[serviceTypeValue,setServiceTypeValue]=useState(posOrderMeta?.serviceType||"Dine In");
 const[tableValue,setTableValue]=useState(posOrderMeta?.table||"");
 useEffect(()=>setVirtualKeyboard(!!settings.general.virtualKeyboard),[settings.general.virtualKeyboard]);
 const[roundNotice,setRoundNotice]=useState(false);
 useEffect(()=>{if(!noticeLocal)return;const t=setTimeout(()=>setNoticeLocal(""),2500);return()=>clearTimeout(t)},[noticeLocal]);
 const syncOrderMeta=(patch)=>{const next={...posOrderMeta,name:String(orderNameValue||posOrderMeta?.name||""),comment:String(commentValue||posOrderMeta?.comment||""),serviceType:String(serviceTypeValue||posOrderMeta?.serviceType||"Dine In"),table:String(tableValue||posOrderMeta?.table||""),...patch};setOrderNameValue(next.name);setCommentValue(next.comment);setServiceTypeValue(next.serviceType);setTableValue(next.table);setPosOrderMeta(next);return next};
 const resolveWeighingBarcode=value=>{
  const w=settings?.weighing||{};const raw=String(value||"").replace(/\s/g,"");
  if(!w.enabled||!raw.startsWith(String(w.prefix||"20")))return null;
  const codeLen=Math.max(1,Number(w.productCodeLength||5));const prefixLen=String(w.prefix||"20").length;
  if(raw.length<prefixLen+codeLen+1)return null;
  let code=raw.slice(prefixLen,prefixLen+codeLen);if(w.trimZeros)code=code.replace(/^0+/g,"")||"0";
  const product=products.find(p=>String(p.code||"")===String(code)||String(p.plu||"")===String(code));if(!product)return null;
  const decimals=Math.max(0,Number(w.decimalPlaces??3));const valueDigits=raw.slice(prefixLen+codeLen);const measured=Number(valueDigits)/(10**decimals);
  if(!Number.isFinite(measured)||measured<=0)return null;
  if(w.usePriceBarcode){const total=measured;const qty=Number(product.price)>0?total/Number(product.price):0;return qty>0?{product,qty}:null}
  return {product,qty:measured};
 };
 const addResolvedProduct=(product,qty)=>{if(!product)return;setNextQuantity(Math.max(1,Number(qty||1)));if(product.ageRestriction){setAgeGateProduct({product,qty});return}if(priceChangeAllowedFor(product)){setPendingPriceProduct(product);setPendingPriceQuantity(Math.max(1,Number(qty||1)));setPriceValue(String(Number(product.price||0)));setPriceScreen(true);return}const ok=add(product,qty);if(ok){setNextQuantity(1);setSelectedLineId(product?.id??null);if(settings.order.sounds&&settings.order.soundItemAdded)playPosBeep("ok")}};
 const addPos=p=>{if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before changing items.");return}const product=products.find(x=>String(x.id)===String(p?.productId??p?.id))||p;addResolvedProduct(product,nextQuantity)};
 // Barcode scanners type the code and press Enter. An exact barcode (or code) match goes straight
 // into the order whatever the search mode; otherwise a single search result is added.
 const scanMatch=value=>{const v=String(value||"").trim().toLowerCase();if(!v)return null;const act=products.filter(p=>p.active!==false);const byBarcode=()=>act.find(p=>[p.barcode,...(Array.isArray(p.barcodes)?p.barcodes:[])].some(b=>b&&String(b).trim().toLowerCase()===v));const byCode=()=>act.find(p=>String(p.code||"").trim().toLowerCase()===v);const byName=()=>act.find(p=>String(p.name||"").trim().toLowerCase()===v);const mode=posSearchMode||"All";return mode==="Code"?byCode()||byBarcode():mode==="Name"?byName()||byBarcode()||byCode():byBarcode()||byCode()};
 const submitPosSearch=raw=>{const value=String(raw??q??"").trim();if(!value)return;const weighed=resolveWeighingBarcode(value);if(weighed){if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before changing items.");return}addResolvedProduct(weighed.product,weighed.qty);setQ("");return}const hit=scanMatch(value)||(filtered.length===1?filtered[0]:null);if(hit){addPos(hit);setQ("");return}if(settings.order.sounds&&settings.order.soundItemNotFound!==false)playPosBeep("error");setNoticeLocal(filtered.length>1?"Select a product from the search results.":"Product not found: "+value);if(filtered.length<=1)setTimeout(()=>document.querySelector('.ar-search-input')?.select(),0)};
 const lockSale=()=>{if(!cart.length){setNoticeLocal("Add at least one item before locking the sale.");return}const receipt=[company?.name||"Shining Pearl Tinted","LOCKED SALE","--------------------------------",...(cart||[]).map(i=>`${i.qty} x ${i.name}    RM${(Number(i.price||0)*Number(i.qty||0)).toFixed(2)}`),"--------------------------------",`Subtotal: RM${Number(subtotal||0).toFixed(2)}`,`Discount: RM${Number(disc||0).toFixed(2)}`,`Tax: RM${Number(tax||0).toFixed(2)}`,`TOTAL: RM${Number(grand||0).toFixed(2)}`,"","This is an order preview. Payment has not been completed."].join("\n");const w=window.open("","_blank","width=420,height=720");if(w){w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Locked Sale</title><style>body{font-family:Arial,sans-serif;font-size:12px;padding:18px;color:#111}pre{white-space:pre-wrap}</style></head><body><pre>${receipt.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</pre></body></html>`);w.document.close();spAutoPrint(w,150)}setSaleLocked(true);setNoticeLocal("Sale locked. Use Unlock to continue editing.")};
 const defaultPayment=paymentTypes.filter(x=>x.enabled).sort((a,b)=>a.position-b.position)[0];
 const enabledPayments=paymentTypes.filter(x=>x.enabled).sort((a,b)=>a.position-b.position);
 const posDeposit=Number(posOrderMeta?.quotationDeposit||0);
 const amountDue=Math.max(0,Math.round((grand-posDeposit)*100)/100);
 const selectPayment=pt=>{if(!pt)return;setPayment(pt.name);setPaymentDisplayImage("");const imageRequest=++localPaymentImageRequest;if(pt.hasCustomerDisplayImage||pt.customerDisplayImage){centralPaymentTypesRequest("image",{outlet_id:activeOutletId(),id:Number(pt.id),read:true}).then(r=>{if(imageRequest===localPaymentImageRequest)setPaymentDisplayImage(String(r?.imageData||""))}).catch(()=>{if(imageRequest===localPaymentImageRequest)setPaymentDisplayImage("")})}publishCustomerDisplay?.({...customerDisplayState,state:"PAYMENT",paymentTypeId:Number(pt.id),paymentTypeName:pt.name,paymentAmount:pt.markPaid===false?0:amountDue,change:0})};
 const restoreCustomerCart=()=>{localPaymentImageRequest++;setPaymentDisplayImage("");if(cart.length)publishCustomerDisplay?.(customerDisplayState)};
 const totalPaid=splitPayments.reduce((a,x)=>a+Number(x.amount||0),0);
 const paymentRemaining=Math.max(0,amountDue-totalPaid);
 useEffect(()=>{if(lastSale){setSelectedLineId(null);setSaleLocked(false)}},[lastSale]);
 useEffect(()=>{if(paymentScreen)setPaidAmount(paymentTypes.find(x=>x.name===payment)?.markPaid===false?0:amountDue)},[paymentScreen,amountDue,payment,paymentTypes]);
 useEffect(()=>{const onKey=e=>{
   const functionKey=e.code||e.key;
   if(functionKey==="F10"||e.key==="F10"){e.preventDefault();if(cart.length&&!saleLocked)setPaymentScreen(true);return}
   if(functionKey==="F12"||e.key==="F12"){e.preventDefault();if(cart.length&&!saleLocked){const pt=paymentTypes.find(x=>x.enabled&&String(x.name).toLowerCase()==="cash")||defaultPayment;if(pt){quickPay(pt);}}return}
   if(e.key==="F9"){e.preventDefault();saveCurrentOpenOrder();return}
   if(e.key==="F8"){e.preventDefault();saveOpenOrder({newSale:true});return}
   if(e.key==="F7"){e.preventDefault();if(cart.length&&!saleLocked){setTransferSelection(new Set());setTransferScreen(true)}return}
   if(e.key==="F3"){e.preventDefault();document.querySelector('.ar-search-input')?.focus();return}
   if(e.key==="F2"){e.preventDefault();if(!saleLocked)openDiscount();return}
   if(e.key==="F4"){e.preventDefault();const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);setQuantityValue(String(i?.qty||nextQuantity||1));setQuantityScreen(true);return}
   if(e.key==="F11"){e.preventDefault();if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.();return}
   if(e.key==="Delete"){e.preventDefault();const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);if(i&&!saleLocked)changeQty(i.lineId||i.id,-i.qty);return}
   if(e.ctrlKey&&e.key.toLowerCase()==="d"){e.preventDefault();openCashDrawer?.();return}
   if(e.ctrlKey&&e.key.toLowerCase()==="t"){e.preventDefault();const modes=["All","Barcode","Code","Name"];const idx=modes.indexOf(posSearchMode);setPosSearchMode(modes[(idx+1)%modes.length]);setNoticeLocal("Search type: "+modes[(idx+1)%modes.length]);return}
   if(e.key.length===1&&e.key!==" "&&!e.ctrlKey&&!e.altKey&&!e.metaKey){const a=document.activeElement;const typing=a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA"||a.tagName==="SELECT"||a.isContentEditable);const blocked=document.querySelector('.ar-modal-backdrop,.ar-payment-screen,.ar-menu-panel,.price-tags-overlay');const input=document.querySelector('.ar-search-input');if(!typing&&!blocked&&input){e.preventDefault();input.focus();setQ(e.key);return}}
   if(e.key==="Escape"){restoreCustomerCart();setPaymentScreen(false);setSplitScreen(false);setDiscountScreen(false);setTransferScreen(false);setSavedScreen(false);setQuantityScreen(false);setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1);setSelectedLineId(null);document.querySelector('.ar-search-input')?.focus()}
   if(!e.ctrlKey)return;const key=e.key.toUpperCase();const pt=paymentTypes.find(x=>x.enabled&&x.shortcutKey&&x.shortcutKey.toUpperCase()===key);if(pt){e.preventDefault();selectPayment(pt);setPaymentScreen(true)}
 };window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[cart,defaultPayment,payment,sale,saveOpenOrder,paymentTypes,changeQty,grand,amountDue,selectPayment,restoreCustomerCart]);
 // Only categories that hold at least one active product are shown, sorted by name.
 // Root level ignores the last opened category: count every active product in the group and all its subgroups.
 const branchHasActive=name=>{const branch=new Set();const walk=n=>{if(branch.has(n))return;branch.add(n);childrenOf(n).forEach(walk)};walk(name);return products.some(p=>p.active!==false&&branch.has(String(p.group||p.category||"")))};
 const rootGroupHasActive=name=>allGroupNames.includes(name)&&!parentOf(name)&&branchHasActive(name);
 const rootCats=()=>(categories.length?categories:["Accessories","Car Detailing","Coating","Installation Service","PPF","Tint","Wrapping"]).filter(name=>products.some(p=>p.active!==false&&String(p.category||p.group||"")===String(name))||rootGroupHasActive(String(name))).sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:"base"}));
 const iconFor=name=>({"Accessories":"🧰","Car Detailing":"✨","Coating":"◈","Installation Service":"🛠","PPF":"◆","Tint":"◉","Wrapping":"◇","Windscreen":"▱","Glass":"◫","Security":"⬡","Protection":"✦"}[name]||"✦");
 // POS Product Group Navigation V1.1.23
 // IMPORTANT: Product Management stores the hierarchy in productGroups + productGroupMeta.
 // productGroups must be included here; using only groupMeta makes a root group such as
 // "Tinted Film" disappear from the POS navigation even though Product Management shows it.
 // Inactive products never reach the POS screen, even from an older cache.
 // A product belongs to a category through its own category or through the root of its group tree.
 const posRootGroupOf=name=>{let cur=String(name||"");const seen=new Set();while(cur&&groupMeta?.[cur]?.parent&&!seen.has(cur)){seen.add(cur);cur=String(groupMeta[cur].parent)}return cur};
 const categoryProducts=products.filter(p=>p.active!==false).filter(p=>posCategory==="All Categories"||posRootGroupOf(p.group)===posCategory||(p.category||p.group||"")===posCategory||(p.group||"")===posCategory);
 const allGroupNames=[...new Set([...(Array.isArray(productGroups)?productGroups:[]),...categoryProducts.map(p=>p.group||p.category).filter(Boolean),...Object.keys(groupMeta||{})])];
 const childrenOf=name=>allGroupNames.filter(g=>String(groupMeta?.[g]?.parent||"")===String(name));
 const parentOf=name=>String(groupMeta?.[name]?.parent||"");
 const rootOf=name=>{let cur=String(name||"");const seen=new Set();while(cur&&parentOf(cur)&&!seen.has(cur)){seen.add(cur);cur=parentOf(cur)}return cur};
 const groupProductCount=name=>{const descendants=[];const walk=n=>{if(descendants.includes(n))return;descendants.push(n);childrenOf(n).forEach(walk)};walk(name);return categoryProducts.filter(p=>descendants.includes(String(p.group||p.category||""))).length};
 const groupHasItems=name=>groupProductCount(name)>0;
 const groupOrder=name=>{const rank=Number(groupMeta?.[name]?.rank);if(Number.isFinite(rank)&&rank>0)return rank;const i=allGroupNames.indexOf(name);return i<0?999999:i};
 const categoryGroupNames=()=>{
   const candidates=allGroupNames.filter(Boolean);
   const roots=candidates.filter(g=>!parentOf(g));
   return roots.filter(g=>{
     const metaCat=String(groupMeta?.[g]?.category||"");
     const rootProduct=categoryProducts.find(p=>rootOf(p.group||p.category)===g);
     const directProduct=categoryProducts.find(p=>String(p.group||p.category||"")===g);
     const catMatch=!posCategory||posCategory==="All Categories"||metaCat===posCategory||String(rootProduct?.category||directProduct?.category||"")===posCategory;
     return catMatch&&groupHasItems(g);
   }).sort((a,b)=>groupOrder(a)-groupOrder(b)||String(a).localeCompare(String(b)));
 };
 const childGroupNames=name=>childrenOf(name).filter(groupHasItems).sort((a,b)=>groupOrder(a)-groupOrder(b)||String(a).localeCompare(String(b)));
 const groupProducts=group?categoryProducts.filter(p=>String(p.group||p.category||"")===String(group)):categoryProducts;
 const shown=groupProducts;
 const currentGroup=group?String(group):"";
 const currentChildren=currentGroup?childGroupNames(currentGroup):categoryGroupNames();
 const parentGroup=currentGroup?parentOf(currentGroup):"";
 const openPosGroup=name=>{const children=childGroupNames(name);setGroup(name);setCatLevel(children.length?"group":"items")};
 const goBackGroup=()=>{
   // Locked POS navigation: Product -> Third Group -> Second Group -> Main Group -> Categories.
   // Back from a root/Main Group must open the complete Categories level, never a
   // single-category screen.
   if(!currentGroup){setGroup("");setPosCategory("All Categories");setCatLevel("root");return;}
   const parent=parentOf(currentGroup);
   if(parent){setGroup(parent);setCatLevel("group");return}
   setGroup("");
   setPosCategory("All Categories");
   setCatLevel("root");
 };
 // Paging: one page holds rows x columns tiles (Settings > General > Number of rows / columns);
 // the Back tile takes the first slot. Tiles fill the panel, so their size follows the rows/columns setting.
 const posRows=posScreen.phone?(posScreen.landscape?2:3):Math.max(1,Number(settings.general.rows||5)),posCols=posScreen.phone?(posScreen.landscape?3:2):Math.max(1,Number(settings.general.columns||5));
 const posGridStyle={gridTemplateColumns:`repeat(${posCols},minmax(0,1fr))`,gridTemplateRows:`repeat(${posRows},minmax(0,1fr))`};
 const posViewItems=q?filtered:catLevel==="root"?rootCats():catLevel==="group"?(currentChildren.length?currentChildren:(!currentGroup&&shown.length?shown:[])):catLevel==="items"?shown:[];
 const posPageSize=Math.max(1,posRows*posCols-(!q&&catLevel!=="root"?1:0));
 const posPageCount=Math.max(1,Math.ceil(posViewItems.length/posPageSize));
 const posPageIndex=Math.min(posPage,posPageCount-1);
 const posPageItems=posViewItems.slice(posPageIndex*posPageSize,(posPageIndex+1)*posPageSize);
 // Swipe the menu tiles left / right (touch screens) to go to the next / previous page.
 const posSwipe=React.useRef(null);const[posSlide,setPosSlide]=useState("");
 const posSwipeStart=e=>{const t=e.touches?.[0];posSwipe.current=t&&e.touches.length===1&&e.target.closest?.(".ar-category-grid,.ar-grid-wrap")?{x:t.clientX,y:t.clientY,at:Date.now()}:null};
 const posSwipeEnd=e=>{const s=posSwipe.current;posSwipe.current=null;const t=e.changedTouches?.[0];if(!s||!t||posPageCount<2)return;const dx=t.clientX-s.x,dy=t.clientY-s.y;if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(dy)*1.5||Date.now()-s.at>800)return;e.preventDefault();if(dx<0&&posPageIndex<posPageCount-1){setPosPage(posPageIndex+1);setPosSlide("next")}else if(dx>0&&posPageIndex>0){setPosPage(posPageIndex-1);setPosSlide("prev")}else setPosSlide("edge")};
 const groupTile=name=><button type="button" className="ar-category-tile ar-group-tile" key={name} onClick={()=>openPosGroup(name)}><div className="ar-cat-icon">{groupMeta?.[name]?.image?<img className="group-tile-image" src={groupMeta[name].image} alt=""/>:<span>{iconFor(name)}</span>}</div><strong>{name}</strong><small>{groupProductCount(name)} products</small></button>;
 const discountLine=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId)||null;
 const applyDiscount=()=>{
   if(!cart.length){setNoticeLocal("Add at least one item before discount.");setDiscountScreen(false);return}
   const n=Math.max(0,Number(discountValue||0));
   if(discountScope==="item"){
    if(!discountLine){setNoticeLocal("Select an item first.");return}
    const key=discountLine.lineId||discountLine.id;const gross=Number(discountLine.price||0)*Number(discountLine.qty||0);
    const value=discountMode==="percent"?Math.min(100,n):Math.min(gross,n);
    setCart(c=>c.map(x=>(x.lineId||x.id)===key?{...x,lineDiscountType:discountMode,lineDiscountValue:value}:x));
    setDiscountScreen(false);return;
   }
   if(discountMode==="percent"){setDiscount(Math.min(100,n));setDiscountFixed(0)}
   else {const fixed=Math.min(subtotal,n);const pct=subtotal>0?(fixed/subtotal)*100:0;setDiscount(0);setDiscountFixed(fixed)}
   setDiscountScreen(false);
 };
 const openDiscount=()=>{if(!cart.length){setNoticeLocal("Add at least one item before discount.");return}const preferred=settings.order.defaultDiscountType==="Fixed"?"fixed":"percent";if(discountLine){setDiscountScope("item");const mode=discountLine.lineDiscountType||preferred;setDiscountMode(mode);setDiscountValue(Number(discountLine.lineDiscountValue||0));setDiscountScreen(true);return}setDiscountScope("sale");setDiscountValue(preferred==="fixed"?(discountFixed||0):(discount||0));setDiscountMode(discountFixed>0?"fixed":preferred);setDiscountScreen(true)};
 const pickDiscountScope=scope=>{setDiscountScope(scope);if(scope==="item"&&discountLine){const mode=discountLine.lineDiscountType||discountMode;setDiscountMode(mode);setDiscountValue(Number(discountLine.lineDiscountValue||0))}else{setDiscountMode(discountFixed>0?"fixed":(discount>0?"percent":discountMode));setDiscountValue(discountFixed>0?discountFixed:(discount||0))}};
 const discountBase=discountScope==="item"&&discountLine?Number(discountLine.price||0)*Number(discountLine.qty||0):subtotal;
 const discountPreview=Math.min(discountBase,discountMode==="percent"?discountBase*Math.min(100,Number(discountValue||0))/100:Number(discountValue||0));
 const applyPrice=()=>{const n=Number(priceValue);if(!Number.isFinite(n)||n<0){setNoticeLocal("Enter a valid sale price.");return}if(pendingPriceProduct){const ok=add(pendingPriceProduct,pendingPriceQuantity,n);if(ok){setSelectedLineId(pendingPriceProduct.id);setNextQuantity(1);if(settings.order.sounds&&settings.order.soundItemAdded)playPosBeep("ok");setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1)}return}const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);if(!i){setPriceScreen(false);return}const product=products.find(p=>String(p.id)===String(i.productId??i.id))||i;if(!priceChangeAllowedFor(product)){setNoticeLocal("Price change is not allowed for this product.");setPriceScreen(false);return}if(updateLinePrice(i.lineId||i.id,n))setPriceScreen(false)};
 const [addingCustomer,setAddingCustomer]=useState(false);
 const plateKey=v=>String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
 const addCustomer=async()=>{
  if(addingCustomer)return;
  const vehicleNumber=newCustomer.vehicleNumber.trim().toUpperCase().replace(/\s+/g," ");
  if(!plateKey(vehicleNumber)){await showActionMessage("Vehicle Number Required","Enter the vehicle number. The other fields are optional.");return}
  const existing=customers.find(c=>!isWalkInName(c)&&plateKey(c.vehicleNumber)===plateKey(vehicleNumber));
  if(existing){const use=await showActionConfirm("Vehicle Already Registered",`${vehicleNumber} already belongs to "${existing.name}". Use this customer for the sale?`,"Use customer");if(use){setCustomer(existing.id);setNewCustomer({name:"",phone:"",email:"",vehicleNumber:""});setShowAddCustomer(false);setShowCustomer(false)}return}
  const name=newCustomer.name.trim().toUpperCase()||vehicleNumber;
  const ok=await showActionConfirm("Confirm Customer Save",`Save customer "${name}" (${vehicleNumber})?`,"Yes");if(!ok)return;
  const draft={name,phone:newCustomer.phone.trim(),email:newCustomer.email.trim().toLowerCase(),vehicleNumber,enabled:true,isCustomer:true};
  setAddingCustomer(true);
  try{
   const r=await centralCustomersRequest("save",{outlet_id:activeOutletId(),customer:draft});
   const dbId=Number(r?.id);if(!dbId)throw new Error("The database did not return the new customer.");
   const saved={...draft,id:dbId,dbId,phone:draft.phone||"-",email:draft.email||"-",visits:0,spend:0,loyaltyPoints:0,totalVisits:0};
   setCustomersLocal([saved,...customers.filter(c=>c.id!==dbId)]);setCustomer(dbId);
   setNewCustomer({name:"",phone:"",email:"",vehicleNumber:""});setShowAddCustomer(false);setShowCustomer(false);
   await showActionMessage("Customer Saved",`${name} (${vehicleNumber}) was saved and selected for this sale.`);
  }catch(e){await showActionMessage("Customer Not Saved",professionalDatabaseError(e))}
  finally{setAddingCustomer(false)}
 };
 useEffect(()=>{
   const enabled=Array.isArray(paymentTypes)?paymentTypes.filter(x=>x&&x.enabled!==false):[];
   if(enabled.length&&!enabled.some(x=>String(x.name)===String(payment)))setPayment(String(enabled[0].name));
 },[paymentTypes]);
 const startPayment=()=>{if(!cart.length){setNoticeLocal("Add at least one item before payment.");return}const current=paymentTypes.find(x=>String(x.name)===String(payment))||paymentTypes.find(x=>x&&x.enabled!==false)||paymentTypes[0];selectPayment(current);setPaidAmount(current?.markPaid===false?0:amountDue);setSplitPayments([]);setPaymentScreen(true)};
 useEffect(()=>{if(!posOrderMeta?.openPayment||!cart.length)return;setPosOrderMeta(({openPayment,...rest})=>rest);startPayment()},[posOrderMeta?.openPayment,cart.length]);
 const[receiptSharing,setReceiptSharing]=useState(false);const[receiptSaving,setReceiptSaving]=useState(false);
 const receiptCustomer=lastSale&&!isWalkInCustomer(customers,Number(lastSale.customerId))?customers.find(x=>String(x.id)===String(lastSale.customerId))||null:null;
 const receiptWhatsapp=whatsappNumber(receiptCustomer?.phone);
 // Save as PDF downloads the server invoice PDF (the same file sent by WhatsApp / email).
 // A sale that is still offline has no database copy yet, so the print dialog (Save as PDF) is used instead.
 const savePdfReceipt=async sale=>{
  const c=customers.find(x=>String(x.id)===String(sale?.customerId))||null;
  const fallback=()=>printInvoice({...sale,customerId:c?.id||sale?.customerId,customerName:c?.name||sale?.customerName,customer:c||sale?.customer},company,customers,settings);
  if(!sale?.dbId||sale.offlinePending){await showActionMessage("Save as PDF","This sale has not reached the database yet. In the print window, choose \"Save as PDF\" as the printer.");fallback();return}
  setReceiptSaving(true);
  try{
   const response=await fetch(centralSalesApi().replace(/sales.php$/,"email.php")+"?action=sale-pdf",{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),sale_id:sale.dbId})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data?.ok||!data.pdf)throw new Error(data?.error||"The invoice PDF could not be created.");
   const bytes=Uint8Array.from(atob(data.pdf),ch=>ch.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
   const a=document.createElement("a");a.href=url;a.download=data.filename||`Invoice-${sale.no}.pdf`;document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){await showActionMessage("Save as PDF",e.message||"The invoice PDF could not be created.")}
  finally{setReceiptSaving(false)}
 };
 // direct=true: skip the share menu, download the PDF and open the chat with the customer's own number.
 // direct=false (Share document): share menu, or WhatsApp without a number so any contact can be chosen.
 const whatsappReceipt=async(sale,direct=false)=>{
  const title0=direct?"WhatsApp":"Share Document";
  if(!sale?.dbId||sale.offlinePending){await showActionMessage(title0,"This sale has not reached the database yet. Use Save as PDF for now.");return}
  const waNumber=receiptWhatsapp;
  if(direct){
   // The chat is opened at once (blank window), so the browser does not block it after waiting for the server.
   const chat=window.open("about:blank","_blank");if(chat)try{chat.opener=null}catch{}
   setReceiptSharing(true);
   try{
    const response=await fetch(centralSalesApi().replace(/sales\.php$/,"email.php")+"?action=sale-link",{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),sale_id:sale.dbId})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data?.ok||!data.url)throw new Error(data?.error||"The invoice link could not be created.");
    const text=`${receiptWhatsappText(sale,receiptCustomer?.name,company?.name||"Shining Pearl Tinted")}\n\nView your invoice (PDF):\n${data.url}`;
    const url=`https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
    if(chat&&!chat.closed)chat.location.href=url;
    else{await showActionMessage(title0,`Press OK to open the WhatsApp chat with ${receiptCustomer?.name||"the customer"} (${formatWhatsappNumber(waNumber)}).`);window.open(url,"_blank","noopener")}
   }catch(e){if(chat&&!chat.closed)chat.close();await showActionMessage(title0,e?.message||"The invoice link could not be created.")}
   finally{setReceiptSharing(false)}
   return;
  }
  const text=receiptWhatsappText(sale,receiptCustomer?.name,company?.name||"Shining Pearl Tinted");
  setReceiptSharing(true);
  try{
   const response=await fetch(centralSalesApi().replace(/sales\.php$/,"email.php")+"?action=sale-pdf",{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({outlet_id:activeOutletId(),sale_id:sale.dbId})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data?.ok||!data.pdf)throw new Error(data?.error||"The invoice PDF could not be created.");
   const bytes=Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0));
   const file=new File([bytes],data.filename||`Invoice-${sale.no}.pdf`,{type:"application/pdf"});
   const title=`Invoice ${sale.no}`;
   const shareData=navigator.canShare?.({files:[file],text,title})?{files:[file],text,title}:navigator.canShare?.({files:[file],title})?{files:[file],title}:null;
   if(shareData){
    try{await navigator.share(shareData);return}
    catch(e){
     if(e?.name==="AbortError")return;
     // Preparing the PDF can use up the browser's permission for this click; pressing OK grants it again.
     if(e?.name==="NotAllowedError"){
      await showActionMessage("Share Document","The PDF is ready. Press OK to open the share menu.");
      try{await navigator.share(shareData);return}
      catch(retryError){if(retryError?.name==="AbortError")return}
     }
    }
   }
   const url=URL.createObjectURL(file);const link=document.createElement("a");link.href=url;link.download=file.name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
   await showActionMessage(title0,`${file.name} was downloaded. Press OK to open WhatsApp, choose the customer and attach the PDF.`);
   window.open(`https://wa.me/?text=${encodeURIComponent(text)}`,"_blank","noopener");
  }catch(e){await showActionMessage(title0,e?.message||"The invoice PDF could not be created.")}
  finally{setReceiptSharing(false)}
 };
 const finishPayment=async()=>{
   let runtimePaymentTypes=Array.isArray(paymentTypes)?paymentTypes:[];
   try{const fresh=await centralRelationalRead("paymentTypes");if(Array.isArray(fresh)&&fresh.length)runtimePaymentTypes=fresh;}catch{}
   const pt=runtimePaymentTypes.find(x=>String(x.name)===String(payment)&&x.enabled!==false)||runtimePaymentTypes.find(x=>x&&x.enabled!==false)||runtimePaymentTypes[0]||defaultPayment;
   if(pt?.name)selectPayment(pt);
   const amount=splitPayments.length?totalPaid:Number(paidAmount||0);
   if(pt?.markPaid!==false && !splitPayments.length && amount<amountDue){setNoticeLocal("Paid amount is less than the total. Enter the amount received or use Split payments.");return false}
   if(splitPayments.length && totalPaid<amountDue && pt?.markPaid!==false){setNoticeLocal("Split payment is incomplete. Remaining: "+money(paymentRemaining));return false}
   if(!splitPayments.length && pt?.changeAllowed===false && amount>amountDue){setNoticeLocal("This payment type does not allow change.");return false}
   const payments=splitPayments.length?splitPayments.map(x=>{const m=runtimePaymentTypes.find(t=>t&&Number(t.id)===Number(x.paymentTypeId)&&t.enabled!==false)||runtimePaymentTypes.find(t=>t&&String(t.name)===String(x.payment||"" )&&t.enabled!==false);return m?{...x,paymentTypeId:Number(m.id),payment:m.name,paid:Boolean(m.markPaid)}:x;}):[{paymentTypeId:pt?.id,payment:pt?.name||payment,amount,paid:Boolean(pt?.markPaid)}];
   const meta=syncOrderMeta({});
   const paymentPrintAllowed=payments.every(x=>runtimePaymentTypes.find(t=>Number(t.id)===Number(x.paymentTypeId))?.printReceipt!==false);
   const paymentDrawerAllowed=payments.some(x=>runtimePaymentTypes.find(t=>Number(t.id)===Number(x.paymentTypeId))?.openCashDrawer===true);
   const completed=await sale({payment:pt?.name||payment,paidAmount:amount,payments,printReceipt:paymentPrintAllowed,openCashDrawer:paymentDrawerAllowed,note:meta.comment,orderName:meta.name,serviceType:meta.serviceType,table:meta.table});
   if(!completed)return false;
   setPaymentScreen(false);setSplitScreen(false);
   return true;
 };
 const addSplit=()=>{const n=Math.min(Number(splitAmount||0),paymentRemaining);if(n<=0)return;const pt=paymentTypes.find(x=>x.name===splitType);setSplitPayments(a=>[...a,{paymentTypeId:pt?.id,payment:splitType,amount:n,paid:Boolean(pt?.markPaid)}]);setSplitAmount(Math.max(0,paymentRemaining-n))};
 const unsavedCount=cart.filter(i=>Number(i.qty||0)>Number(i.savedQty||0)).length;
 const saveCurrentOpenOrder=()=>{if(!cart.length){if(!orders.length){setNoticeLocal("No saved sales.");return}if(orders.length===1){retrieveOpenOrder?.(orders[0].id);return}setSavedScreen(true);return}if(!unsavedCount&&posOrderMeta?.openOrderId){setNoticeLocal("All items in this sale are already saved.");return}if(settings.order.customOrderName!==false&&(settings.order.requestOrderName||settings.order.orderNameRequired)){setOrderNameValue(posOrderMeta?.name||"");setOrderNameSaveMode(true);setOrderNameScreen(true);return}saveOpenOrder({name:posOrderMeta?.name,comment:posOrderMeta?.comment,serviceType:posOrderMeta?.serviceType,table:posOrderMeta?.table});};
 const quickPay=async pt=>{
  if(!cart.length){setNoticeLocal("The cart is empty.");return false;}
  if(pt?.customerRequired&&isWalkInCustomer(customers,customer)){setNoticeLocal("Please select a customer for this payment type.");setShowCustomer(true);return false;}
  selectPayment(pt);
  const meta=syncOrderMeta({});
  const completed=await sale({payment:pt.name,paidAmount:pt.markPaid?amountDue:0,payments:[{paymentTypeId:pt.id,payment:pt.name,amount:pt.markPaid?amountDue:0,paid:Boolean(pt.markPaid)}],printReceipt:pt.printReceipt!==false,openCashDrawer:pt.openCashDrawer===true,note:meta.comment,orderName:meta.name,serviceType:meta.serviceType,table:meta.table});
  return Boolean(completed);
 };
 const saveAndNew=async()=>{if(unsavedCount&&!await showActionConfirm("Unsaved Items",`${unsavedCount} item(s) are not saved. Start a new sale and clear them? Press F9 first to keep them.`,"Clear"))return;const keptName=posOrderMeta?.openOrderId?String(posOrderMeta.name||"this sale"):"";setPosOrderMeta({name:"",comment:"",serviceType:"Dine In",table:""});if(keptName)setNoticeLocal(`"${keptName}" is kept in Saved sales. Press F9 to open it again.`);setCart([]);setDiscount(0);setDiscountFixed(0);setCustomer(WALK_IN_CUSTOMER);setSelectedLineId(null);setSaleLocked(false);setCatLevel("root");setGroup("");setPosCategory("All Categories");setQ("")};
 const stockOnHandText=p=>{const n=Number(p?.stock);return Number.isFinite(n)?n.toLocaleString('en-MY',{maximumFractionDigits:2}):'0'};
 const categoryTile=name=><button type="button" className="ar-category-tile" key={name} onClick={()=>{
   const categoryName=String(name||"");
   setPosCategory(categoryName);
   // The category itself is the POS entry point. If a root Product Group has
   // the same name, enter that Main Group immediately instead of rendering a
   // duplicate one-tile screen. This is the original V1.1.16 navigation flow.
   const sameNameRoot=allGroupNames.find(g=>String(g)===categoryName&&!parentOf(g));
   if(sameNameRoot&&branchHasActive(sameNameRoot)){
     const children=childrenOf(sameNameRoot).filter(branchHasActive);
     setGroup(sameNameRoot);
     setCatLevel(children.length?"group":"items");
   }else{
     setGroup("");
     setCatLevel("group");
   }
 }}><div className="ar-cat-icon">{groupMeta?.[name]?.image?<img className="group-tile-image" src={groupMeta[name].image} alt=""/>:<span>{iconFor(name)}</span>}</div><strong>{name}</strong><small>{products.filter(p=>p.active!==false&&(p.category||p.group)===String(name)).length} products</small></button>;
 const selectedTransfer=cart.filter(i=>transferSelection.has(i.lineId||i.id));
 const makeTransfer=async()=>{if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before transferring items.");return}if(!selectedTransfer.length){setNoticeLocal("Select at least one item to transfer.");return}const order={id:Date.now(),name:"Transfer "+String(Date.now()).slice(-6),date:new Date().toISOString(),customerId:customer,items:selectedTransfer,status:"Open",transferred:true};try{await save("orders",[...orders,order]);setOrders([...orders,order]);selectedTransfer.forEach(i=>changeQty(i.lineId||i.id,-Number(i.qty||0)));setTransferSelection(new Set());setTransferScreen(false);setNoticeLocal("Selected items transferred to "+order.name+".")}catch{setNoticeLocal("The transfer could not be completed because the database could not complete the request.")}};
 useEffect(()=>{
   const syncFullscreen=()=>setPosFullscreen(Boolean(document.fullscreenElement||document.webkitFullscreenElement));
   document.addEventListener("fullscreenchange",syncFullscreen);
   document.addEventListener("webkitfullscreenchange",syncFullscreen);
   syncFullscreen();
   return()=>{document.removeEventListener("fullscreenchange",syncFullscreen);document.removeEventListener("webkitfullscreenchange",syncFullscreen)};
 },[]);
 useEffect(()=>{
   const updatePosViewport=()=>{
     const h=(window.visualViewport?.height||window.innerHeight||0);
     const w=(window.visualViewport?.width||window.innerWidth||0);
     document.documentElement.style.setProperty("--sp-pos-viewport-h",`${h}px`);
     document.documentElement.style.setProperty("--sp-pos-viewport-w",`${w}px`);
   };
   updatePosViewport();
   window.addEventListener("resize",updatePosViewport,{passive:true});
   window.visualViewport?.addEventListener("resize",updatePosViewport,{passive:true});
   return()=>{window.removeEventListener("resize",updatePosViewport);window.visualViewport?.removeEventListener("resize",updatePosViewport)};
 },[]);
 const togglePosFullscreen=async()=>{
   try{
     // Full screen is applied to the whole app (not only the POS screen), so it stays on when moving to
     // Management, Booking, Customers or any other page.
     const root=document.documentElement;
     if(document.fullscreenElement||document.webkitFullscreenElement){await (document.exitFullscreen?.()||document.webkitExitFullscreen?.());setPosFullscreen(false);return}
     if(root.requestFullscreen){await root.requestFullscreen({navigationUI:"hide"});setPosFullscreen(true);return}
     if(root.webkitRequestFullscreen){root.webkitRequestFullscreen();setPosFullscreen(true);return}
     setPosFullscreen(v=>!v);
   }catch(e){
     setPosFullscreen(v=>!v);
     setNoticeLocal("Full screen is not available in this browser.");
   }
 };
 const exitPosApplication=()=>{try{if(document.fullscreenElement)document.exitFullscreen?.();window.close()}catch(e){}setTimeout(()=>{if(!window.closed)setNoticeLocal("The browser does not allow this tab to close automatically.")},120)};
 const pushCustomerDisplay=async()=>{const cd=settings?.customerDisplay||{};const hw=settings?.hardware||{};if(!cd.enabled&&!hw.customerDisplayEnabled&&!cd.secondaryMonitor)return;const base=String(hw.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");const c=customers.find(x=>x.id===customer);const item=cart[cart.length-1];const payload={port:cd.comPort||hw.customerDisplayPort,baud:Number(cd.baudRate||hw.customerDisplayBaud||9600),dataBits:Number(cd.dataBits||8),stopBits:Number(cd.stopBits||1),line1:cart.length?(item?.name||"TOTAL"):String(cd.topLine||hw.customerDisplayTop||"WELCOME!"),line2:cart.length?money(grand):String(cd.bottomLine||hw.customerDisplayBottom||""),chars:Number(cd.characters||hw.customerDisplayChars||20),mode:cd.secondaryMonitor?"secondary":String(hw.customerDisplayMode||"COM").toLowerCase(),companyName:company?.name||"Shining Pearl Tinted",logo:company?.loginLogo||company?.logo||"",items:cart.map(i=>({name:i.name,qty:Number(i.qty||1),price:Number(i.price||0)})),total:Number(grand||0),currency:"RM",customerName:c?.name||"",paymentMethod:paymentScreen?String(payment||""):"",paymentImage:paymentScreen?paymentDisplayImage:"",paymentAmount:paymentScreen?Number(paidAmount||0):0,change:paymentScreen?Math.max(0,Number(paidAmount||0)-amountDue):0,state:paymentScreen?"PAYMENT":(cart.length?"CART":"IDLE"),idleImage:displayIdleImage||"",subtotal:Number(subtotal||0),discount:Number(disc||0),tax:Number(tax||0),deposit:posDeposit};try{const path=cd.secondaryMonitor?"/display-state":"/display";const r=await fetch(base+path,{method:"POST",headers:agentHeaders(),body:JSON.stringify(payload)});if(!r.ok)throw Error();}catch{}};
 useEffect(()=>{pushCustomerDisplay()},[cart,grand,customer,paymentScreen,payment,paymentDisplayImage,paidAmount,displayIdleImage,posDeposit,settings.customerDisplay?.enabled,settings.customerDisplay?.secondaryMonitor,settings.hardware?.customerDisplayEnabled]);
 const openPosSettings=()=>{if(!isPermissionAllowed(activeUser,"manageSettings")){setNoticeLocal("You do not have permission to access Settings.");return}setShowUserMenu(false);setMenuOpen(false);setPage("Settings")};
 const virtualKey=(key)=>{if(key==="BACKSPACE"){setQ(v=>v.slice(0,-1));return}if(key==="SPACE"){setQ(v=>v+" ");return}if(key==="ENTER"){submitPosSearch(q);return}if(key==="SHIFT"||key==="&123"){return}if(key==="DOWN"||key==="PREV"||key==="NEXT"||key==="LEFT"||key==="RIGHT"){return}setQ(v=>v+key)};
 const virtualKeyboardRows=[["Q","W","E","R","T","Y","U","I","O","P","BACKSPACE"],["A","S","D","F","G","H","J","K","L","ENTER"],["SHIFT","Z","X","C","V","B","N","M",",",".","?","SHIFT"],["DOWN","&123","@","SPACE","PREV","NEXT","LEFT","RIGHT"]];
 const paymentIcon=name=>{
   const key=String(name||"").toLowerCase();
   const paths=key.includes("cash") ? "M3 7h18v10H3zM6 10h.01M18 14h.01M8 12h8"
     : key==="card" ? "M3 6h18v12H3zM3 10h18M7 15h4"
     : key==="qr" ? "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM19 17v3h-3"
     : key.includes("bank") ? "M3 9l9-5 9 5M5 10v7M9 10v7M15 10v7M19 10v7M3 19h18"
     : key==="check" ? "M5 4h14v16H5zM8 8h8M8 12h8M8 16l2 2 5-5"
     : key==="unpaid" ? "M4 5h16v14H4zM8 9h8M8 13h5"
     : "M4 5h16v14H4zM7 9h10M7 13h6";
   return <svg className="ar-payment-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths}/></svg>;
 };
 return <section className={"ar-pos-shell "+(posFullscreen?"pos-browser-fullscreen":"")}>
  <div className="ar-topbar">
   {[['⌕','Search'],['♙','Customer'],['⇄','Transfer'],['%','Discount'],['＋','New sale'],['↶','Refund'],['✎','Comment'],['◉','Service type'],...(settings.order.customOrderName===false?[]:[['#','Order name']]),['▤','Cash drawer'],['F9','Save sale'],['F10','Payment'],...enabledPayments.filter(x=>x.quickPayment).map(x=>['PAYMENT_ICON',String(x.name).toLowerCase()==='cash'?'F12 Cash':x.name])].filter(([,label])=>{const m={Search:"search",Customer:"customer",Transfer:"transfer",Discount:"discount","New sale":"newSale",Refund:"refund",Comment:"comment","Service type":"serviceType","Order name":"orderName","Cash drawer":"cashDrawer","Save sale":"newSale",Payment:"payment"};const key=label.replace(/^F10 /,"").replace(/^F12 .*/,"Cash");return m[key]===undefined||settings.general.buttonBar[m[key]]!==false||label.includes(" ")}).map(([ic,label])=><button type="button" key={label} className={'ar-action '+(label==='F10 Payment'?'selected':'')} onClick={()=>{
     if(label==='Search'){document.querySelector('.ar-search-input')?.focus();return}
     if(label==='Customer'){if(saleLocked){setNoticeLocal('Sale is locked. Unlock the sale before changing customer.');return}setShowCustomer(true);return}
     if(label==='Transfer'){setTransferSelection(new Set());setTransferScreen(true);return}
     if(label==='Discount'){if(saleLocked){setNoticeLocal('Sale is locked. Unlock the sale before changing discount.');return}openDiscount();return}
     if(label==='New sale'){saveAndNew();return}
     if(label==='Refund'){if(!isPermissionAllowed(activeUser,'managePayments')){setNoticeLocal('You do not have permission to use Refund / Void.');return}setPage('Refund / Void');return}
     if(label==='Comment'){if(saleLocked){setNoticeLocal('Sale is locked. Unlock the sale before changing comment.');return}setCommentValue(posOrderMeta?.comment||'');setCommentScreen(true);return}
     if(label==='Service type'){if(saleLocked){setNoticeLocal('Sale is locked. Unlock the sale before changing service type.');return}setServiceTypeValue(posOrderMeta?.serviceType||'Dine In');setServiceTypeScreen(true);return}
     if(label==='Order name'){if(settings.order.customOrderName===false)return;if(saleLocked){setNoticeLocal('Sale is locked. Unlock the sale before changing order name.');return}setOrderNameValue(posOrderMeta?.name||'');setOrderNameSaveMode(false);setOrderNameScreen(true);return}
     if(label==='Cash drawer'){openCashDrawer?.();return}
     if(label==='Save sale'){saveCurrentOpenOrder();return}
     if(label==='Payment'||label==='F10 Payment'){startPayment();return}
     const paymentLabel=label.replace(/^F12 /,'');const pt=enabledPayments.find(x=>x.name===paymentLabel);if(pt)quickPay(pt);
   }}><span className={ic==='PAYMENT_ICON'?'ar-payment-icon-wrap':''}>{ic==='PAYMENT_ICON'?paymentIcon(label.replace(/^F12 /,'')):ic}</span><b>{label==='Save sale'?'F9 Save sale':label==='Payment'?'F10 Payment':label==='Cash'?'F12 Cash':label}</b>{label==='Save sale'&&unsavedCount>0&&<i className="ar-unsaved-badge" aria-label={unsavedCount+" unsaved item(s)"}>{unsavedCount}</i>}</button>)}
   {!posScreen.phone&&<div className="ar-pos-notification-slot">{notificationCenter}</div>}<button className="ar-menu-btn" onClick={()=>setMenuOpen(!menuOpen)}>☰</button>
  </div>
  {/* Phone: the bell is pinned to the screen edge. iOS Safari clips fixed elements inside the scrolling button strip, so it sits outside the strip there. */}
  {posScreen.phone&&<div className="ar-pos-notification-slot">{notificationCenter}</div>}
  <div className="ar-main" ref={posMainRef}>
   <div className="ar-order-panel">
    <div className="ar-order-tools"><button onClick={()=>{if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before deleting items.");return}const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);if(i)changeQty(i.lineId||i.id,-i.qty)}}>× Delete</button><button onClick={()=>{if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before changing quantity.");return}const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);setQuantityValue(String(i?.qty||nextQuantity||1));if(i)setSelectedLineId(i.lineId||i.id);setQuantityScreen(true)}}>Quantity</button></div>
    {posOrderMeta?.quotationId&&<div className="ar-order-quotation"><span>From quotation <b>{posOrderMeta.quotationNo}</b></span>{Number(posOrderMeta.quotationDeposit||0)>0&&<span>Deposit {money(posOrderMeta.quotationDeposit)} · Balance <b>{money(Math.max(0,grand-Number(posOrderMeta.quotationDeposit||0)))}</b></span>}{Math.abs(Number(posOrderMeta.quotedTotal||0)-grand)>0.01&&<small>Quoted {money(posOrderMeta.quotedTotal)}. POS total differs because of tax, customer discount or item changes.</small>}</div>}
    <div className="ar-order-customer"><span>Customer</span><button onClick={()=>setShowCustomer(true)}>{customers.find(c=>c.id===customer)?.name||'Walk-in Customer'} <b>⌄</b></button></div>
    <div className="ar-order-items">{cart.map(i=><div className={"ar-order-item "+((i.lineId||i.id)===selectedLineId?"selected":"")} key={i.lineId||i.id} onClick={()=>{const key=i.lineId||i.id;setSelectedLineId(key)}}>{Number(i.savedQty||0)>=Number(i.qty||0)?<span className="ar-item-saved" title="Saved" aria-label="Saved"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3"/><rect x="5" y="10" width="14" height="11" rx="2"/></svg></span>:<button className="ar-item-plus" onClick={(e)=>{e.stopPropagation();addPos(i)}}>＋</button>}<div><b>{i.name}</b><small>{i.code||'—'} · {money(i.price)} × {i.qty}</small>{lineDiscountAmount(i)>0&&<small className="ar-line-discount">Discount {i.lineDiscountType==='percent'?Number(i.lineDiscountValue)+'% ':''}-{money(lineDiscountAmount(i))}</small>}</div><strong>{lineDiscountAmount(i)>0?<><s>{money(i.price*i.qty)}</s>{money(i.price*i.qty-lineDiscountAmount(i))}</>:money(i.price*i.qty)}</strong></div>)}{!cart.length&&<div className="ar-no-items"><span>🛒</span><b>No items</b><small>Select a category or search for a product</small></div>}</div>
    <div className="ar-order-total"><span>Subtotal <b>{money(subtotal)}</b></span><span>Discount <b>{money(disc)}</b></span><span>Tax <b>{money(tax)}</b></span><strong>Total <b>{money(grand)}</b></strong></div>
    <div className="ar-bottom-actions"><button onClick={async()=>{if(!cart.length){setNoticeLocal("No items to void.");return}if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before voiding the order.");return}if(posOrderMeta?.openOrderId&&!isPermissionAllowed(activeUser,"accessRefundVoid")){await showActionMessage("Void Order","You do not have permission to void a saved order. Ask a manager.");return}if(!await showActionConfirm("Void Order",posOrderMeta?.openOrderId?"Are you sure you want to void this order? It will also be removed from Saved sales.":"Are you sure you want to void this order?","Void order"))return;clearCurrentSale();setSelectedLineId(null);await showActionMessage("Void Order","Order voided successfully.")}}>▣<small>Void order</small></button><button className={saleLocked?"locked":""} onClick={()=>{if(saleLocked){setSaleLocked(false);setNoticeLocal("Sale unlocked.")}else{lockSale()}}}>♙<small>{saleLocked?"Unlock":"Lock"}</small></button><button onClick={()=>{if(saleLocked){setNoticeLocal("Sale is locked. Unlock the sale before repeating a round.");return}if(!cart.length){setRoundNotice(true);return}const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId)||cart[cart.length-1];if(i)addPos(products.find(p=>p.id===i.id)||i);}}>⇄<small>Repeat round</small></button></div>
   <div className={"pos-splitter pos-splitter-"+posSplit} role="separator" aria-orientation={posSplit==="y"?"horizontal":"vertical"} aria-label="Resize order panel" tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={posSplitDown} onDoubleClick={posSplitReset} onKeyDown={posSplitKeys}><span/></div></div>
   <div className={"ar-product-panel "+(virtualKeyboard?"keyboard-open":"")+(posSlide?" pos-slide-"+posSlide:"")} onTouchStart={posSwipeStart} onTouchEnd={posSwipeEnd} onAnimationEnd={()=>setPosSlide("")}>
    <div className="ar-search-row"><button style={{display:settings.order.showSearchOptions?undefined:"none"}} title="Search by name, code or barcode" className={posSearchMode==="All"?"search-mode-active":""} onClick={()=>{setPosSearchMode("All");setQ("")}}>✳</button><button style={{display:settings.order.showSearchOptions?undefined:"none"}} title="Search by barcode" className={posSearchMode==="Barcode"?"search-mode-active":""} onClick={()=>{setPosSearchMode("Barcode");setQ("")}}>▥</button><button style={{display:settings.order.showSearchOptions?undefined:"none"}} title="Search by code" className={posSearchMode==="Code"?"search-mode-active":""} onClick={()=>{setPosSearchMode("Code");setQ("")}}>#</button><button style={{display:settings.order.showSearchOptions?undefined:"none"}} title="Search by name" className={posSearchMode==="Name"?"search-mode-active":""} onClick={()=>{setPosSearchMode("Name");setQ("")}}>◆</button><input className="ar-search-input" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();submitPosSearch(e.currentTarget.value)}}} placeholder={posSearchMode==="All"?"Search products by name, code or barcode":"Search products by "+String(posSearchMode||"Name").toLowerCase()}/><span>⌕</span><button type="button" className={"ar-keyboard-btn "+(virtualKeyboard?"active":"")} title="Open virtual keyboard" aria-label="Open virtual keyboard" onClick={()=>{setVirtualKeyboard(v=>!v);setTimeout(()=>document.querySelector('.ar-search-input')?.focus(),0)}}>⌨</button></div>
    {q&&<div className="ar-search-hint">{filtered.length} product(s) found</div>}
    {settings.general.layout==="Standard" ? <div className="ar-standard-list">{filtered.length?<div className="ar-standard-table">{filtered.map(p=><button type="button" key={p.id} className="ar-standard-product-button" onClick={e=>{e.preventDefault();e.stopPropagation();addPos(p)}}><span className="pos-stock-badge">{stockOnHandText(p)}</span><span><b>{p.name}</b><small>{p.code||"No code"}{p.barcode?" · "+p.barcode:""}</small></span><strong>{money(p.price)}</strong></button>)}</div>:<Empty text="No products found."/>}</div> : <>
    {q?<><div className="ar-breadcrumb"><span>Products</span><b>›</b><strong>Search results</strong></div><div className="ar-grid-wrap" style={posGridStyle}>{filtered.length?posPageItems.map(p=><button type="button" className="ar-product-tile" key={p.id} onClick={e=>{e.preventDefault();e.stopPropagation();addPos(p)}}><span className="pos-stock-badge">{stockOnHandText(p)}</span><div className="ar-product-image"><img src={productImageSrc(p)} alt=""/></div><div className="product-card-body"><strong>{p.name}</strong><small>{p.code||'No code'}{p.barcode?" · "+p.barcode:""}</small><b>{money(p.price)}</b></div></button>):<Empty text="No products found."/>}</div></>:null}
    {!q&&catLevel==='root'&&<><div className="ar-breadcrumb"><span>Products</span><b>›</b><strong>Categories</strong></div><div className="ar-category-grid" style={posGridStyle}>{posPageItems.map(categoryTile)}</div></>}
    {!q&&catLevel==='group'&&<><div className="ar-breadcrumb"><button type="button" className="ar-back-link" onClick={goBackGroup}>← {currentGroup?(parentGroup||posCategory):'Categories'}</button>{currentGroup&&<><b>›</b><strong>{currentGroup}</strong></>}</div><div className="ar-grid-wrap" style={posGridStyle}><button type="button" className="ar-back-tile ar-back-primary" onClick={goBackGroup}><span>←</span><small>Back to {currentGroup?(parentGroup||posCategory):'Categories'}</small></button>{currentChildren.length?posPageItems.map(groupTile):(!currentGroup&&shown.length?posPageItems.map(p=><button type="button" className="ar-product-tile" key={p.id} onClick={e=>{e.preventDefault();e.stopPropagation();addPos(p)}}><span className="pos-stock-badge">{stockOnHandText(p)}</span><div className="ar-product-image"><img src={productImageSrc(p)} alt=""/></div><div className="product-card-body"><strong>{p.name}</strong><small>{p.code||'No code'}</small><b>{money(p.price)}</b></div></button>):<Empty text="No groups found in this category."/>)}</div></>}
    {!q&&catLevel==='items'&&<><div className="ar-breadcrumb"><button type="button" className="ar-back-link" onClick={goBackGroup}>← {parentGroup||posCategory}</button><b>›</b><strong>{currentGroup}</strong></div><div className="ar-grid-wrap" style={posGridStyle}><button type="button" className="ar-back-tile" onClick={goBackGroup}><span>←</span><small>Back to {parentGroup||posCategory}</small></button>{posPageItems.map(p=><button type="button" className="ar-product-tile" key={p.id} onClick={e=>{e.preventDefault();e.stopPropagation();addPos(p)}}><span className="pos-stock-badge">{stockOnHandText(p)}</span><div className="ar-product-image"><img src={productImageSrc(p)} alt=""/></div><div className="product-card-body"><strong>{p.name}</strong><small>{p.code||'No code'}</small><b>{money(p.price)}</b></div></button>)}</div></>}
    </>}
    {catLevel==='items'&&!shown.length&&<Empty text="No products found in this group."/>}
    <div className="ar-page-footer">
     <button type="button" className="ar-user-footer-btn" onClick={()=>{setShowUserMenu(v=>!v);setMenuOpen(false)}} title="Open user menu"><span><b>{activeUser?.name||activeUser?.username||"User"}</b></span><i>⌃</i></button>
     <button type="button" className="footer-home" title="Home" onClick={()=>{setQ("");setGroup("");setPosCategory("All Categories");setCatLevel("root");setPosPage(0)}}>⌂</button><span className="ar-pager"><span className="ar-pager-label">Page {posPageIndex+1} / {posPageCount}</span><button type="button" title="First page" disabled={posPageIndex===0} onClick={()=>setPosPage(0)}>│‹</button><button type="button" title="Previous page" disabled={posPageIndex===0} onClick={()=>setPosPage(posPageIndex-1)}>‹</button><button type="button" title="Next page" disabled={posPageIndex>=posPageCount-1} onClick={()=>setPosPage(posPageIndex+1)}>›</button><button type="button" title="Last page" disabled={posPageIndex>=posPageCount-1} onClick={()=>setPosPage(posPageCount-1)}>›│</button></span>
    </div>
   </div>
  </div>
  {menuOpen&&<div className="ar-menu-panel"><div className="ar-menu-title">POS - {activeUser?.name||activeUser?.username||"User"} <b onClick={()=>setMenuOpen(false)}>→</b></div>{(()=>{const display=String(activeUser?.name||activeUser?.username||"User").trim();const initials=display.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toUpperCase()||"U";const role=String(activeUser?.role||"User");return <div className="ar-user-identity ar-user-card" aria-label="Current user"><span className="ar-user-avatar" aria-hidden="true">{initials}</span><div className="ar-user-meta"><span className="ar-user-label">Username</span><b title={activeUser?.username||""}>{activeUser?.username||"—"}</b></div><span className={"ar-user-role role-"+role.toLowerCase().replace(/[^a-z]+/g,"-")} title="Role">{role}</span></div>})()}<OutletSwitcher user={activeUser} openSale={cart.length>0} variant="menu"/>{[["Management","Management","__management"],["Price Check","__module","accessPriceCheck"],["Warranty","__module","accessPriceCheck"],["Booking","__module","viewBookings"],["Cash In / Out","Cash In / Out","cashInOut"],["End of day","End of day","endOfDay"],["Sign out",null,"__signout"]].map(([label,target,perm])=>{const allowed=perm==="__management"?hasManagementAccess(activeUser):perm==="__signout"||isPermissionAllowed(activeUser,perm);return <button key={label} disabled={!allowed} className={!allowed?"permission-disabled":""} onClick={()=>{if(!allowed)return;setMenuOpen(false);if(perm==="__signout")signOut();else if(perm==="cashInOut")openCashInOut?.();else if(perm==="endOfDay")openEndOfDayFromPOS();else if(target==="__module")openPosModule?.(label);else if(target)setPage(target)}}>{label}</button>})}<InstallAppButton variant="menu"/><div className="ar-menu-date">{new Date().toLocaleDateString('en-GB')}</div><div className="ar-menu-footer spmanager-footer-controls" aria-label="POS controls">
 <button type="button" title="Settings" aria-label="Settings" onClick={openPosSettings}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M8 16v4"/></svg></button>
 <button type="button" title="Toggle full screen" aria-label="Toggle full screen" onClick={togglePosFullscreen}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5"/></svg></button>
 <button type="button" title="Exit application" aria-label="Exit application" onClick={exitPosApplication}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9M6.2 5.8a8 8 0 1 0 11.6 0"/></svg></button>
</div></div>}
  {showCustomer&&<div className="ar-modal-backdrop" onMouseDown={()=>setShowCustomer(false)}><div className="ar-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>POS CUSTOMER</small><h3>Select Customer</h3></div><button onClick={()=>setShowCustomer(false)}>×</button></div><div className="customer-modal-tools"><input autoFocus placeholder="Search customer name, phone or email..." value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)}/><button type="button" className="customer-refresh" disabled={customersBusy} onClick={refreshPosCustomers}>{customersBusy?"Loading…":"↻ Refresh"}</button><button onClick={()=>setShowAddCustomer(true)}>＋ Add customer</button></div>{customersError&&<div className="customer-refresh-error" role="alert">{customersError}</div>}<div className="ar-customer-list">{"walk-in customer".includes(customerSearch.trim().toLowerCase())&&<button className={isWalkInCustomer(customers,customer)?'chosen':''} onClick={()=>{setCustomer(WALK_IN_CUSTOMER);setShowCustomer(false);setCustomerSearch("")}}><span>♙</span><div><b>WALK-IN CUSTOMER</b></div><strong>{isWalkInCustomer(customers,customer)?'✓':''}</strong></button>}{customers.filter(c=>!c.archived&&(c.name+" "+(c.phone||"")+" "+(c.email||"")+" "+(c.vehicleNumber||"")).toLowerCase().includes(customerSearch.toLowerCase())).filter(c=>!isWalkInName(c)).sort((a,b)=>Number(b.dbId||b.id||0)-Number(a.dbId||a.id||0)).map(c=><button key={c.id} className={c.id===customer?'chosen':''} onClick={()=>{setCustomer(c.id);setShowCustomer(false);setCustomerSearch("")}}><span>♙</span><div><b>{c.name}</b><small>{c.phone} · {c.email}{c.vehicleNumber?" · "+c.vehicleNumber:""}</small></div><strong>{c.id===customer?'✓':''}</strong></button>)}{!"walk-in customer".includes(customerSearch.trim().toLowerCase())&&!customers.some(c=>!isWalkInName(c)&&(c.name+" "+(c.phone||"")+" "+(c.email||"")+" "+(c.vehicleNumber||"")).toLowerCase().includes(customerSearch.toLowerCase()))&&<div className="customer-empty">No customers found.</div>}</div></div></div>}
  {showAddCustomer&&<div className="ar-modal-backdrop customer-add-backdrop" onMouseDown={()=>setShowAddCustomer(false)}><div className="ar-modal customer-add-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>CUSTOMER MASTER</small><h3>Add customer</h3></div><button onClick={()=>setShowAddCustomer(false)}>×</button></div><div className="customer-add-form"><label>Vehicle Number <b className="required-mark">*</b><input autoFocus value={newCustomer.vehicleNumber} onChange={e=>setNewCustomer({...newCustomer,vehicleNumber:e.target.value.toUpperCase()})} onKeyDown={e=>{if(e.key==='Enter')addCustomer();if(e.key==='Escape')setShowAddCustomer(false)}} placeholder="e.g. VXX 1234"/></label><label>Name <small className="optional-mark">(optional)</small><input value={newCustomer.name} onChange={e=>setNewCustomer({...newCustomer,name:e.target.value.toUpperCase()})} onKeyDown={e=>{if(e.key==='Enter')addCustomer();if(e.key==='Escape')setShowAddCustomer(false)}} placeholder="Customer name"/></label><label>Phone <small className="optional-mark">(optional)</small><input value={newCustomer.phone} onChange={e=>setNewCustomer({...newCustomer,phone:e.target.value})} placeholder="012-xxx xxxx"/></label><label>Email <small className="optional-mark">(optional)</small><input value={newCustomer.email} onChange={e=>setNewCustomer({...newCustomer,email:e.target.value})} placeholder="customer@email.com"/></label></div><div className="modal-actions"><button className="secondary" onClick={()=>setShowAddCustomer(false)}>Cancel</button><button onClick={addCustomer} disabled={addingCustomer}>{addingCustomer?"Saving…":"✓ Save customer"}</button></div></div></div>}
  {discountScreen&&<div className="ar-modal-backdrop" onMouseDown={()=>setDiscountScreen(false)}><div className="ar-modal discount-screen" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head discount-head"><div><small>POS DISCOUNT</small><h3>Apply discount</h3><p>Discount the selected item or the whole sale, by percentage or fixed RM.</p></div><button className="discount-close" onClick={()=>setDiscountScreen(false)}>×</button></div><div className="discount-body"><div className="discount-scope" role="tablist" aria-label="Discount applies to"><button type="button" role="tab" aria-selected={discountScope==='item'} className={discountScope==='item'?'chosen':''} disabled={!discountLine} onClick={()=>pickDiscountScope('item')}><b>Selected item</b><small>{discountLine?discountLine.name:'Select an item in the order first'}</small></button><button type="button" role="tab" aria-selected={discountScope==='sale'} className={discountScope==='sale'?'chosen':''} onClick={()=>pickDiscountScope('sale')}><b>Whole sale</b><small>All items in this order</small></button></div><div className="discount-toggle"><button className={discountMode==='percent'?'chosen':''} onClick={()=>{setDiscountMode('percent');setDiscountValue(discount||0)}}><span>%</span><b>Percentage</b><small>Discount by %</small></button><button className={discountMode==='fixed'?'chosen':''} onClick={()=>{setDiscountMode('fixed');setDiscountValue(discountFixed||0)}}><span>RM</span><b>Fixed amount</b><small>Discount by RM</small></button></div><label className="discount-value-field"><span>Discount value</span><div className="discount-input-wrap"><strong>{discountMode==='percent'?'%':'RM'}</strong><input autoFocus type="text" inputMode="decimal" value={discountValue} onChange={e=>setDiscountValue(e.target.value.replace(/[^0-9.]/g,''))} onKeyDown={e=>{if(e.key==='Enter')applyDiscount();if(e.key==='Escape')setDiscountScreen(false)}} placeholder="0.00"/></div></label><div className="discount-preview"><div><span>{discountScope==='item'?'Item total':'Subtotal'}</span><b>{money(discountBase)}</b></div><div><span>New discount</span><b>{money(discountPreview)}</b></div><div className="discount-after"><span>{discountScope==='item'?'Item after discount':'Amount after discount'}</span><strong>{money(Math.max(0,discountBase-discountPreview))}</strong></div></div><div className="modal-actions discount-actions"><button className="secondary" onClick={()=>setDiscountScreen(false)}>Cancel</button><button className="discount-apply" onClick={applyDiscount}>✓ Apply discount</button></div></div></div></div>}
  {transferScreen&&<div className="ar-modal-backdrop" onMouseDown={()=>setTransferScreen(false)}><div className="ar-modal transfer-screen" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>TRANSFER / SPLIT ORDER</small><h3>Select items to transfer</h3></div><button onClick={()=>setTransferScreen(false)}>×</button></div><div className="transfer-items">{cart.map(i=><label key={i.lineId||i.id}><input type="checkbox" checked={transferSelection.has(i.lineId||i.id)} onChange={e=>setTransferSelection(a=>{const n=new Set(a);e.target.checked?n.add(i.lineId||i.id):n.delete(i.lineId||i.id);return n})}/><span>{i.name}</span><b>{i.qty} × {money(i.price)}</b></label>)}</div><div className="modal-actions transfer-modal-actions"><button className="secondary" onClick={()=>setTransferScreen(false)}>Cancel</button><button className="transfer-primary" onClick={makeTransfer}>Transfer selected</button></div></div></div>}
  {showUserMenu&&<div className="ar-user-menu-panel">
   <div className="ar-user-menu-head"><div><b>{activeUser?.name||activeUser?.username||"User"}</b><small>{activeUser?.role||"Staff"}</small></div><button type="button" onClick={()=>setShowUserMenu(false)}>×</button></div>
<div className="ar-user-menu-footer spmanager-footer-controls">
 <button type="button" title="Settings" aria-label="Settings" onClick={openPosSettings}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M8 16v4"/></svg></button>
 <button type="button" title="Toggle full screen" aria-label="Toggle full screen" onClick={togglePosFullscreen}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5"/></svg></button>
 <button type="button" title="Exit application" aria-label="Exit application" onClick={exitPosApplication}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9M6.2 5.8a8 8 0 1 0 11.6 0"/></svg></button>
</div>
  </div>}
  {permissionError&&<div className="permission-error-backdrop" onMouseDown={()=>setPermissionError(null)}>
    <div className="permission-error-dialog" onMouseDown={e=>e.stopPropagation()}>
      <div className="permission-error-icon">◉</div>
      <h2>{permissionError==='Management'?'Management access restricted':'Access denied'}</h2>
      <p>{permissionError==='Management'?`There are no management modules available for user ${activeUser?.name||activeUser?.username||'User'}. Please log in with a user that has access to at least one management module to continue.`:`User ${activeUser?.name||activeUser?.username||'User'} does not have permission to access ${permissionError}.`}</p>
      <button type="button" onClick={()=>setPermissionError(null)}>Close</button>
    </div>
  </div>}
  {virtualKeyboard&&<div className="virtual-keyboard-dock"><div className="virtual-keyboard-body">{virtualKeyboardRows.map((row,ri)=><div className="virtual-keyboard-row" key={ri}>{row.map(key=><button key={key} className={"virtual-key "+(key==="ENTER"?"enter":"")+(key==="BACKSPACE"?"backspace":"")+(key==="SPACE"?"space":"")+(key==="SHIFT"?"shift":"")+(key==="&123"?"symbols":"")+(key==="DOWN"?"down":"")+(key==="PREV"||key==="NEXT"?"nav":"")+(key==="LEFT"||key==="RIGHT"?"arrow":"")} onClick={()=>virtualKey(key)}>{key==="BACKSPACE"?"⌫":key==="ENTER"?"enter":key==="SPACE"?"":key==="SHIFT"?"⇧":key==="DOWN"?"▼":key==="PREV"?"prev":key==="NEXT"?"next":key==="LEFT"?"‹":key==="RIGHT"?"›":key}</button>)}</div>)}</div></div>}
  {paymentScreen&&<div className="ar-payment-screen"><div className="ar-payment-header"><div><span>Items</span><small>{cart.length} item line(s)</small></div><div className="payment-screen-actions"><button type="button" onClick={()=>{restoreCustomerCart();setPaymentScreen(false)}}>✕ Cancel</button><button onClick={()=>setTaxRate(Number(prompt("Tax rate (%)",String(taxRate)))||0)}>⌁ Taxes</button><button onClick={openDiscount}>% Discount</button><button onClick={()=>setNoticeLocal("Rounds selection is available when a sale contains multiple rounds.")}>▱ Rounds</button><button onClick={()=>setShowCustomer(true)}>♙ Customer</button></div></div><div className="ar-payment-body"><aside className="payment-type-column"><h3>Payment type</h3><div className="payment-type-buttons" style={settings.order.paymentRows>0?{display:"grid",gridTemplateRows:`repeat(${Math.max(1,Number(settings.order.paymentRows||1))},minmax(42px,auto))`,gridAutoFlow:"column"}:undefined}>{enabledPayments.map(x=><button type="button" className={payment===x.name?'chosen':''} key={x.id} onClick={()=>{selectPayment(x);setPaidAmount(x.markPaid?amountDue:0)}}>{x.name}</button>)}</div><button type="button" className="split-button" onClick={()=>{setSplitScreen(true);setSplitType(payment);setSplitAmount(paymentRemaining)}}>☷ Split payments</button></aside><main className="payment-main"><div className="payment-total-line"><span>Total:</span><b>{money(grand)}</b></div>{posDeposit>0&&<div className="payment-deposit"><div><span>Deposit {posOrderMeta.quotationNo}:</span><b>-{money(posDeposit)}</b></div><div className="payment-balance"><span>Balance due:</span><b>{money(amountDue)}</b></div></div>}<label className="paid-entry">Paid:<input autoFocus type="text" inputMode="decimal" value={paidAmount} onChange={e=>{const v=e.target.value.replace(/[^0-9.\-]/g,"");setPaidAmount(v)}} onKeyDown={e=>{if(e.key==='Enter')finishPayment()}}/><span>↗</span></label><div className="payment-rule-line"><span>Selected: <b>{payment}</b></span><span>{paymentTypes.find(x=>x.name===payment)?.changeAllowed?'Change allowed':'No change'}</span></div><div className="change-display"><span>Change:</span><b>{money(Math.max(0,Number(paidAmount||0)-amountDue))}</b></div><div className="payment-items-preview" style={{display:settings.order.showItemsOnPayment===false?"none":undefined}}>{cart.map(i=><div key={i.id}><span>{i.qty} × {i.name}</span><b>{money(i.price*i.qty)}</b></div>)}</div><button type="button" className="payment-complete ar-green" onClick={finishPayment} disabled={saleProcessing} aria-busy={saleProcessing}>{saleProcessing?"Processing payment…":"OK / Complete payment"}</button></main><div className="payment-numpad">{['1','2','3','⌫','4','5','6','C','7','8','9','↵','-','0','.',''].map((k,i)=><button key={i} onClick={()=>{if(!k)return;if(k==='C')setPaidAmount(0);else if(k==='⌫')setPaidAmount(String(paidAmount).slice(0,-1));else if(k==='↵')finishPayment();else setPaidAmount(String(paidAmount||'')+k)}}>{k}</button>)}</div></div></div>}
  {splitScreen&&<div className="ar-modal-backdrop"><div className="ar-modal split-payment-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>SPLIT PAYMENTS</small><h3>{money(amountDue)}</h3></div><button onClick={()=>setSplitScreen(false)}>×</button></div><div className="split-list">{splitPayments.map((x,i)=><div key={i}><span>{x.payment}</span><b>{money(x.amount)}</b></div>)}{!splitPayments.length&&<Empty text="No split payments added yet."/>}</div><div className="split-form"><select value={splitType} onChange={e=>setSplitType(e.target.value)}>{enabledPayments.map(x=><option key={x.id}>{x.name}</option>)}</select><input type="number" min="0" step="0.01" value={splitAmount} onChange={e=>setSplitAmount(e.target.value)}/><button onClick={addSplit}>Add payment</button></div><div className="payment-summary"><span>Paid <b>{money(totalPaid)}</b></span><span>Remaining <b>{money(paymentRemaining)}</b></span></div><div className="modal-actions"><button className="secondary" onClick={()=>setSplitScreen(false)}>Done</button></div></div></div>}
  {ageGateProduct&&<div className="ar-modal-backdrop"><div className="ar-modal pos-integration-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>AGE RESTRICTION</small><h3>Age verification</h3></div><button type="button" onClick={()=>setAgeGateProduct(null)}>×</button></div><p>This product requires age restriction <b>{ageGateProduct.product.ageRestriction}</b>. Confirm the customer meets the required age before adding the item.</p><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setAgeGateProduct(null)}>Cancel</button><button type="button" onClick={()=>{const x=ageGateProduct;setAgeGateProduct(null);if(priceChangeAllowedFor(x.product)){setPendingPriceProduct(x.product);setPendingPriceQuantity(x.qty);setPriceValue(String(Number(x.product.price||0)));setPriceScreen(true)}else{const ok=add(x.product,x.qty);if(ok){setNextQuantity(1);setSelectedLineId(x.product.id)}}}}>Confirm & Add</button></div></div></div>}
  {orderNameScreen&&<div className="ar-modal-backdrop"><div className="ar-modal pos-integration-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>OPEN SALE</small><h3>Order name</h3></div><button type="button" onClick={()=>setOrderNameScreen(false)}>×</button></div><label>Order name<input autoFocus value={orderNameValue} onChange={e=>setOrderNameValue(e.target.value)} /></label><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setOrderNameScreen(false)}>Cancel</button><button type="button" onClick={()=>{const name=orderNameValue.trim();if(settings.order.orderNameRequired&&!name){setNoticeLocal('Order name is required.');return}const meta=syncOrderMeta({name});setOrderNameScreen(false);if(orderNameSaveMode)saveOpenOrder(meta)}}>{orderNameSaveMode?'Save sale':'Apply'}</button></div></div></div>}
  {commentScreen&&<div className="ar-modal-backdrop"><div className="ar-modal pos-integration-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>COMMENT</small><h3>Add comment</h3></div><button type="button" onClick={()=>setCommentScreen(false)}>×</button></div><label>Comment<textarea autoFocus rows="5" value={commentValue} onChange={e=>setCommentValue(e.target.value)} placeholder="Write comment here..."/></label><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setCommentScreen(false)}>Cancel</button><button type="button" onClick={()=>{syncOrderMeta({comment:commentValue});const key=selectedLineId;if(key)setCart(c=>c.map(x=>(x.lineId||x.id)===key?{...x,comment:commentValue}:x));setCommentScreen(false)}}>Apply comment</button></div></div></div>}
  {serviceTypeScreen&&<div className="ar-modal-backdrop"><div className="ar-modal pos-integration-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>ORDER</small><h3>Service type</h3></div><button type="button" onClick={()=>setServiceTypeScreen(false)}>×</button></div><select autoFocus value={serviceTypeValue} onChange={e=>setServiceTypeValue(e.target.value)}><option>Dine In</option><option>Takeaway</option><option>Delivery</option><option>Pickup</option><option>Installation</option><option>Service</option></select>{settings.order.floorPlans&&<button type="button" className="secondary" onClick={()=>{setTableScreen(true);setServiceTypeScreen(false)}}>Select table {tableValue?"(Table "+tableValue+")":""}</button>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setServiceTypeScreen(false)}>Cancel</button><button type="button" onClick={()=>{syncOrderMeta({serviceType:serviceTypeValue});setServiceTypeScreen(false)}}>Apply</button></div></div></div>}
  {settings.order.floorPlans&&tableScreen&&<div className="ar-modal-backdrop"><div className="ar-modal pos-integration-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>FLOOR PLAN</small><h3>Select table</h3></div><button type="button" onClick={()=>setTableScreen(false)}>×</button></div><div className="table-picker-grid">{Array.from({length:12},(_,i)=>String(i+1)).map(t=>{const occupied=occupiedTables?.has?.(t);return <button type="button" className={(tableValue===t?'chosen ':'')+(occupied?'occupied':'')} key={t} onClick={()=>setTableValue(t)}>Table {t}{occupied?<small style={{display:"block",fontSize:10,opacity:.75}}>Occupied</small>:null}</button>})}</div>{settings.order.showAllOccupiedTables&&occupiedTables?.size?<small style={{display:"block",marginTop:8,opacity:.7}}>Occupied tables: {[...occupiedTables].join(", ")}</small>:null}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setTableScreen(false)}>Cancel</button><button type="button" onClick={()=>{syncOrderMeta({table:tableValue});setTableScreen(false)}}>Apply</button></div></div></div>}
  {savedScreen&&<div className="ar-modal-backdrop"><div className="ar-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>OPEN SALES</small><h3>Saved sales</h3></div><button onClick={()=>setSavedScreen(false)}>×</button></div>{orders.length?<div className="transfer-items">{orders.slice().reverse().map(o=><button key={o.id} onClick={()=>{setSavedScreen(false);retrieveOpenOrder?.(o.id)}}><span>{o.name}</span><b>{o.items?.length||0} item(s)</b></button>)}</div>:<Empty text="No saved sales."/>}</div></div>}
  {priceScreen&&<div className="ar-modal-backdrop price-keypad-backdrop" onMouseDown={()=>{setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1)}}><div className="ar-modal price-keypad-modal" onMouseDown={e=>e.stopPropagation()}><div className="price-keypad-head"><div><small>POS / PRICE</small><h3>Change price</h3>{(()=>{const i=pendingPriceProduct||cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);return i?<p>Product <b>"{i.name}"</b><br/><span>Price: {money(i.originalPrice??i.price)}</span></p>:null})()}</div><button type="button" aria-label="Close" onClick={()=>{setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1)}}>×</button></div><div className="price-keypad-display"><input autoFocus aria-label="New price" type="text" inputMode="decimal" value={priceValue} onChange={e=>setPriceValue(e.target.value.replace(/[^0-9.\-]/g,""))} onKeyDown={e=>{if(e.key==="Enter")applyPrice();if(e.key==="Escape"){setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1)}}}/><span>RM</span></div><div className="price-keypad-grid">{['1','2','3','⌫','4','5','6','Esc','7','8','9','Enter','−','0','.'].map((k,i)=><button key={i} type="button" className={k==='Enter'?'enter-key':k==='Esc'?'esc-key':k==='⌫'?'backspace-key':k==='−'?'minus-key':''} onClick={()=>{if(!k)return;if(k==='Enter'){applyPrice();return}if(k==='Esc'){setPriceScreen(false);return}if(k==='⌫'){setPriceValue(v=>String(v).slice(0,-1));return}if(k==='−'){setPriceValue(v=>v.startsWith('-')?v.slice(1):'-'+v);return}setPriceValue(v=>String(v||'')+k)}}>{k}</button>)}</div><div className="price-keypad-footer"><button type="button" className="secondary" onClick={()=>{setPriceScreen(false);setPendingPriceProduct(null);setPendingPriceQuantity(1)}}>Cancel</button><button type="button" onClick={applyPrice}>Apply price</button></div></div></div>}
  {quantityScreen&&<div className="ar-modal-backdrop quantity-modal-backdrop" onMouseDown={()=>setQuantityScreen(false)}><div className="ar-modal quantity-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head quantity-modal-head"><div><h3>Change quantity</h3></div><button type="button" onClick={()=>setQuantityScreen(false)}>×</button></div><div className="quantity-modal-body"><label>Quantity<input autoFocus type="number" min="1" step="1" value={quantityValue} onChange={e=>setQuantityValue(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){const n=Number(quantityValue);if(n>0){const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);if(i){changeQty(i.lineId||i.id,n-i.qty)}else{setNextQuantity(n)}setQuantityScreen(false)}}if(e.key==="Escape")setQuantityScreen(false)}} /></label></div><div className="modal-actions quantity-modal-actions"><button type="button" className="secondary" onClick={()=>setQuantityScreen(false)}>Cancel</button><button type="button" onClick={()=>{const n=Number(quantityValue);if(n>0){const i=cart.find(x=>(x.lineId||x.id)===selectedLineId||x.productId===selectedLineId);if(i){changeQty(i.lineId||i.id,n-i.qty)}else{setNextQuantity(n)}setQuantityScreen(false)}}}>OK</button></div></div></div>}
  {noticeLocal&&<div className="ar-local-notice" onClick={()=>setNoticeLocal("")}>{noticeLocal}</div>}
  {roundNotice&&<div className="ar-round-notice" role="alert"><span className="ar-round-notice-icon">i</span><span>No items on order.<br/>Repeat round can be done only if the round exists.</span><button aria-label="Close" onClick={()=>setRoundNotice(false)}>×</button></div>}
  {lastSale&&<div className="receipt-modal-backdrop"><div className="receipt-modal receipt-choice-modal"><div className="receipt-change"><span>💵 Change:</span><b>{money(lastSale.change||0)}</b></div><h2>How would the customer like their receipt?</h2><div className="receipt-choice-grid">{lastSale.receiptAllowed!==false&&<button onClick={()=>printReceipt(lastSale)}>▤<span>Print receipt</span></button>}<button onClick={()=>{const c=customers.find(x=>String(x.id)===String(lastSale?.customerId))||null;printInvoice({...lastSale,customerId:c?.id||lastSale?.customerId,customerName:c?.name||lastSale?.customerName,customer:c||lastSale?.customer},company,customers,settings)}}>▣<span>Print invoice</span></button><button onClick={()=>emailReceipt(lastSale)}>✉<span>Send email</span></button>{receiptWhatsapp?<div className="receipt-wa-tile"><button className="receipt-whatsapp receipt-wa-direct" disabled={receiptSharing} onClick={()=>whatsappReceipt(lastSale,true)} title={`Open WhatsApp chat with ${formatWhatsappNumber(receiptWhatsapp)}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M8.8 8c-.5 2.6 3.2 7 6.4 7.3.8 0 1.5-.8 1.5-1.6l-2-1-.9.8c-1.1-.5-2-1.4-2.5-2.5l.8-.9-1-2c-.8 0-1.6.6-1.8 0Z" fill="currentColor"/></svg><span>{receiptSharing?"Preparing link…":"WhatsApp customer"}</span><small>{receiptCustomer?.name?`${receiptCustomer.name} · `:""}{formatWhatsappNumber(receiptWhatsapp)}</small></button><button type="button" className="receipt-wa-alt" disabled={receiptSharing} onClick={()=>whatsappReceipt(lastSale,false)}>Wrong number? Share document</button></div>:<button className="receipt-whatsapp" disabled={receiptSharing} onClick={()=>whatsappReceipt(lastSale,false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M8.8 8c-.5 2.6 3.2 7 6.4 7.3.8 0 1.5-.8 1.5-1.6l-2-1-.9.8c-1.1-.5-2-1.4-2.5-2.5l.8-.9-1-2c-.8 0-1.6.6-1.8 0Z" fill="currentColor"/></svg><span>{receiptSharing?"Preparing PDF…":"Share document"}</span></button>}<button onClick={()=>savePdfReceipt(lastSale)} disabled={receiptSaving} aria-busy={receiptSaving}>⌁<span>{receiptSaving?"Preparing PDF…":"Save as PDF"}</span></button><button onClick={()=>setNoteBox({sale:lastSale,note:lastSale.note||"",internalNote:lastSale.internalNote||""})}>✎<span>Add notes</span></button></div><div className="receipt-done-row"><button onClick={closeLastSale}>Done</button></div></div></div>}
 </section>
}

const CODE128B_PATTERNS=["11011001100","11001101100","11001100110","10010011000","10010001100","10001001100","10011001000","10011000100","10001100100","11001001000","11001000100","11000100100","10110011100","10011011100","10011001110","10111001100","10011101100","10011100110","11001110010","11001011100","11001001110","11011100100","11001110100","11101101110","11101001100","11100101100","11100100110","11101100100","11100110100","11100110010","11011011000","11011000110","11000110110","10100011000","10001011000","10001000110","10110001000","10001101000","10001100010","11010001000","11000101000","11000100010","10110111000","10110001110","10001101110","10111011000","10111000110","10001110110","11101110110","11010001110","11000101110","11011101000","11011100010","11011101110","11101011000","11101000110","11100010110","11101101000","11101100010","11100011010","11101111010","11001000010","11110001010","10110000100","10110010000","10011010000","10011000010","10000110010","11000010010","11001010000","11110111010","11000010100","10001111010","10100111100","10000111100","10000101110","11101011100","11101001110","11100101110","11101110100","11101110010","11101011010","11111011010","11110101110","11110100110","11110100010","11011011110","11011001110","11011110110","11110110110","10101111000","10100011110","10001011110","10111101000","10111100010","11110101000","11110100010","11110110010","11111010100","11111010010","11111011010","11001000010","11111001010","11111000100","11110000100","11110010000","11110001000","11100010100","11100010010","11101111010","11001000010","11110011010","11110000110","11110001110","11101000010","11101001000","11101000100","11100010110","11100010010","11101101010","11101100110","11100110110","11100110010","11101101110","11100101110","11101110110","11101111010","11101111010","11001000010"];
const EAN_L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const EAN_G=["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
const EAN_R=["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
const EAN_PARITY=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
const CODE39={"0":"101001101101","1":"110100101011","2":"101100101011","3":"110110010101","4":"101001101011","5":"110100110101","6":"101100110101","7":"101001011011","8":"110100101101","9":"101100101101","A":"110101001011","B":"101101001011","C":"110110100101","D":"101011001011","E":"110101100101","F":"101101100101","G":"101010011011","H":"110101001101","I":"101101001101","J":"101011001101","K":"110101010011","L":"101101010011","M":"110110101001","N":"101011010011","O":"110101101001","P":"101101101001","Q":"101010110011","R":"110101011001","S":"101101011001","T":"101011011001","U":"110010101011","V":"100110101011","W":"110011010101","X":"100101101011","Y":"110010110101","Z":"100110110101","-":"100101011011",".":"110010101101"," ":"100110101101","$":"100100100101","/":"100100101001","+":"100101001001","%":"101001001001","*":"100101101101"};
function checksumEAN13(v){const d=String(v).replace(/\D/g,"").slice(0,12).padStart(12,"0");let sum=0;for(let i=0;i<12;i++)sum+=Number(d[i])*(i%2?3:1);return d+((10-(sum%10))%10)}
function checksumEAN8(v){const d=String(v).replace(/\D/g,"").slice(0,7).padStart(7,"0");let sum=0;for(let i=0;i<7;i++)sum+=Number(d[i])*(i%2?1:3);return d+((10-(sum%10))%10)}
function code128Pattern(text){let t=String(text||"").replace(/[^\x20-\x7E]/g,"");if(!t)t="0";const vals=[104,...[...t].map(ch=>ch.charCodeAt(0)-32)];let sum=104;for(let i=1;i<vals.length;i++)sum+=vals[i]*i;vals.push(sum%103,106);return vals.map(v=>CODE128B_PATTERNS[v]||CODE128B_PATTERNS[0]).join("")}
function eanPattern(value,type){if(type==="EAN8"){const d=checksumEAN8(value);return "101"+d.slice(0,4).split("").map(x=>EAN_L[Number(x)]).join("")+"01010"+d.slice(4).split("").map(x=>EAN_R[Number(x)]).join("")+"101"}const d=checksumEAN13(value),p=EAN_PARITY[Number(d[0])];return "101"+d.slice(1,7).split("").map((x,i)=>p[i]==="L"?EAN_L[Number(x)]:EAN_G[Number(x)]).join("")+"01010"+d.slice(7).split("").map(x=>EAN_R[Number(x)]).join("")+"101"}
function code39Pattern(text){const t="*"+String(text||"").toUpperCase().replace(/[^0-9A-Z. $/+\-%-]/g,"-")+"*";return [...t].map(ch=>CODE39[ch]||CODE39["-"]).join("0")}
function itfPattern(text){let d=String(text||"").replace(/\D/g,"");if(d.length%2)d="0"+d;const map=["nnwwn","wnnnw","nwnnw","wwnnn","nnwnw","wnwnn","nwwnn","nnnww","wnnwn","nwnwn"];let out="1010";for(let i=0;i<d.length;i+=2){const a=map[Number(d[i])],b=map[Number(d[i+1])];for(let j=0;j<5;j++){const wa=a[j]==="w"?3:1,wb=b[j]==="w"?3:1;out+=("1".repeat(wa)+"0".repeat(wb))}}return out+"11101"}
function barcodeBits(value,type){if(type==="EAN13"||type==="EAN8")return eanPattern(value,type);if(type==="CODE 39")return code39Pattern(value);if(type==="Interleaved 2 of 5 (ITF)")return itfPattern(value);if(type==="UPC A"){const d=String(value||"").replace(/\D/g,"").slice(-12).padStart(12,"0");return eanPattern("0"+d,"EAN13")}return code128Pattern(value)}

const barcodeTextForPreview=(value,type)=>{
 const raw=String(value||"").replace(/\D/g,"");
 if(type==="EAN13") return checksumEAN13(value);
 if(type==="EAN8") return checksumEAN8(value);
 if(type==="UPC A") return raw.slice(-12).padStart(12,"0");
 if(type==="UPC E0"||type==="UPC E1") return raw.slice(-6).padStart(6,"0");
 return String(value||"");
};
const PRICE_TAGS_STORAGE_KEY="sp-manager-pos-price-tags-settings-v23-sp-manager-original-roll-controls";
const loadPriceTagSetting=(key,fallback)=>{try{const saved=load("priceTagSettings",null);if(saved&&Object.prototype.hasOwnProperty.call(saved,key))return saved[key];const raw=localStorage.getItem(PRICE_TAGS_STORAGE_KEY);if(!raw)return fallback;const legacy=JSON.parse(raw);return Object.prototype.hasOwnProperty.call(legacy,key)?legacy[key]:fallback}catch(_){return fallback}};
// Paper presets. "roll" = continuous roll (receipt printer, unlimited height); "label" = die-cut label stock, one label per page.
const PRICE_TAG_PAPERS=[
 {group:"Paper",items:[["A4",210,297],["A5",148,210],["A6",105,148],["Letter",215.9,279.4],["Legal",215.9,355.6]]},
 {group:"Thermal receipt roll",items:[["Roll 58 mm",58,0,"roll"],["Roll 80 mm",80,0,"roll"]]},
 {group:"Thermal label",items:[["Label 40 x 30 mm",40,30,"label"],["Label 50 x 30 mm",50,30,"label"],["Label 50 x 25 mm",50,25,"label"],["Label 60 x 40 mm",60,40,"label"],["Label 100 x 50 mm",100,50,"label"],["4 x 6 in",101.6,152.4,"label"]]}
];
const PRICE_TAG_BARCODES=["EAN13","EAN8","UPC A","UPC E0","UPC E1","CODE 39","CODE 128","CODE 93","Interleaved 2 of 5 (ITF)","CODABAR"];
// Number field that lets the user clear and retype; the value is committed when it is a valid number.
function PtNum({value,onChange,disabled,min=0,step="0.1",label}){
 const[text,setText]=useState(String(value));
 useEffect(()=>{setText(t=>Number(t)===Number(value)&&t!==""?t:String(value))},[value]);
 return <input type="number" aria-label={label} value={disabled?String(value):text} min={min} step={step} disabled={disabled} onChange={e=>{setText(e.target.value);const n=Number(e.target.value);if(e.target.value!==""&&Number.isFinite(n)&&n>=min)onChange(n)}} onBlur={()=>setText(String(value))}/>;
}
function PtSwitch({checked,onChange,label}){return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={"ptx-switch"+(checked?" on":"")} onClick={()=>onChange(!checked)}><i/></button>}
const ptxIcon={
 all:<svg viewBox="0 0 16 16"><path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5" stroke="currentColor" strokeWidth="1.6" fill="none"/></svg>,
 barcode:<svg viewBox="0 0 16 16"><path d="M2 3v10M4 3v10M5.5 3v10M8 3v10M10 3v10M11.5 3v10M14 3v10" stroke="currentColor" strokeWidth="1.1"/></svg>,
 tag:<svg viewBox="0 0 16 16"><path d="M1.5 2.5v5l7 7 6-6-7-7h-5z" fill="currentColor"/><circle cx="4.6" cy="5.1" r="1.2" fill="#1d6fb8"/></svg>,
 search:<svg viewBox="0 0 16 16"><circle cx="6.8" cy="6.8" r="4.6" stroke="currentColor" strokeWidth="1.6" fill="none"/><path d="M10.3 10.3l4 4" stroke="currentColor" strokeWidth="1.8"/></svg>,
 info:<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" fill="none"/><path d="M12 10.5v7M12 6.5v1.6" stroke="currentColor" strokeWidth="1.8"/></svg>,
 print:<svg viewBox="0 0 16 16"><path d="M4 1.5h8v4H4z" fill="#fff" stroke="#555"/><rect x="1" y="5.5" width="14" height="6.5" rx="1" fill="#6b7280"/><path d="M4 9.5h8v5H4z" fill="#fff" stroke="#555"/></svg>,
 save:<svg viewBox="0 0 16 16"><path d="M1.5 1.5h10l3 3v10h-13z" fill="#2563eb"/><path d="M4 1.5h6v4H4z" fill="#dbeafe"/><path d="M3.5 9h9v5.5h-9z" fill="#fff"/></svg>,
 first:<svg viewBox="0 0 16 16"><path d="M3 3v10" stroke="currentColor" strokeWidth="1.6"/><path d="M13 3L5 8l8 5z" fill="currentColor"/></svg>,
 prev:<svg viewBox="0 0 16 16"><path d="M11 3L4 8l7 5z" fill="currentColor"/></svg>,
 next:<svg viewBox="0 0 16 16"><path d="M5 3l7 5-7 5z" fill="currentColor"/></svg>,
 last:<svg viewBox="0 0 16 16"><path d="M13 3v10" stroke="currentColor" strokeWidth="1.6"/><path d="M3 3l8 5-8 5z" fill="currentColor"/></svg>,
 fitWidth:<svg viewBox="0 0 16 16"><path d="M1 8h14M1 8l3-3M1 8l3 3M15 8l-3-3M15 8l-3 3" stroke="currentColor" strokeWidth="1.4" fill="none"/><path d="M6 2v3M10 2v3M6 11v3M10 11v3" stroke="currentColor" strokeWidth="1.4"/></svg>,
 fitPage:<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" stroke="currentColor" strokeWidth="1.4" fill="none"/><rect x="4" y="5" width="8" height="6" fill="currentColor"/></svg>,
 actual:<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="currentColor"/></svg>,
 page:<svg viewBox="0 0 16 16"><rect x="4" y="1.5" width="8" height="13" stroke="currentColor" strokeWidth="1.2" fill="none"/></svg>
};

const LABEL_TAGS_STORAGE_KEY="sp_label_printing_layout_v2";
const LABEL_TAGS_DEFAULTS={paper:"Label 40 x 30 mm",roll:false,pageW:40,pageH:30,columns:1,labelW:40,labelH:30,showCode:false,barcodeType:"CODE 128",nameSize:13,priceSize:20,barcodeHeight:8,productMode:"all"};
const loadLabelTagSetting=(key,fallback)=>{const def=Object.prototype.hasOwnProperty.call(LABEL_TAGS_DEFAULTS,key)?LABEL_TAGS_DEFAULTS[key]:fallback;try{const x=JSON.parse(localStorage.getItem(LABEL_TAGS_STORAGE_KEY)||"{}");return Object.prototype.hasOwnProperty.call(x,key)?x[key]:def}catch(_){return def}};
function PriceTagsModal({products,money,onClose,setNotice,settings,priceTagSettings,onPriceTagSettings,groups=[],groupMeta={},mode="price",initialQty=null}){
 const labelMode=mode==="labels";
 const S=labelMode?loadLabelTagSetting:loadPriceTagSetting;
 const title=labelMode?"Label printing":"Price tags";
 const [paper,setPaper]=useState(()=>S("paper","A4")),[roll,setRoll]=useState(()=>S("roll",true)),[pageW,setPageW]=useState(()=>Math.max(10,Number(S("pageW",210))||210)),[pageH,setPageH]=useState(()=>Math.max(10,Number(S("pageH",297))||297)),[margins,setMargins]=useState(()=>({top:0,left:0,right:0,bottom:0,...(S("margins",{})||{})})),[columns,setColumns]=useState(()=>Math.max(1,Number(S("columns",2))||2)),[labelW,setLabelW]=useState(()=>Math.max(5,Number(S("labelW",50))||50)),[labelH,setLabelH]=useState(()=>Math.max(5,Number(S("labelH",35))||35)),[rowGap,setRowGap]=useState(()=>Math.max(0,Number(S("rowGap",0))||0)),[colGap,setColGap]=useState(()=>Math.max(0,Number(S("colGap",0))||0));
 const [showName,setShowName]=useState(()=>S("showName",true)),[showPrice,setShowPrice]=useState(()=>S("showPrice",true)),[showCode,setShowCode]=useState(()=>S("showCode",false)),[showBarcode,setShowBarcode]=useState(()=>S("showBarcode",true)),[taxInclusive,setTaxInclusive]=useState(()=>S("taxInclusive",true)),[borders,setBorders]=useState(()=>S("borders",false)),[centerV,setCenterV]=useState(()=>Boolean(S("centerV",true))),[barcodeType,setBarcodeType]=useState(()=>S("barcodeType","EAN13")),[nameSize,setNameSize]=useState(()=>Math.max(6,Number(S("nameSize",11))||11)),[priceSize,setPriceSize]=useState(()=>Math.max(6,Number(S("priceSize",23))||23)),[barcodeHeight,setBarcodeHeight]=useState(()=>Math.max(6,Math.min(60,Number(S("barcodeHeight",14))||14))),[selected,setSelected]=useState(()=>labelMode?Object.keys(initialQty||{}):(Array.isArray(S("selected",[]))?S("selected",[]):[])),[qtyMap,setQtyMap]=useState(()=>({...(initialQty||{})})),[copies,setCopies]=useState(()=>Math.max(1,Number(S("copies",1))||1)),[printerLanguage,setPrinterLanguage]=useState(()=>S("printerLanguage","TSPL")),[productMode,setProductMode]=useState(()=>{const m=S("productMode","name");return["all","barcode","code","name"].includes(m)?m:"name"});
 const [query,setQuery]=useState(""),[previewZoom,setPreviewZoom]=useState(1),[previewPage,setPreviewPage]=useState(1),[menu,setMenu]=useState(""),[hydrated,setHydrated]=useState(false);
 const [panelW,setPanelW]=useStoredSize("sp_price_tags_panel_width",340,280,560);
 const previewRef=React.useRef(null),searchRef=React.useRef(null);
 // Settings saved on the server win over the browser copy once they arrive.
 const hydratedOnce=React.useRef(false);
 useEffect(()=>{if(hydratedOnce.current)return;hydratedOnce.current=true;const x=!labelMode&&priceTagSettings&&typeof priceTagSettings==="object"?priceTagSettings:{};const num=(v,min,def)=>Math.max(min,Number(v)||def);if(Object.keys(x).length){if(x.paper!==undefined)setPaper(x.paper);if(x.roll!==undefined)setRoll(Boolean(x.roll));if(x.pageW!==undefined)setPageW(num(x.pageW,10,210));if(x.pageH!==undefined)setPageH(num(x.pageH,10,297));if(x.margins&&typeof x.margins==="object")setMargins(m=>({...m,...x.margins}));if(x.columns!==undefined)setColumns(num(x.columns,1,2));if(x.labelW!==undefined)setLabelW(num(x.labelW,5,50));if(x.labelH!==undefined)setLabelH(num(x.labelH,5,35));if(x.rowGap!==undefined)setRowGap(Math.max(0,Number(x.rowGap)||0));if(x.colGap!==undefined)setColGap(Math.max(0,Number(x.colGap)||0));if(x.showName!==undefined)setShowName(Boolean(x.showName));if(x.showPrice!==undefined)setShowPrice(Boolean(x.showPrice));if(x.showCode!==undefined)setShowCode(Boolean(x.showCode));if(x.showBarcode!==undefined)setShowBarcode(Boolean(x.showBarcode));if(x.taxInclusive!==undefined)setTaxInclusive(Boolean(x.taxInclusive));if(x.borders!==undefined)setBorders(Boolean(x.borders));if(x.barcodeType!==undefined)setBarcodeType(x.barcodeType);if(x.nameSize!==undefined)setNameSize(num(x.nameSize,6,11));if(x.priceSize!==undefined)setPriceSize(num(x.priceSize,6,23));if(x.barcodeHeight!==undefined)setBarcodeHeight(Math.max(6,Math.min(60,Number(x.barcodeHeight)||14)));if(Array.isArray(x.selected))setSelected(x.selected);if(x.copies!==undefined)setCopies(num(x.copies,1,1));if(x.printerLanguage!==undefined)setPrinterLanguage(x.printerLanguage);if(["all","barcode","code","name"].includes(x.productMode))setProductMode(x.productMode)}setHydrated(true)},[priceTagSettings]);
 useEffect(()=>{if(!hydrated)return;const state={paper,roll,pageW,pageH,margins,columns,labelW,labelH,rowGap,colGap,showName,showPrice,showCode,showBarcode,taxInclusive,borders,centerV,barcodeType,nameSize,priceSize,barcodeHeight,selected,copies,printerLanguage,productMode};if(labelMode){const{selected:_s,...layout}=state;try{localStorage.setItem(LABEL_TAGS_STORAGE_KEY,JSON.stringify(layout))}catch(_){}return}save("priceTagSettings",state);onPriceTagSettings?.(state);try{localStorage.setItem(PRICE_TAGS_STORAGE_KEY,JSON.stringify(state))}catch(_){}},[hydrated,paper,roll,pageW,pageH,margins,columns,labelW,labelH,rowGap,colGap,showName,showPrice,showCode,showBarcode,taxInclusive,borders,centerV,barcodeType,nameSize,priceSize,barcodeHeight,selected,copies,printerLanguage,productMode]);
 useEffect(()=>{if(!menu)return;const close=()=>setMenu("");window.addEventListener("click",close);return()=>window.removeEventListener("click",close)},[menu]);

 // ---- Products: search adds to the selection; with nothing selected every active product is printed.
 const active=useMemo(()=>products.filter(p=>p.active!==false),[products]);
 const byId=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products]);
 const barcodesOf=p=>[p.barcode,...(Array.isArray(p.barcodes)?p.barcodes:[])].filter(Boolean).map(String);
 const text=query.trim().toLowerCase();
 const matches=useMemo(()=>{if(!text)return[];return active.filter(p=>{const name=String(p.name||"").toLowerCase(),code=String(p.code||"").toLowerCase(),bc=barcodesOf(p).join(" ").toLowerCase();if(productMode==="barcode")return bc.includes(text);if(productMode==="code")return code.includes(text);if(productMode==="name")return name.includes(text);return name.includes(text)||code.includes(text)||bc.includes(text)}).slice(0,40)},[active,text,productMode]);
 const addProduct=p=>{if(!p)return;setSelected(s=>s.includes(p.id)?s:[...s,p.id]);setQtyMap(m=>m[p.id]?m:{...m,[p.id]:1});setQuery("");searchRef.current?.focus()};
 // ---- Print by group: adds every active product of the chosen group and its subgroups.
 const groupOf=p=>String(p.group||p.category||"");
 const groupList=useMemo(()=>{const names=[...new Set([...(Array.isArray(groups)?groups:[]),...active.map(groupOf).filter(Boolean)])];const par=n=>{const x=String(groupMeta?.[n]?.parent||"");return x&&x!==n&&names.includes(x)?x:""};const kids=n=>names.filter(c=>par(c)===n).sort((a,b)=>(Number(groupMeta?.[a]?.rank)||0)-(Number(groupMeta?.[b]?.rank)||0)||a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));const out=[],seen=new Set();const walk=(n,d)=>{if(seen.has(n))return;seen.add(n);const branch=[n];const collect=x=>{kids(x).forEach(c=>{if(!branch.includes(c)){branch.push(c);collect(c)}})};collect(n);const set=new Set(branch);const ids=active.filter(p=>set.has(groupOf(p))).map(p=>p.id);out.push({name:n,depth:d,ids});kids(n).forEach(c=>walk(c,d+1))};kids("").forEach(n=>walk(n,0));names.forEach(n=>walk(n,0));return out.filter(g=>g.ids.length)},[groups,groupMeta,active]);
 const addGroup=name=>{const g=groupList.find(x=>x.name===name);if(!g)return;const before=new Set(selected);const added=g.ids.filter(id=>!before.has(id));setSelected(s=>[...s,...g.ids.filter(id=>!s.includes(id))]);setQtyMap(m=>({...m,...Object.fromEntries(g.ids.filter(id=>!m[id]).map(id=>[id,1]))}));setNotice?.(added.length?`${added.length} product${added.length===1?"":"s"} added from ${name}.`:`All products in ${name} are already selected.`)};
 const qtyOf=p=>labelMode?Math.max(1,Math.min(999,Number(qtyMap[p.id])||1)):1;
 const setQtyOf=(id,v)=>setQtyMap(m=>({...m,[id]:Math.max(1,Math.min(999,Math.round(Number(v)||1)))}));
 const searchKey=e=>{if(e.key==="Escape"){setQuery("");return}if(e.key!=="Enter")return;e.preventDefault();const exact=active.find(p=>(productMode!=="name"&&(barcodesOf(p).some(b=>b.toLowerCase()===text)||String(p.code||"").toLowerCase()===text)));if(exact)return addProduct(exact);if(matches.length===1)return addProduct(matches[0]);if(matches.length)setNotice?.(`${matches.length} products match. Click one to add it.`);else setNotice?.("No product found.")};
 const selectedProducts=useMemo(()=>selected.map(id=>byId.get(id)).filter(Boolean),[selected,byId]);
 const sourceProducts=selectedProducts.length?selectedProducts:active;
 const labels=useMemo(()=>sourceProducts.flatMap(p=>Array.from({length:Math.max(1,Number(copies)||1)*qtyOf(p)},()=>p)),[sourceProducts,copies,qtyMap,labelMode]);
 const taxRateGlobal=Number(load("taxRate",0))||0;
 const priceOf=p=>{const base=Number(p?.price)||0;if(!taxInclusive||p?.taxInclusive!==false)return base;let r=Number(p?.taxRate??taxRateGlobal)||0;if(r>1)r=r/100;return base*(1+r)};

 // ---- Page geometry (millimetres).
 const m={top:Math.max(0,Number(margins.top)||0),right:Math.max(0,Number(margins.right)||0),bottom:Math.max(0,Number(margins.bottom)||0),left:Math.max(0,Number(margins.left)||0)};
 const contentW=Math.max(5,pageW-m.left-m.right);
 const cols=roll?1:Math.max(1,Number(columns)||1);
 const cg=roll?0:colGap;
 // A label never extends past the margins: margins shrink it instead of pushing it off the paper.
 const lw=roll?contentW:Math.max(5,Math.min(labelW,(contentW-(cols-1)*cg)/cols)), lh=labelH, rg=rowGap;
 const rowsPerPage=Math.max(1,Math.floor((pageH-m.top-m.bottom+rg)/(lh+rg)));
 const perPage=rowsPerPage*cols;
 // Roll paper: one label per page (roll width x label height). A single tall page made label printers with
 // gap-sensing media (e.g. 40 x 30 mm rolls) split and rotate the print across several labels.
 const pageChunks=useMemo(()=>{if(roll)return labels.length?labels.map(l=>[l]):[[]];const out=[];for(let i=0;i<labels.length;i+=perPage)out.push(labels.slice(i,i+perPage));return out.length?out:[[]]},[labels,roll,perPage]);
 const pages=pageChunks.length;
 const rollH=Math.max(1,m.top+m.bottom+lh);
 const sheetH=roll?rollH:pageH;
 useEffect(()=>{setPreviewPage(p=>Math.min(Math.max(1,p),pages))},[pages]);

 // ---- One label renderer for both the preview and the printed document.
 const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const barcodeValue=p=>String(barcodesOf(p)[0]||p?.code||"000000");
 const bcW=Math.max(15,Math.min(42,lw-(showCode?8:4)));
 const digitMm=Math.min(3,Math.max(2,barcodeHeight*.2));
 const barcodeHtml=p=>{
  const value=barcodeValue(p),H=Math.max(6,Number(barcodeHeight)||14),vbH=Math.round(H*10),barsH=Math.round((H-digitMm)*10),guardH=Math.round((H-digitMm/2)*10);
  const ean=barcodeType==="EAN13"||barcodeType==="EAN8"||barcodeType==="UPC A";
  if(ean){
   const ean8=barcodeType==="EAN8";
   const d=ean8?checksumEAN8(value):checksumEAN13(barcodeType==="UPC A"?"0"+String(value).replace(/\D/g,"").slice(-11):value);
   const bits=eanPattern(d,ean8?"EAN8":"EAN13");
   const lead=ean8?2:7,U=bits.length+lead+2,guards=ean8?[[0,3],[31,36],[64,67]]:[[0,3],[45,50],[92,95]];
   const isGuard=i=>guards.some(([a,b])=>i>=a&&i<b);
   const bars=[...bits].map((b,i)=>b==="1"?`<rect x="${i+lead}" y="0" width="1.02" height="${isGuard(i)?guardH:barsH}"/>`:"").join("");
   const digits=ean8?[...d].map((c,i)=>[c,lead+3+(i<4?i*7:5+i*7)+3.5]):[[d[0],3.2],...[...d.slice(1)].map((c,i)=>[c,lead+3+(i<6?i*7:5+i*7)+3.5])];
   return `<div class="ptl-bcx" style="width:${bcW}mm;height:${H}mm"><svg viewBox="0 0 ${U} ${vbH}" preserveAspectRatio="none"><g fill="#000">${bars}</g></svg>${digits.map(([c,x])=>`<span class="ptl-dg" style="left:${(x/U*100).toFixed(3)}%;font-size:${digitMm}mm">${c}</span>`).join("")}</div>`;
  }
  const bits=barcodeBits(value,barcodeType)||"",n=Math.max(1,bits.length);
  const bars=[...bits].map((b,i)=>b==="1"?`<rect x="${i}" y="0" width="1.02" height="${barsH}"/>`:"").join("");
  return `<div class="ptl-bcx" style="width:${bcW}mm;height:${H}mm"><svg viewBox="0 0 ${n} ${vbH}" preserveAspectRatio="none"><g fill="#000">${bars}</g></svg><span class="ptl-tx" style="font-size:${digitMm}mm">${esc(barcodeTextForPreview(value,barcodeType))}</span></div>`;
 };
 const labelHtml=p=>`<div class="ptl${borders?" ptl-border":""}" style="width:${lw}mm;height:${lh}mm">${showCode?`<div class="ptl-sku">SKU: ${esc(p.code||"")}</div>`:""}<div class="ptl-body${labelMode&&centerV?" ptl-center":""}"${showCode?` style="left:${borders?5.5:4}mm"`:""}>${showName?`<div class="ptl-name" style="font-size:${nameSize}px">${esc(p.name)}</div>`:""}${showPrice?`<div class="ptl-price" style="font-size:${priceSize}px">${esc(money(priceOf(p)).replace(/^RM\s+/,"RM"))}</div>`:""}${showBarcode&&!p.noBarcode?`<div class="ptl-bc">${barcodeHtml(p)}</div>`:""}</div></div>`;
 const labelCss=`.ptp{background:#fff;color:#000;box-sizing:border-box;overflow:hidden;position:relative}.ptg{display:grid;justify-content:start;align-content:start}.ptl{position:relative;overflow:hidden;box-sizing:border-box;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif}.ptl-border::after{content:"";position:absolute;inset:1.25mm;border:.3mm solid #000;border-radius:1.5mm;pointer-events:none}.ptl-border .ptl-body{inset:1.5mm}.ptl-border .ptl-sku{left:1.5mm;top:1.5mm;bottom:1.5mm}.ptl-sku{position:absolute;left:0;top:0;bottom:0;width:4mm;writing-mode:vertical-rl;transform:rotate(180deg);display:flex;align-items:center;justify-content:center;font-size:8pt;white-space:nowrap;overflow:hidden}.ptl-body{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:1mm 1mm 0;box-sizing:border-box}.ptl-center{justify-content:center;padding:1mm}.ptl-name{max-width:100%;text-align:center;line-height:1.08;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}.ptl-price{line-height:1.25;white-space:nowrap}.ptl-bc{margin-top:.6mm;display:flex;justify-content:center;min-height:0}.ptl-bcx{position:relative}.ptl-bcx svg{position:absolute;inset:0;width:100%;height:100%;display:block}.ptl-dg{position:absolute;bottom:0;transform:translateX(-50%);line-height:1;font-family:Arial,Helvetica,sans-serif}.ptl-tx{position:absolute;left:0;right:0;bottom:0;text-align:center;line-height:1;white-space:nowrap;font-family:Arial,Helvetica,sans-serif}`;
 const pageHtml=(chunk,last)=>`<section class="ptp" style="width:${pageW}mm;height:${roll?rollH:pageH}mm;padding:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm${last?"":";break-after:page;page-break-after:always"}"><div class="ptg" style="grid-template-columns:repeat(${cols},${lw}mm);grid-auto-rows:${lh}mm;column-gap:${cg}mm;row-gap:${rg}mm">${chunk.map(labelHtml).join("")}</div></section>`;
 const previewHtml=useMemo(()=>labels.length?(roll?pageChunks.map(c=>pageHtml(c,true)).join(""):pageHtml(pageChunks[Math.min(previewPage,pages)-1]||[],true)):"",[labels,pageChunks,previewPage,pages,pageW,pageH,roll,rollH,m.top,m.right,m.bottom,m.left,cols,lw,lh,cg,rg,showName,showPrice,showCode,showBarcode,borders,barcodeType,nameSize,priceSize,barcodeHeight,taxInclusive,centerV]);
 // A page wider than it is tall (e.g. a 40 x 30 mm label) would make Chrome switch to landscape, and label printer
 // drivers then rotate the print 90°. For those pages the paper size comes from the printer driver instead.
 const printDocument=()=>`<!doctype html><html><head><meta charset="utf-8"><title>Price tags</title><style>${pageW>sheetH?"@page{margin:0}":`@page{size:${pageW}mm ${sheetH}mm;margin:0}`}html,body{margin:0;padding:0;background:#fff}${labelCss}</style></head><body>${pageChunks.map((c,i)=>pageHtml(c,i===pageChunks.length-1)).join("")}</body></html>`;

 // ---- Output: Windows printer (browser print dialog, also "Save as PDF") or raw TSPL/ZPL to a thermal label printer.
 const printViaBrowser=()=>{setMenu("");if(!labels.length){setNotice?.("No products to print.");return}const f=document.createElement("iframe");f.setAttribute("aria-hidden","true");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";document.body.appendChild(f);const w=f.contentWindow;w.document.open();w.document.write(printDocument());w.document.close();const done=()=>setTimeout(()=>f.remove(),1000);w.addEventListener("afterprint",done);setTimeout(()=>{try{w.focus();w.print()}catch(e){setNotice?.("Print failed: "+e.message)}setTimeout(()=>f.isConnected&&f.remove(),120000)},350)};
 const openPreviewWindow=()=>{const w=window.open("","_blank","width=1000,height=800");if(!w){setNotice?.("Please allow pop-ups to open the print preview.");return}w.document.open();w.document.write(printDocument().replace("<body>",'<body style="background:#525659;padding:16px;display:flex;flex-direction:column;align-items:center;gap:12px">'));w.document.close()};
 const dots=mm=>Math.max(0,Math.round(Number(mm||0)*8));
 const tsplEsc=v=>String(v??"").replace(/"/g,"'").replace(/[\r\n]+/g," ");
 const zplEsc=v=>String(v??"").replace(/[\^~\\]/g," ").replace(/[\r\n]+/g," ");
 const printerData=(value,type)=>{const raw=String(value||""),dg=raw.replace(/\D/g,"");if(type==="EAN13")return dg.slice(0,12).padStart(12,"0");if(type==="EAN8")return dg.slice(0,7).padStart(7,"0");if(type==="UPC A")return dg.slice(-11).padStart(11,"0");if(type==="UPC E0"||type==="UPC E1")return dg.slice(-6).padStart(6,"0");if(type==="Interleaved 2 of 5 (ITF)")return dg.length%2?"0"+dg:dg;return raw};
 const moduleCount=(type,data)=>type==="EAN13"||type==="UPC A"?95:type==="EAN8"?67:type.startsWith("UPC E")?51:type==="CODE 39"?13*(data.length+2):type==="CODE 93"?9*(data.length+4):type==="Interleaved 2 of 5 (ITF)"?9*data.length+9:type==="CODABAR"?10*(data.length+2):11*(data.length+3)+2;
 const buildRaw=lang=>{
  const stock=!roll&&pageW<=120&&pageH<=160; // die-cut label stock: printer detects the gap between labels
  const sheets=roll?labels.map(l=>[l]):pageChunks;
  const sheetHmm=roll?lh:pageH, topM=roll?0:m.top;
  const out=[];
  sheets.forEach(chunk=>{
   if(lang==="ZPL")out.push(`^XA^CI28^PW${dots(pageW)}^LL${dots(sheetHmm)}^LH0,0`);
   else out.push(`SIZE ${pageW} mm,${sheetHmm} mm`,`GAP ${roll?rg:stock?2:0} mm,0 mm`,"DIRECTION 1","CODEPAGE UTF-8","CLS");
   chunk.forEach((p,idx)=>{
    const col=idx%cols,row=Math.floor(idx/cols);
    const x0=m.left+col*(lw+cg),y0=topM+(roll?0:row*(lh+rg));
    const pad=borders?1.5:0,bodyX=x0+pad+(showCode?4:0),bodyW=lw-2*pad-(showCode?4:0),cx=dots(bodyX+bodyW/2);
    const nameMm=nameSize*.2646,priceMm=priceSize*.2646;
    const nameLines=showName?Math.min(2,Math.max(1,Math.ceil(String(p.name||"").length*nameMm*.55/Math.max(5,bodyW-2)))):0;
    const blockH=(showName?nameLines*nameMm*1.1:0)+(showPrice?priceMm*1.25:0)+(showBarcode&&!p.noBarcode?Math.min(barcodeHeight,lh)+.6:0);
    let y=y0+(labelMode&&centerV?Math.max(1+pad,(lh-blockH)/2):1+pad);
    if(borders)out.push(lang==="ZPL"?`^FO${dots(x0+1.25)},${dots(y0+1.25)}^GB${dots(lw-2.5)},${dots(lh-2.5)},2,B,2^FS`:`BOX ${dots(x0+1.25)},${dots(y0+1.25)},${dots(x0+lw-1.25)},${dots(y0+lh-1.25)},2,12`);
    if(showCode)out.push(lang==="ZPL"?`^FO${dots(x0+.5)},${dots(y0+1)}^A0B,${dots(2.6)},${dots(2.2)}^FB${dots(lh-2)},1,0,C,0^FDSKU: ${zplEsc(p.code||"")}^FS`:`TEXT ${dots(x0+.5)},${dots(y0+lh-1)},"0",270,7,7,"SKU: ${tsplEsc(p.code||"")}"`);
    if(showName){const h=nameLines*nameMm*1.1;out.push(lang==="ZPL"?`^FO${dots(bodyX+1)},${dots(y)}^A0N,${dots(nameMm)},${dots(nameMm*.8)}^FB${dots(bodyW-2)},2,0,C,0^FD${zplEsc(p.name)}^FS`:`BLOCK ${dots(bodyX+1)},${dots(y)},${dots(bodyW-2)},${dots(h+.5)},"0",0,${Math.max(5,Math.round(nameSize*.75))},${Math.max(5,Math.round(nameSize*.75))},0,2,"${tsplEsc(p.name)}"`);y+=h}
    const price=money(priceOf(p)).replace(/^RM\s+/,"RM");
    if(showPrice){const h=priceMm*1.25;out.push(lang==="ZPL"?`^FO${dots(bodyX)},${dots(y+priceMm*.12)}^A0N,${dots(priceMm)},${dots(priceMm*.85)}^FB${dots(bodyW)},1,0,C,0^FD${zplEsc(price)}^FS`:`BLOCK ${dots(bodyX)},${dots(y+priceMm*.1)},${dots(bodyW)},${dots(h)},"0",0,${Math.round(priceSize*.75)},${Math.round(priceSize*.75)},0,2,"${tsplEsc(price)}"`);y+=h}
    if(showBarcode&&!p.noBarcode){
     const data=printerData(barcodeValue(p),barcodeType),mods=moduleCount(barcodeType,data);
     const narrow=Math.max(1,Math.floor(dots(bcW)/mods)),wDots=mods*narrow,bx=Math.max(dots(x0),cx-Math.round(wDots/2)),by=dots(y+.6);
     const h=Math.max(dots(4),dots(Math.min(barcodeHeight,y0+lh-y-.6)-digitMm-.5));
     if(lang==="ZPL"){const cmd=barcodeType==="EAN13"?"^BEN":barcodeType==="EAN8"?"^B8N":barcodeType==="UPC A"?"^BUN":barcodeType.startsWith("UPC E")?"^B9N":barcodeType==="CODE 39"?"^B3N,N":barcodeType==="CODE 93"?"^BAN":barcodeType==="Interleaved 2 of 5 (ITF)"?"^B2N":barcodeType==="CODABAR"?"^BKN,N":"^BCN";out.push(`^FO${bx},${by}^BY${narrow},2,${h}${cmd},${h},Y,N^FD${zplEsc(data)}^FS`)}
     else{const t=barcodeType==="EAN13"?"EAN13":barcodeType==="EAN8"?"EAN8":barcodeType==="UPC A"?"UPCA":barcodeType.startsWith("UPC E")?"UPCE":barcodeType==="CODE 39"?"39":barcodeType==="CODE 93"?"93":barcodeType==="Interleaved 2 of 5 (ITF)"?"25":barcodeType==="CODABAR"?"CODA":"128";out.push(`BARCODE ${bx},${by},"${t}",${h},1,0,${narrow},${narrow*2},"${tsplEsc(data)}"`)}
    }
   });
   out.push(lang==="ZPL"?"^XZ":"PRINT 1,1");
  });
  return out.join("\r\n")+"\r\n";
 };
 const downloadText=(text,name)=>{const blob=new Blob([text],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
 const saveRaw=lang=>{setMenu("");if(!labels.length){setNotice?.("No products to print.");return}downloadText(buildRaw(lang),`Price-tags.${lang==="ZPL"?"zpl":"prn"}`);setNotice?.(`${lang} file saved.`)};
 const labelPrinter=String(settings?.hardware?.labelPrinter||settings?.hardware?.printer||settings?.print?.printer||"");
 const labelPrinterIsOwn=Boolean(settings?.hardware?.labelPrinter);
 const sendRaw=async lang=>{setMenu("");setPrinterLanguage(lang);if(!labels.length){setNotice?.("No products to print.");return}if(!labelPrinter){setNotice?.("Please choose a Label printer in Settings > Hardware first.");return}const base=String(settings?.hardware?.agentUrl||"http://127.0.0.1:18765").replace(/\/$/,"");try{const r=await fetch(base+"/price-tags/raw",{method:"POST",headers:agentHeaders(),body:JSON.stringify({printer:labelPrinter,language:lang,data:buildRaw(lang),copies:1})});if(!r.ok){const x=await r.json().catch(()=>({}));throw Error(x.error||`HTTP ${r.status}`)}setNotice?.(`${labels.length} price tags sent to ${labelPrinter} (${lang}).`)}catch(e){setNotice?.(`Price tags print failed: ${e.message}`)}};

 // ---- Layout controls.
 const presetOf=name=>{for(const g of PRICE_TAG_PAPERS)for(const it of g.items)if(it[0]===name)return it;return null};
 const changePaper=name=>{setPaper(name);const it=presetOf(name);if(!it)return;const[,w,h,kind]=it;setPageW(w);if(kind==="roll"){setRoll(true);setMargins(x=>({...x,left:Math.min(x.left,2),right:Math.min(x.right,2)}))}else if(kind==="label"){setRoll(false);setPageH(h);setColumns(1);setLabelW(w);setLabelH(h);setRowGap(0);setColGap(0);setMargins({top:0,left:0,right:0,bottom:0})}else setPageH(h)};
 const editPage=(setter,v)=>{setter(v);setPaper("Custom")};
 const paperOptions=PRICE_TAG_PAPERS.flatMap(g=>g.items.map(i=>i[0]));
 const mmToPx=96/25.4;
 const fit=kind=>{const el=previewRef.current;if(!el)return;const w=(el.clientWidth-48)/(pageW*mmToPx),h=(el.clientHeight-48)/(sheetH*mmToPx);setPreviewZoom(Math.max(.25,Math.min(3,Number((kind==="page"&&!roll?Math.min(w,h):w).toFixed(2)))))};
 const zoomBy=d=>setPreviewZoom(z=>Math.max(.25,Math.min(3,Number((z+d).toFixed(2)))));
 const marginField=(key,label)=><PtNum label={`${label} margin`} value={m[key]} onChange={v=>setMargins(x=>({...x,[key]:v}))}/>;
 const modes=[["all","Search all",ptxIcon.all],["barcode","Barcode",ptxIcon.barcode],["code","Code",<b key="c">123</b>],["name","Product name",ptxIcon.tag]];
 const placeholder=productMode==="barcode"?"Scan or type barcode":productMode==="code"?"Product code":productMode==="name"?"Product name":"Name, code or barcode";

 return <div className="price-tags-overlay ptx">
  <div className="ptx-shell" onMouseDown={e=>e.stopPropagation()}>
   <div className="ptx-titlebar">
    <button type="button" className="ptx-back" onClick={onClose} aria-label="Back"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M14 8H3M7.5 3.5L3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.7" fill="none"/></svg><span>{title}</span></button>
    <button type="button" className="ptx-close" onClick={onClose} aria-label={"Close "+title}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6"/></svg></button>
   </div>
   <div className="ptx-body" style={{"--ptx-panel-w":panelW+"px"}}>
    <div className="ptx-settings">
     <section>
      <h3>Layout</h3>
      <label className="ptx-field">Paper size<select value={paperOptions.includes(paper)?paper:"Custom"} onChange={e=>changePaper(e.target.value)}>{PRICE_TAG_PAPERS.map(g=><optgroup key={g.group} label={g.group}>{g.items.map(i=><option key={i[0]} value={i[0]}>{i[0]}</option>)}</optgroup>)}<option value="Custom">Custom</option></select></label>
      <div className="ptx-two"><label className="ptx-field">Page width<PtNum label="Page width" min={10} value={pageW} onChange={v=>editPage(setPageW,v)}/></label><label className={"ptx-field"+(roll?" off":"")}>Page height<PtNum label="Page height" min={10} value={pageH} disabled={roll} onChange={v=>editPage(setPageH,v)}/></label></div>
      <div className="ptx-toggle-row"><PtSwitch checked={roll} onChange={v=>{setRoll(v);if(presetOf(paper)?.[3])setPaper("Custom")}} label="Print on roll paper"/><span>Print on roll paper (unlimited height)</span></div>
      <div className="ptx-margins">
       <div className="ptx-sub">Margins (in millimeters)</div>
       <div className="ptx-margin-grid">
        <label className="mt"><span>Top</span>{marginField("top","Top")}</label>
        <label className="ml"><span>Left</span>{marginField("left","Left")}</label>
        <span className="mc" aria-hidden="true">{ptxIcon.page}</span>
        <label className="mr"><span>Right</span>{marginField("right","Right")}</label>
        <label className="mb">{marginField("bottom","Bottom")}<span>Bottom</span></label>
       </div>
      </div>
      <label className={"ptx-field ptx-slider"+(roll?" off":"")}>Columns ({cols})<input type="range" min="1" max="6" step="1" value={cols} disabled={roll} onChange={e=>setColumns(Number(e.target.value))}/></label>
      <div className="ptx-two"><label className={"ptx-field"+(roll?" off":"")}>Label width<PtNum label="Label width" min={5} value={roll?Number(lw.toFixed(1)):labelW} disabled={roll} onChange={setLabelW}/></label><label className="ptx-field">Label height<PtNum label="Label height" min={5} value={labelH} onChange={setLabelH}/></label></div>
      <div className="ptx-two"><label className="ptx-field">Row spacing<PtNum label="Row spacing" value={rowGap} onChange={setRowGap}/></label><label className={"ptx-field"+(roll?" off":"")}>Column spacing<PtNum label="Column spacing" value={roll?0:colGap} disabled={roll} onChange={setColGap}/></label></div>
     </section>
     <section>
      <h3>Display</h3>
      <div className="ptx-display">
       {[[labelMode?"Name":"Product name",showName,setShowName],["Price",showPrice,setShowPrice],[labelMode?"Code":"Code (SKU)",showCode,setShowCode],["Barcode",showBarcode,setShowBarcode],...(labelMode?[]:[["Tax inclusive price",taxInclusive,setTaxInclusive]]),["Borders",borders,setBorders],...(labelMode?[["Center vertically",centerV,setCenterV]]:[])].map(([t,v,f])=><div className="ptx-toggle-row" key={t}><PtSwitch checked={v} onChange={f} label={t}/><span>{t}</span></div>)}
      </div>
      <label className="ptx-field">Barcode type<select value={barcodeType} onChange={e=>setBarcodeType(e.target.value)}>{PRICE_TAG_BARCODES.map(b=><option key={b}>{b}</option>)}</select></label>
      <label className="ptx-field ptx-slider">{labelMode?"Name size":"Product name size"}<input type="range" min="6" max="40" step="1" value={nameSize} onChange={e=>setNameSize(Number(e.target.value))} title={nameSize+"px"}/></label>
      <label className="ptx-field ptx-slider">Price size<input type="range" min="8" max="60" step="1" value={priceSize} onChange={e=>setPriceSize(Number(e.target.value))} title={priceSize+"px"}/></label>
      <label className="ptx-field ptx-slider">Barcode height<input type="range" min="6" max="40" step="1" value={barcodeHeight} onChange={e=>setBarcodeHeight(Number(e.target.value))} title={barcodeHeight+" mm"}/></label>
     </section>
     <section className="ptx-products">
      <h3>{labelMode?"Labels":"Products"}</h3>
      <div className="ptx-search">
       {modes.map(([k,t,icon])=><button type="button" key={k} title={t} aria-label={t} aria-pressed={productMode===k} className={productMode===k?"on":""} onClick={()=>{setProductMode(k);searchRef.current?.focus()}}>{icon}</button>)}
       <input ref={searchRef} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={searchKey} placeholder={placeholder} aria-label={labelMode?"Find label to add":"Find product to add"}/>
       <span className="ptx-search-icon" aria-hidden="true">{ptxIcon.search}</span>
       {text&&<div className="ptx-results" role="listbox">{matches.map(p=><button type="button" role="option" key={p.id} onMouseDown={e=>e.preventDefault()} onClick={()=>addProduct(p)} className={selected.includes(p.id)?"in":""}><span><b>{p.name||"Unnamed product"}</b><small>{[p.code,barcodesOf(p)[0]].filter(Boolean).join(" · ")}</small></span><em>{money(p.price)}</em></button>)}{!matches.length&&<p>{labelMode?"No labels found":"No products found"}</p>}</div>}
      </div>
      {!labelMode&&groupList.length>0&&<label className="ptx-group-pick"><span>By group</span><select value="" onChange={e=>{addGroup(e.target.value);e.target.blur()}} aria-label="Add all products of a group"><option value="">Add products from a group…</option>{groupList.map(g=><option key={g.name} value={g.name}>{"\u00a0\u00a0".repeat(g.depth)+g.name+" ("+g.ids.length+")"}</option>)}</select></label>}
      {selectedProducts.length?<div className="ptx-selected">
       <div className="ptx-selected-head"><span>{selectedProducts.length} {labelMode?(selectedProducts.length===1?"label":"labels"):(selectedProducts.length===1?"product":"products")} selected</span>{labelMode&&<button type="button" onClick={()=>{setSelected(active.map(p=>p.id));setQtyMap(m=>Object.fromEntries(active.map(p=>[p.id,m[p.id]||1])))}}>Add all</button>}<button type="button" onClick={()=>setSelected([])}>Clear all</button></div>
       <ul>{selectedProducts.map(p=><li key={p.id}><span><b>{p.name}</b><small>{[p.code,barcodesOf(p)[0]].filter(Boolean).join(" · ")}</small></span>{labelMode&&<div className="ptx-stepper ptx-item-qty" title="Copies of this label"><button type="button" aria-label={`Fewer copies of ${p.name}`} onClick={()=>setQtyOf(p.id,qtyOf(p)-1)}>−</button><PtNum label={`Copies of ${p.name}`} min={1} step="1" value={qtyOf(p)} onChange={v=>setQtyOf(p.id,v)}/><button type="button" aria-label={`More copies of ${p.name}`} onClick={()=>setQtyOf(p.id,qtyOf(p)+1)}>+</button></div>}<button type="button" aria-label={`Remove ${p.name}`} onClick={()=>setSelected(s=>s.filter(id=>id!==p.id))}>×</button></li>)}</ul>
      </div>:<div className="ptx-empty"><span aria-hidden="true">{ptxIcon.info}</span><p>{labelMode?<>No labels selected<br/>All labels will be printed</>:<>No products selected<br/>All products will be printed</>}</p></div>}
     </section>
     <section className="ptx-copies">
      <label className="ptx-field">{labelMode?"Number of sets":"Number of copies"}<div className="ptx-stepper"><button type="button" aria-label="Fewer copies" onClick={()=>setCopies(c=>Math.max(1,c-1))}>−</button><PtNum label="Number of copies" min={1} step="1" value={copies} onChange={v=>setCopies(Math.min(999,Math.max(1,Math.round(v))))}/><button type="button" aria-label="More copies" onClick={()=>setCopies(c=>Math.min(999,c+1))}>+</button></div></label>
      <button type="button" className="ptx-preview-btn" onClick={openPreviewWindow}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h7l3 3v10H3z" stroke="currentColor" strokeWidth="1.3" fill="none"/><circle cx="7.5" cy="8.5" r="2.4" stroke="currentColor" strokeWidth="1.3" fill="none"/><path d="M9.3 10.3l2.2 2.2" stroke="currentColor" strokeWidth="1.4"/></svg>Print preview</button>
     </section>
    </div>
    <div className="ptx-splitter" role="separator" aria-orientation="vertical" aria-label="Resize settings panel" aria-valuenow={panelW} tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={e=>startPanelResize(e,"x",panelW,setPanelW)} onDoubleClick={()=>setPanelW(null)} onKeyDown={e=>splitterKeys(e,"x",panelW,setPanelW)}><span/></div>
    <div className="ptx-viewer">
     <div className="ptx-toolbar">
      <div className="ptx-menu-wrap"><button type="button" className="ptx-tool" onClick={printViaBrowser} title="Print with a Windows printer (A4, receipt roll or label driver)">{ptxIcon.print}<span>Print</span></button><button type="button" className="ptx-tool ptx-caret" aria-label="More print options" aria-expanded={menu==="print"} onClick={e=>{e.stopPropagation();setMenu(menu==="print"?"":"print")}}>▾</button>
       {menu==="print"&&<div className="ptx-menu" role="menu"><button type="button" role="menuitem" onClick={printViaBrowser}>Print (Windows printer)<small>A4, receipt roll 58/80 mm or label printer driver</small></button><button type="button" role="menuitem" onClick={()=>sendRaw("TSPL")}>Send to label printer · TSPL<small>TSC, Xprinter and compatible{labelPrinter?` — ${labelPrinter}`:""}</small></button><button type="button" role="menuitem" onClick={()=>sendRaw("ZPL")}>Send to label printer · ZPL<small>Zebra and compatible{labelPrinter?` — ${labelPrinter}`:""}</small></button><p className="ptx-menu-note">{labelPrinter?<>Label printer: <b>{labelPrinter}</b>{labelPrinterIsOwn?"":" (receipt printer)"}</>:"No label printer selected."} Change it in Settings › Hardware.</p></div>}
      </div>
      <div className="ptx-menu-wrap"><button type="button" className="ptx-tool" aria-expanded={menu==="save"} onClick={e=>{e.stopPropagation();setMenu(menu==="save"?"":"save")}}>{ptxIcon.save}<span>Save</span><i className="ptx-caret-i">▾</i></button>
       {menu==="save"&&<div className="ptx-menu" role="menu"><button type="button" role="menuitem" onClick={printViaBrowser}>PDF<small>Choose “Save as PDF” in the print dialog</small></button><button type="button" role="menuitem" onClick={()=>saveRaw("TSPL")}>TSPL file (.prn)</button><button type="button" role="menuitem" onClick={()=>saveRaw("ZPL")}>ZPL file (.zpl)</button></div>}
      </div>
      <span className="ptx-sep"/>
      {!roll&&<>
      <button type="button" className="ptx-nav" aria-label="First page" disabled={previewPage<=1} onClick={()=>setPreviewPage(1)}>{ptxIcon.first}</button>
      <button type="button" className="ptx-nav" aria-label="Previous page" disabled={previewPage<=1} onClick={()=>setPreviewPage(p=>Math.max(1,p-1))}>{ptxIcon.prev}</button>
      <span className="ptx-page"><input aria-label="Page" value={previewPage} onChange={e=>setPreviewPage(Math.min(pages,Math.max(1,Number(e.target.value)||1)))}/> of {pages}</span>
      <button type="button" className="ptx-nav" aria-label="Next page" disabled={previewPage>=pages} onClick={()=>setPreviewPage(p=>Math.min(pages,p+1))}>{ptxIcon.next}</button>
      <button type="button" className="ptx-nav" aria-label="Last page" disabled={previewPage>=pages} onClick={()=>setPreviewPage(pages)}>{ptxIcon.last}</button>
      </>}
      <span className="ptx-count">{labels.length} {labels.length===1?"label":"labels"}</span>
     </div>
     <div className="ptx-canvas" ref={previewRef}>
      <style>{labelCss}</style>
      {labels.length?<div className={"ptx-paper"+(roll?" ptx-roll":"")} style={{zoom:previewZoom}} dangerouslySetInnerHTML={{__html:previewHtml}}/>:<div className="ptx-none">No products to print</div>}
     </div>
     <div className="ptx-statusbar">
      <span className="ptx-paper-info">{roll?`Roll ${pageW} mm`:`${pageW} × ${pageH} mm`} · label {Number(lw.toFixed(1))} × {lh} mm</span>
      <span className="ptx-grow"/>
      <button type="button" className="ptx-nav" title="Fit width" aria-label="Fit width" onClick={()=>fit("width")}>{ptxIcon.fitWidth}</button>
      <button type="button" className="ptx-nav" title="Whole page" aria-label="Whole page" onClick={()=>fit("page")}>{ptxIcon.fitPage}</button>
      <button type="button" className="ptx-nav" title="Actual size" aria-label="Actual size" onClick={()=>setPreviewZoom(1)}>{ptxIcon.actual}</button>
      <span className="ptx-zoom-label">{Math.round(previewZoom*100)}%</span>
      <button type="button" className="ptx-zoom-btn" aria-label="Zoom out" onClick={()=>zoomBy(-.1)}>−</button>
      <input className="ptx-zoom" type="range" min="25" max="300" step="5" value={Math.round(previewZoom*100)} aria-label="Zoom" onChange={e=>setPreviewZoom(Number(e.target.value)/100)}/>
      <button type="button" className="ptx-zoom-btn" aria-label="Zoom in" onClick={()=>zoomBy(.1)}>+</button>
     </div>
    </div>
   </div>
  </div>
 </div>;
}

// Drag-to-resize panels; the size is remembered per browser. Double-click a splitter to restore the default.
const useStoredSize=(key,def,min,max)=>{const clamp=n=>Math.round(Math.min(max,Math.max(min,n)));const[size,setSize]=useState(()=>{try{const n=Number(localStorage.getItem(key));return Number.isFinite(n)&&n>0?clamp(n):def}catch(e){return def}});const update=n=>{if(n==null){setSize(def);try{localStorage.removeItem(key)}catch(e){}return}const v=clamp(n);setSize(v);try{localStorage.setItem(key,String(v))}catch(e){}};return[size,update]};
const startPanelResize=(event,axis,start,update)=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();const origin=axis==="x"?event.clientX:event.clientY;const move=ev=>update(start+((axis==="x"?ev.clientX:ev.clientY)-origin));const stop=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",stop);document.body.classList.remove("is-resizing-"+axis)};window.addEventListener("pointermove",move);window.addEventListener("pointerup",stop);document.body.classList.add("is-resizing-"+axis)};
const splitterKeys=(event,axis,size,update,step=16)=>{const back=axis==="x"?"ArrowLeft":"ArrowUp",fwd=axis==="x"?"ArrowRight":"ArrowDown";if(event.key===back){event.preventDefault();update(size-step)}else if(event.key===fwd){event.preventDefault();update(size+step)}};
// Product picker with the same group tree as Product Master (Products > group > subgroup), used by
// Quotation and Invoice. A group shows its own products and those of all its subgroups; search stays inside it.
function DocumentProductPicker({products,onPick,priceOf=p=>p.price,isChosen=()=>false}){
 const active=products.filter(p=>p.active!==false);
 const meta=load("productGroupMeta",{})||{};
 const groups=[...new Set([...(Array.isArray(load("productGroups",[]))?load("productGroups",[]):[]),...Object.keys(meta),...active.map(p=>p.group).filter(Boolean)])];
 const parentOf=name=>{const parent=String(meta?.[name]?.parent||"");return parent&&parent!==name&&groups.includes(parent)?parent:""};
 const byRank=(a,b)=>(Number(meta?.[a]?.rank)||0)-(Number(meta?.[b]?.rank)||0)||String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:"base"});
 const childrenOf=name=>groups.filter(g=>parentOf(g)===String(name)).sort(byRank);
 const roots=groups.filter(g=>!parentOf(g)).sort(byRank);
 const scopeOf=name=>{const out=new Set();const walk=n=>{if(out.has(n))return;out.add(n);childrenOf(n).forEach(walk)};walk(name);return out};
 const countOf=name=>{const scope=scopeOf(name);return active.filter(p=>scope.has(p.group)).length};
 const[selected,setSelected]=useState("");
 const[expanded,setExpanded]=useState(()=>new Set());
 const[search,setSearch]=useState("");
 const[treeHeight,setTreeHeight]=useStoredSize("sp_doc_picker_tree_height",220,80,640);
 const toggle=name=>setExpanded(a=>{const n=new Set(a);n.has(name)?n.delete(name):n.add(name);return n});
 const select=name=>{setSelected(name);if(name){const n=new Set(expanded);let p=parentOf(name);while(p&&!n.has(p)){n.add(p);p=parentOf(p)}setExpanded(n)}};
 const folder=<svg className="tree-folder" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.6c0-.6.4-1.1 1-1.1h3.7l1.5 1.6h5.8c.6 0 1 .5 1 1.1v7.2c0 .6-.4 1.1-1 1.1h-11c-.6 0-1-.5-1-1.1z" fill="currentColor"/></svg>;
 const row=(name,level)=>{const kids=childrenOf(name).filter(c=>countOf(c)>0);const open=expanded.has(name);return <div key={name} className="tree-category"><div className="tree-row" style={{paddingLeft:`${4+(level+1)*16}px`}}>{kids.length?<button type="button" className="tree-toggle" aria-label={open?"Collapse "+name:"Expand "+name} aria-expanded={open} onClick={()=>toggle(name)}>{open?"−":"+"}</button>:<span className="tree-toggle-spacer"/>}<button type="button" className={selected===name?"tree-item selected":"tree-item"} onClick={()=>select(name)} onDoubleClick={()=>kids.length&&toggle(name)}>{folder}<span className="tree-name">{name}</span><em>{countOf(name)}</em></button></div>{open&&kids.map(k=>row(k,level+1))}</div>};
 const scope=selected?scopeOf(selected):null;
 const text=search.trim().toLowerCase();
 const shown=active.filter(p=>(!scope||scope.has(p.group))&&(!text||[p.name,p.code,p.barcode,...(Array.isArray(p.barcodes)?p.barcodes:[]),p.group,p.category].join(" ").toLowerCase().includes(text)));
 const path=selected?(()=>{const out=[selected];let p=parentOf(selected);while(p){out.unshift(p);p=parentOf(p)}return out})():[];
 return <div className="doc-product-picker">
  <input placeholder={selected?`Search in ${selected}...`:"Search product..."} value={search} onChange={e=>setSearch(e.target.value)}/>
  <div className="product-tree doc-group-tree" style={{height:treeHeight+"px"}}><div className="tree-category"><div className="tree-row" style={{paddingLeft:"4px"}}><span className="tree-toggle-spacer"/><button type="button" className={!selected?"tree-item selected":"tree-item"} onClick={()=>select("")}>{folder}<span className="tree-name">Products</span><em>{active.length}</em></button></div>{roots.filter(g=>countOf(g)>0).map(g=>row(g,0))}</div></div>
  <div className="doc-splitter doc-splitter-h" role="separator" aria-orientation="horizontal" aria-label="Resize group tree" aria-valuenow={treeHeight} tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={e=>startPanelResize(e,"y",treeHeight,setTreeHeight)} onDoubleClick={()=>setTreeHeight(220)} onKeyDown={e=>splitterKeys(e,"y",treeHeight,setTreeHeight)}><span/></div>
  <div className="doc-picker-scope"><span title={["Products",...path].join(" / ")}>{["Products",...path].join(" › ")}</span><b>{shown.length}</b></div>
  <div className="doc-picker-list">{shown.slice(0,300).map(p=><button type="button" key={p.id} className={isChosen(p)?"chosen":undefined} aria-pressed={isChosen(p)||undefined} onClick={()=>onPick(p)}><span><b>{p.name}</b><small>{p.code||""}</small></span><strong>{money(priceOf(p))}</strong></button>)}{!shown.length&&<p className="doc-picker-empty">No products found.</p>}{shown.length>300&&<p className="doc-picker-empty">Showing 300 of {shown.length}. Choose a group or search to narrow the list.</p>}</div>
 </div>;
}
function Products({products,setProducts,addProduct,updateProduct,editing,setEditing,categories,setCategories,productGroups,setProductGroups,groupMeta,setGroupMeta,suppliers=[],setNotice,settings=defaultSettings,priceTagSettings={},onPriceTagSettings}){
 // Group tree width (side by side) and height (stacked on small screens) can be dragged; sizes are remembered.
 const[treeWidth,setTreeWidth]=useStoredSize("sp_products_tree_width",285,200,640);
 const[treeHeight,setTreeHeight]=useStoredSize("sp_products_tree_height",260,100,700);
 const blank={code:"",barcode:"",barcodes:[],name:"",category:"",group:"",plu:"",unit:"pcs",price:0,cost:0,margin:0,stock:0,reorder:5,supplierId:"",preferredQuantity:0,lowStockWarning:false,lowStockWarningQuantity:0,taxInclusive:true,priceChangeAllowed:false,isService:false,defaultQuantity:true,active:true,description:"",image:"",rank:0,ageRestriction:"",lastPurchasePrice:0,comments:"",warrantyEnabled:false,warrantyYears:1,warrantyUnit:"Year",maintenanceEnabled:false,maintenanceCount:1};
 const[form,setForm]=useState(blank);
 const[showPriceTags,setShowPriceTags]=useState(false);
  const[productDeleteTarget,setProductDeleteTarget]=useState(null);
 const handleProductImage=event=>{const file=event.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){setNotice("Please select a valid product image.");event.target.value="";return}if(file.size>8*1024*1024){setNotice("Product image is too large. Please use an image below 8 MB.");event.target.value="";return}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const max=900;const scale=Math.min(1,max/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale));canvas.height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const data=canvasImageData(canvas);setForm(f=>({...f,image:data}));};img.onerror=()=>setNotice("Unable to read the selected product image.");img.src=reader.result};reader.readAsDataURL(file);event.target.value=""};
 const clearProductImage=()=>setForm(f=>({...f,image:""}));
 const[selectedCategory,setSelectedCategory]=useState("All Products");
 const[selectedGroup,setSelectedGroup]=useState("All Groups");
 const[selectedProductId,setSelectedProductId]=useState(null);
 const[expandedCategories,setExpandedCategories]=useState(()=>new Set());
 const[groupCategories,setGroupCategories]=useState(()=>load("productGroupCategories",{}));
 const[groupImageFile,setGroupImageFile]=useState("");
 const[filter,setFilter]=useState("");
 const[showCategory,setShowCategory]=useState(false);
 const[showGroup,setShowGroup]=useState(false);
 const[showEditGroup,setShowEditGroup]=useState(false);
 const[groupConfirm,setGroupConfirm]=useState(null);
 const[newCategory,setNewCategory]=useState("");
 const[newGroup,setNewGroup]=useState("");
 const[groupError,setGroupError]=useState("");
 
 const[showEditor,setShowEditor]=useState(false);
 // Inactive products are kept out of the shared list (POS and other modules), but Product Master shows them.
 const[inactiveProducts,setInactiveProducts]=useState([]);
 const loadInactiveProducts=async()=>{try{const r=await centralProductsRequest("list-inactive",{outlet_id:activeOutletId()});setInactiveProducts((r.products||[]).map(centralProductToApp).filter(Boolean).map(x=>({...x,active:false})))}catch(e){setInactiveProducts([])}};
 useEffect(()=>{loadInactiveProducts()},[]);
 const catalog=[...products,...inactiveProducts.filter(x=>!products.some(p=>String(p.id)===String(x.id)))];
 const[editorTab,setEditorTab]=useState("General");
 const groups=[...new Set([...(Array.isArray(productGroups)?productGroups:[]),...products.map(p=>p.group||p.category).filter(Boolean),...Object.keys(groupMeta||{})])];
 // Product groups form one tree under the "Products" root, sorted by rank, then name.
 const groupParent=name=>{const parent=String(groupMeta?.[name]?.parent||"");return parent&&parent!==name&&groups.includes(parent)?parent:""};
 const byGroupRank=(a,b)=>(Number(groupMeta?.[a]?.rank)||0)-(Number(groupMeta?.[b]?.rank)||0)||String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:"base"});
 const childrenOf=name=>groups.filter(g=>groupParent(g)===String(name)).sort(byGroupRank);
 const groupAncestors=name=>{const out=[];const seen=new Set([name]);let current=groupParent(name);while(current&&!seen.has(current)){out.unshift(current);seen.add(current);current=groupParent(current)}return out};
 const groupPath=name=>["Products",...groupAncestors(name),name].join("/");
 const rootGroup=name=>{let current=String(name||"");const seen=new Set();while(current&&groupMeta?.[current]?.parent&&!seen.has(current)){seen.add(current);current=String(groupMeta[current].parent||"")}return current};
 const inferGroupCategory=name=>{const direct=products.find(p=>String(p.group||"")===String(name)&&String(p.category||"").trim());if(direct?.category)return direct.category;let root=rootGroup(name);const rootProduct=products.find(p=>String(p.group||"")===String(root)&&String(p.category||"").trim());if(rootProduct?.category)return rootProduct.category;const metaCat=groupMeta?.[name]?.category||groupMeta?.[root]?.category;if(metaCat)return metaCat;const mapped=groupCategories?.[name];if(mapped&&categories.includes(mapped))return mapped;const rootMapped=groupCategories?.[root];if(rootMapped&&categories.includes(rootMapped))return rootMapped;return selectedCategory!=="All Products"?selectedCategory:""};
 const mainGroups=groups.filter(g=>!groupParent(g)).sort(byGroupRank);
 const groupDescendants=name=>{const out=[];const seen=new Set([name]);const walk=n=>{childrenOf(n).forEach(c=>{if(seen.has(c))return;seen.add(c);out.push(c);walk(c)})};walk(name);return out};
 const groupScope=name=>new Set([name,...groupDescendants(name)]);
 const groupProductCount=name=>{const scope=groupScope(name);return catalog.filter(p=>scope.has(p.group)).length};
 // Depth-first list with full paths, used by every group picker (e.g. "Products/Accessories/Car Door Visor/Premium").
 const groupOptions=(()=>{const out=[];const walk=(n,depth)=>{out.push({name:n,depth,path:groupPath(n)});childrenOf(n).forEach(c=>walk(c,depth+1))};mainGroups.forEach(g=>walk(g,0));return out})();
 const selectGroup=name=>{setSelectedCategory("All Products");setSelectedGroup(name);setSelectedProductId(null);if(name!=="All Groups")setExpandedCategories(a=>{const n=new Set(a);groupAncestors(name).forEach(x=>n.add(x));return n})};
 const toggleGroup=name=>setExpandedCategories(a=>{const n=new Set(a);n.has(name)?n.delete(name):n.add(name);return n});
 // Folder icon instead of group photos in the tree.
 const treeFolder=<svg className="tree-folder" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.6c0-.6.4-1.1 1-1.1h3.7l1.5 1.6h5.8c.6 0 1 .5 1 1.1v7.2c0 .6-.4 1.1-1 1.1h-11c-.6 0-1-.5-1-1.1z" fill="currentColor"/></svg>;
 const renderGroupTree=(name,level=0)=>{const kids=childrenOf(name);const expanded=expandedCategories.has(name);return <div key={name} className="tree-category"><div className="tree-row" style={{paddingLeft:`${4+(level+1)*20}px`}}>{kids.length?<button type="button" className="tree-toggle" aria-label={expanded?"Collapse "+name:"Expand "+name} aria-expanded={expanded} onClick={()=>toggleGroup(name)}>{expanded?"−":"+"}</button>:<span className="tree-toggle-spacer"/>}<button type="button" className={selectedGroup===name?"tree-item selected":"tree-item"} onClick={()=>selectGroup(name)} onDoubleClick={()=>kids.length&&toggleGroup(name)}>{treeFolder}<span className="tree-name">{name}</span><em>{groupProductCount(name)}</em></button></div>{expanded&&kids.map(child=>renderGroupTree(child,level+1))}</div>};
 const rootExpanded=!expandedCategories.has("__products_root_collapsed__");
 const selectedScope=selectedGroup==="All Groups"?null:groupScope(selectedGroup);
 const visible=catalog.filter(p=>{
  const text=(p.name+" "+(p.code||"")+" "+(p.barcode||"")+" "+(Array.isArray(p.barcodes)?p.barcodes.join(" "):"")+" "+(p.group||"")+" "+(p.category||"")).toLowerCase();
  const c=selectedCategory==="All Products"||(p.category||p.group||"")===selectedCategory;
  // A group shows its own products and every product in its subgroups, at any depth.
  const g=!selectedScope||selectedScope.has(p.group);
  return c&&g&&text.includes(filter.toLowerCase());
 });
 const nextProductCode=()=>{
  const nums=catalog.map(p=>String(p.code||"").trim()).map(v=>{const m=v.match(/^(\d+)$/);return m?Number(m[1]):0}).filter(Number.isFinite);
  const next=Math.max(100000,...nums,100000)+1;
  return String(next);
 };
 const generateBarcode=()=>{
  const now=new Date();
  const base=String(now.getFullYear()).slice(-2)+String(now.getMonth()+1).padStart(2,"0")+String(now.getDate()).padStart(2,"0")+String(now.getHours()).padStart(2,"0")+String(now.getMinutes()).padStart(2,"0")+String(now.getSeconds()).padStart(2,"0");
  let candidate12=base;
  let n=0;
  const existing=new Set(catalog.flatMap(p=>Array.isArray(p.barcodes)?p.barcodes:[p.barcode]).filter(Boolean).map(String));
  while(existing.has(candidate12+((10-(candidate12.split("").reduce((sum,d,i)=>sum+(Number(d)*(i%2===0?1:3)),0)%10))%10))){
   n=(n+1)%100;
   const tail=String((Number(base.slice(-2))+n)%100).padStart(2,"0");
   candidate12=base.slice(0,-2)+tail;
  }
  const sum=candidate12.split("").reduce((a,d,i)=>a+Number(d)*(i%2===0?1:3),0);
  const check=(10-(sum%10))%10;
  const code=candidate12+check;
  setForm(f=>{const current=(f.barcodes||[]).map(String).filter(Boolean);const all=f.barcode&&!current.includes(String(f.barcode))?[String(f.barcode),...current]:current;return {...f,barcode:f.barcode||code,barcodes:[...all,code].filter((x,i,a)=>a.indexOf(x)===i)}});
 };
 const refreshProducts=async()=>{
  try{
   const cr=await centralProductsRequest("catalog",{outlet_id:activeOutletId()});
   if(Array.isArray(cr?.categories)){
    const cats=cr.categories.map(x=>String(x.category_name||"").trim()).filter(Boolean);
    if(cats.length){cacheSetJSON("categories",JSON.stringify(cats));setCategories(cats);}
   }
   if(Array.isArray(cr?.groups)){
    const groupsRemote=cr.groups.map(x=>String(x.group_name||"").trim()).filter(Boolean);
    if(groupsRemote.length){
     cacheSetJSON("productGroups",JSON.stringify(groupsRemote));setProductGroups(groupsRemote);
     const meta={},cats={};cr.groups.forEach(g=>{const n=String(g.group_name||"").trim();if(!n)return;meta[n]={parent:String(g.parent_name||g.parent||"").trim(),image:String(g.image_url||g.image||"").trim(),rank:Number(g.sort_order||g.rank||0),category:String(g.category_name||"").trim()};if(meta[n].category)cats[n]=meta[n].category;});
     cacheSetJSON("productGroupMeta",JSON.stringify(meta));cacheSetJSON("productGroupCategories",JSON.stringify(cats));setGroupMeta(meta);setGroupCategories(cats);
    }
   }
   const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});
   const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);
   const seenIds=new Set(),seenCodes=new Set(),deduped=[];
   for(const item of remote){const iid=String(item?.id??"");const code=String(item?.code??"").trim();if((iid&&seenIds.has(iid))||(code&&seenCodes.has(code)))continue;if(iid)seenIds.add(iid);if(code)seenCodes.add(code);deduped.push(item);}
   cacheSetJSON("products",JSON.stringify(deduped));setProducts(deduped);setSelectedProductId(null);await loadInactiveProducts();setNotice(`Product data refreshed from SP-Central (${deduped.length} product${deduped.length===1?"":"s"}).`);
  }catch(e){
   // Preserve offline/local behavior only when the central API is unavailable.
   const nextProducts=load("products",products).map(normalizeProductStockControl);setProducts(nextProducts);setNotice("SP-Central could not be reached. Local product cache remains active: "+(e?.message||"Unknown error"));
  }
 };
 const requestDeleteProduct=()=>{
  const product=catalog.find(p=>p.id===selectedProductId);
  if(!product){setNotice("Please select a product first.");return}
  setProductDeleteTarget(product);
 };
 const confirmDeleteProduct=async()=>{
  if(!productDeleteTarget)return;
  const target=productDeleteTarget;
  try{const result=await centralProductsRequest("delete",{outlet_id:activeOutletId(),id:target.id});const next=products.filter(p=>p.id!==target.id);save("products",next);setProducts(next);setInactiveProducts(list=>list.filter(p=>p.id!==target.id));if(editing?.id===target.id){setEditing(null);setShowEditor(false)}setSelectedProductId(null);setProductDeleteTarget(null);await showActionMessage("Product Deleted",result?.mode==="archived"?"This product has sales, document or stock history, so it was archived: it is removed from Product Master and POS in every outlet, and its history is kept.":"Product deleted permanently from the database.");}
  catch(e){setNotice("Product was not deleted from database: "+(e?.message||"Unknown error"));}
 };
 const openNew=()=>{setEditing(null);setEditorTab("General");const presetGroup=selectedGroup!=="All Groups"?selectedGroup:"";const presetCategory=selectedCategory!=="All Products"?selectedCategory:(presetGroup?inferGroupCategory(presetGroup):"");setForm({...blank,code:nextProductCode(),category:presetCategory,group:presetGroup});setShowEditor(true)};
 const openEdit=p=>{setEditing(p);setEditorTab("General");const rawPriceChange=p?.priceChangeAllowed??p?.allowPriceChangeAtPOS??p?.allowPriceChange??p?.priceChangeAtPOS;const priceChangeAllowed=rawPriceChange===true||rawPriceChange===1||String(rawPriceChange??"").trim().toLowerCase()==="true"||String(rawPriceChange??"").trim()==="1";setForm({...blank,...p,priceChangeAllowed,barcode:p.barcode||p.barcodes?.[0]||"",barcodes:Array.isArray(p.barcodes)?p.barcodes:(p.barcode?[p.barcode]:[]),category:p.category||"",group:p.group||p.category||"",warrantyEnabled:Boolean(p.warrantyEnabled),warrantyYears:Math.max(1,Number(p.warrantyYears)||1),warrantyUnit:warrantyUnitOf(p.warrantyUnit),maintenanceEnabled:Boolean(p.maintenanceEnabled),maintenanceCount:Math.max(1,Number(p.maintenanceCount)||1)});setShowEditor(true)};
 const editSelectedProduct=()=>{const product=catalog.find(p=>p.id===selectedProductId);if(product)openEdit(product);else setNotice("Please select a product first.");};
 const exportProducts=()=>{const head=["Code","Name","Category","Group","Barcode","Unit","Cost Price","Sale Price","Tax Inclusive","Active","Stock","Reorder Level","Preferred Quantity","Low Stock Warning","Low Stock Warning Quantity","Supplier"];const body=catalog.map(p=>[p.code||"",p.name,p.category||"",p.group||"",(p.barcodes?.length?p.barcodes:[p.barcode]).filter(Boolean).join(" | "),p.unit||"pcs",Number(p.cost||0).toFixed(2),Number(p.price||0).toFixed(2),p.taxInclusive===false?"No":"Yes",p.active===false?"No":"Yes",p.stock||0,p.reorder||0,p.preferredQuantity||0,p.lowStockWarning===false?"No":"Yes",p.lowStockWarningQuantity||0,suppliers.find(s=>s.id===p.supplierId)?.name||""]);saveExcelTable("sp-manager-products",head,body,{sheet:"Products",text:[0,4]}).then(()=>setNotice("Product data exported to Excel successfully.")).catch(e=>setNotice("Export failed: "+(e?.message||e)));};
 const importProducts=()=>{const input=document.createElement("input");input.type="file";input.accept=".json,application/json";input.onchange=()=>{const file=input.files?.[0];if(!file)return;const r=new FileReader();r.onload=async()=>{try{const data=JSON.parse(r.result);if(!Array.isArray(data.products))throw new Error("Invalid file");const imported=data.products.map(x=>({...x,id:x.id||uid()}));if(Array.isArray(data.categories)){for(const name of data.categories.filter(Boolean))await saveCentralCategory(name);}const ng=Array.isArray(data.productGroups)?data.productGroups:[...new Set(imported.map(x=>x.group||x.category).filter(Boolean))];for(const name of ng.filter(Boolean)){const m=groupMeta?.[name]||{};await saveCentralGroup({name,parent:m.parent||"",category:m.category||groupCategories?.[name]||"",image:m.image||"",rank:Number(m.rank)||0});}for(const product of imported)await centralProductsRequest("save",{outlet_id:activeOutletId(),product});const cr=await centralProductsRequest("catalog",{outlet_id:activeOutletId()});const cats=Array.isArray(cr?.categories)?cr.categories.map(x=>String(x.category_name||"").trim()).filter(Boolean):[];const groupsDb=Array.isArray(cr?.groups)?cr.groups.map(x=>String(x.group_name||"").trim()).filter(Boolean):[];const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const productsDb=(pr.products||[]).map(centralProductToApp).filter(Boolean);cacheSetJSON("products",JSON.stringify(productsDb));setProducts(productsDb);cacheSetJSON("categories",JSON.stringify(cats));setCategories(cats);cacheSetJSON("productGroups",JSON.stringify(groupsDb));setProductGroups(groupsDb);setNotice("Product data imported and synchronized with database successfully.");}catch(e){setNotice("Product data could not be imported because the database could not complete the request.");}};r.readAsText(file)};input.click();};
 const movingAverage=async()=>{if(!visible.length){setNotice("No products available for moving average price.");return}const np=products.map(p=>visible.some(v=>v.id===p.id)?{...p,lastPurchasePrice:Number(p.lastPurchasePrice||p.cost||0),cost:Number(p.lastPurchasePrice||p.cost||0),updatedAt:new Date().toISOString()}:p);try{await Promise.all(np.filter((p,i)=>p!==products[i]).map(product=>centralProductsRequest("save",{outlet_id:activeOutletId(),product})));setProducts(np);cacheSetJSON("products",JSON.stringify(np));setNotice("Moving average price updated for "+visible.length+" product(s).");}catch(e){setNotice("Moving average price could not be updated because the database could not complete the request.");}};
 const resetGroupForm=()=>{setGroupImageFile("");setNewGroup("");setGroupError("")};
 const handleGroupImage=event=>{const file=event.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){setGroupError("Please select a valid image.");event.target.value="";return}if(file.size>8*1024*1024){setGroupError("Image is too large. Please use an image below 8 MB.");event.target.value="";return}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const max=700;const scale=Math.min(1,max/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale));canvas.height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);setGroupImageFile(canvasImageData(canvas));};img.onerror=()=>setGroupError("Unable to read the selected image.");img.src=reader.result};reader.readAsDataURL(file);event.target.value=""};
 const openGroupModal=()=>{const parent=selectedGroup!=="All Groups"?selectedGroup:"";resetGroupForm();setGroupForm({name:"",parent,image:""});setGroupFormLevel(parent?"Second group":"Main group");setShowGroup(true)};
 const [groupForm,setGroupForm]=useState({name:"",parent:"",image:""});
 const [groupFormLevel,setGroupFormLevel]=useState("Main group");
 const editGroup=()=>{if(selectedGroup==="All Groups"){setNotice("Please select a product group first.");return}const meta=groupMeta?.[selectedGroup]||{};setGroupForm({name:selectedGroup,parent:meta.parent||"",image:meta.image||""});setGroupImageFile(meta.image||"");setGroupFormLevel(meta.parent?"Second group":"Main group");setGroupError("");setShowEditGroup(true)};
 const saveEditGroup=()=>{const name=String(groupForm.name||"").trim();if(!name){setGroupError("Enter a product group name.");return}const oldName=selectedGroup;if(name!==oldName&&groups.some(g=>g.toLowerCase()===name.toLowerCase())){setGroupError("This product group already exists.");return}const parent=String(groupForm.parent||"").trim();if(parent===oldName||groupDescendants(oldName).includes(parent)){setGroupError("Invalid parent group.");return}setGroupConfirm({type:"edit",oldName,name,parent,image:groupImageFile||groupForm.image||"",category:inferGroupCategory(oldName)});};
 const deleteGroup=()=>{if(selectedGroup==="All Groups"){setNotice("Please select a product group first.");return}const subgroups=groupDescendants(selectedGroup);const count=groupProductCount(selectedGroup);if(count){setNotice(`"${selectedGroup}" and its subgroups contain ${count} product(s) in this outlet. Move or delete these products before deleting the group.`);return}setGroupConfirm({type:"delete",name:selectedGroup,subgroups});};
 const saveGroup=e=>{e?.preventDefault();const name=String(groupForm.name||"").trim();if(!name){setGroupError("Enter a product group name.");return}if(groups.some(g=>g.toLowerCase()===name.toLowerCase())){setGroupError("This product group already exists.");return}const parent=String(groupForm.parent||"").trim();if(parent===name||groupDescendants(name).includes(parent)){setGroupError("Invalid parent group.");return}const category=parent?inferGroupCategory(parent):(selectedCategory!=="All Products"?selectedCategory:"");setGroupConfirm({type:"save",name,parent,image:groupImageFile||"",category});};
 const confirmGroupAction=async()=>{if(!groupConfirm)return;const {type,name,parent,image,oldName,category}=groupConfirm;try{if(type==="save"){const centralId=await saveCentralGroup({name,parent,category,image,rank:groups.length+1});const next=[...groups,name];const categoryMap={...groupCategories,...(category?{[name]:category}:{})};const meta={...groupMeta,[name]:{id:Number(centralId)||0,parent:parent||"",image:image||"",rank:groups.length+1,category:category||""}};cacheSetJSON("productGroups",JSON.stringify(next));cacheSetJSON("productGroupCategories",JSON.stringify(categoryMap));cacheSetJSON("productGroupMeta",JSON.stringify(meta));setProductGroups(next);setGroupCategories(categoryMap);setGroupMeta(meta);setNewGroup("");setGroupError("");setShowGroup(false);setForm(f=>({...f,group:name,category:category||inferGroupCategory(name)||f.category}));setSelectedGroup(name);if(parent)setExpandedCategories(a=>new Set(a).add(parent));await showActionMessage(parent?"Subgroup Saved":"Product Group Saved",`${parent?"Subgroup":"Product group"} saved successfully and synchronized with database.`)}else if(type==="edit"){const next=groups.map(g=>g===oldName?name:g);const np=products.map(p=>{let q=p;if(p.group===oldName)q={...q,group:name,updatedAt:new Date().toISOString()};if(p.category===oldName&&!parent)q={...q,category:name,updatedAt:new Date().toISOString()};return q});const meta={...groupMeta};const oldMeta=meta[oldName]||{};delete meta[oldName];meta[name]={...(meta[name]||{}),parent:parent||"",image:image||oldMeta.image||"",rank:oldMeta.rank||0,category:category||oldMeta.category||inferGroupCategory(parent)||""};Object.keys(meta).forEach(k=>{if(meta[k]?.parent===oldName)meta[k]={...meta[k],parent:name}});const centralId=await saveCentralGroup({name,old_name:oldName,parent,category:category||oldMeta.category||inferGroupCategory(parent),image:image||oldMeta.image||"",rank:oldMeta.rank||0});for(const product of np.filter(p=>p.group===name||(!parent&&p.category===name))){await centralProductsRequest("save",{outlet_id:activeOutletId(),product});}cacheSetJSON("productGroups",JSON.stringify(next));cacheSetJSON("productGroupMeta",JSON.stringify(meta));setProductGroups(next);setProducts(np);setGroupMeta(meta);setSelectedGroup(name);setShowEditGroup(false);await showActionMessage("Product Group Updated","Product group updated successfully and synchronized with database.")}else if(type==="delete"){const metaRow=groupMeta?.[name]||{};const branch=new Set([name,...(groupConfirm.subgroups||[])]);await centralProductsRequest("delete-group",{outlet_id:activeOutletId(),id:Number(metaRow.id)||0,name,cascade:branch.size>1});const next=groups.filter(g=>!branch.has(g));const metaNext={...groupMeta};branch.forEach(g=>delete metaNext[g]);cacheSetJSON("productGroups",JSON.stringify(next));cacheSetJSON("productGroupMeta",JSON.stringify(metaNext));setProductGroups(next);setGroupMeta(metaNext);setSelectedGroup("All Groups");await showActionMessage("Product Group Deleted","Product group deleted successfully and synchronized with database.")}}catch(e){setNotice("The product group change was not saved: "+(e?.message||"the database could not complete the request.")+" No local changes were applied.") }finally{setGroupConfirm(null)}};
 const addCat=async()=>{const name=newCategory.trim();if(!name)return;if(categories.includes(name))return;const ok=await showActionConfirm("Confirm Category Save",`Save category "${name}"?`,"Yes");if(!ok)return;try{const id=await saveCentralCategory(name);if(!id)throw new Error("Category save failed");const next=[...categories,name];cacheSetJSON("categories",JSON.stringify(next));setCategories(next);setNewCategory("");setShowCategory(false);setForm(f=>({...f,category:name}));await showActionMessage("Category Saved","Category saved successfully and synchronized with database.");}catch(e){setNotice("Category could not be saved because the database could not complete the request.")}};
 
 const openOutletStock=async product=>{if(!product?.id)return;try{const r=await centralProductOutletRequest('outlet-summary',{outlet_id:activeOutletId(),product_id:product.id});const text=(r.outlets||[]).map(x=>`${x.outlet_code}: ${Number(x.stock_qty||0).toFixed(3)}`).join(' | ');setNotice(`${product.name}: ${text||'No outlet assignment found.'}`);}catch(e){setNotice('Outlet stock could not be loaded from the database.');}};
 const submit=async e=>{e.preventDefault();if(!form.name.trim()){setNotice("Product name is required.");return}if(!form.group){setNotice("Please select or create a product group.");return}const bars=[form.barcode,...(form.barcodes||[])].map(x=>String(x||"").trim()).filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i);const payload={...form,category:form.category||inferGroupCategory(form.group)||"",barcode:bars[0]||"",barcodes:bars,price:Number(form.price)||0,cost:Number(form.cost)||0,margin:Number(form.margin)||0,stock:Number(form.stock)||0,reorder:Number(form.reorder)||0,supplierId:String(form.supplierId||""),preferredQuantity:Number(form.preferredQuantity)||0,lowStockWarning:Boolean(form.lowStockWarning),lowStockWarningQuantity:Number(form.lowStockWarningQuantity)||0,rank:Number(form.rank)||0,lastPurchasePrice:Number(form.lastPurchasePrice)||0,priceChangeAllowed:Boolean(form.priceChangeAllowed),isService:Boolean(form.isService),defaultQuantity:Boolean(form.defaultQuantity),active:Boolean(form.active),warrantyEnabled:Boolean(form.warrantyEnabled),warrantyYears:Math.max(1,Number(form.warrantyYears)||1),warrantyUnit:warrantyUnitOf(form.warrantyUnit),maintenanceEnabled:Boolean(form.maintenanceEnabled),maintenanceCount:Math.max(1,Number(form.maintenanceCount)||1)};const ok=await showActionConfirm(editing?"Confirm Product Update":"Confirm Product Save",editing?`Update product "${payload.name}"?`:`Save product "${payload.name}"?`,editing?"Yes":"Yes");if(!ok)return;let groupAdded=false;if(!groups.includes(payload.group)){try{const gid=await saveCentralGroup({name:payload.group,parent:"",category:payload.category||"",image:"",rank:groups.length+1});if(!gid)throw new Error("Product group save failed");const next=[...groups,payload.group];cacheSetJSON("productGroups",JSON.stringify(next));setProductGroups(next);groupAdded=true}catch(e){setNotice("Product group could not be saved because the database could not complete the request.");return}}const savedOk=editing?await updateProduct(payload):await addProduct(payload);if(savedOk&&!payload.active){const code=String(payload.code||"").trim();setProducts(prev=>{const next=prev.filter(x=>!(String(x.id)===String(payload.id)||(code&&String(x.code||"").trim()===code)));cacheSetJSON("products",JSON.stringify(next));return next})}if(savedOk)loadInactiveProducts();if(!savedOk){if(groupAdded){const rollback=groups.filter(g=>g!==payload.group);cacheSetJSON("productGroups",JSON.stringify(rollback));setProductGroups(rollback);}return}setForm(blank);setShowEditor(false)};
 return <section className="content product-master-modern dr product-dr">
  <div className="dr-toolbar product-dr-toolbar" role="toolbar" aria-label="Products"><button type="button" className="dr-tool" title="Refresh" onClick={refreshProducts}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg><span>Refresh</span></button><span className="dr-sep"/><button type="button" className="dr-tool" title="New group" onClick={(e)=>{e.stopPropagation();openGroupModal()}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h6l2 2h10v11H3zM12 11v6M9 14h6"/></svg><span>New group</span></button><button type="button" className="dr-tool" title="Edit group" disabled={selectedGroup==="All Groups"} onClick={editGroup}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h6l2 2h10v11H3zM10 16l1-3 4-4 2 2-4 4z"/></svg><span>Edit group</span></button><button type="button" className="dr-tool danger" title="Delete group" disabled={selectedGroup==="All Groups"} onClick={deleteGroup}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h6l2 2h10v11H3zM9 14h6"/></svg><span>Delete group</span></button><span className="dr-sep"/><button type="button" className="dr-tool" title="New product" onClick={openNew}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>New product</span></button><button type="button" className="dr-tool" title="Edit product" disabled={!selectedProductId} onClick={editSelectedProduct}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg><span>Edit product</span></button><button type="button" className="dr-tool" title="Outlet stock" disabled={!selectedProductId} onClick={()=>{const p=catalog.find(x=>x.id===selectedProductId);if(p)openOutletStock(p)}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/></svg><span>Outlet stock</span></button><button type="button" className="dr-tool danger" title="Delete product" disabled={!selectedProductId} onClick={requestDeleteProduct}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9 7V4h6v3"/></svg><span>Delete product</span></button><span className="dr-sep"/><button type="button" className="dr-tool" title="Print" onClick={()=>printListReport({title:"Products",columns:[{label:"Code"},{label:"Product name"},{label:"Unit of measurement"},{label:"Cost",align:"right"},{label:"Unit price",align:"right"},{label:"Tax"}],rows:visible.map(p=>[p.code||"",p.name||"",p.unit||"pcs",money(p.cost),money(p.price),Number(p.taxRate||0)?Number(p.taxRate)+"%":(p.taxInclusive===false?"Exclusive":"Inclusive")])})}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3h10v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/></svg><span>Print</span></button><button type="button" className="dr-tool" title="Save as PDF" onClick={()=>downloadReportPDF("Products",["Code","Name","Group","Barcode","Cost","Sale Price"],visible.map(p=>[p.code||"-",p.name,p.group||p.category||"-",p.barcode||"-",money(p.cost),money(p.price)]))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h4"/></svg><span>Save as PDF</span></button><button type="button" className="dr-tool" title="Price tags" onClick={()=>setShowPriceTags(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12V3h9l9 9-9 9zM7.5 7.5h.01"/></svg><span>Price tags</span></button><span className="dr-sep"/><button type="button" className="dr-tool" title="Moving average price" onClick={movingAverage}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18M5 16l4-5 4 3 6-8"/></svg><span>Mov. avg.</span></button><button type="button" className="dr-tool" title="Import" onClick={importProducts}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg><span>Import</span></button><button type="button" className="dr-tool" title="Export to Excel" onClick={exportProducts}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg><span>Export</span></button><button type="button" className="dr-tool" title="Help" onClick={()=>setNotice("Products supports categories, groups, multiple products per group, multiple barcodes, pricing, stock, tax settings and product details." )}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01"/></svg><span>Help</span></button></div>
  <div className="product-master-shell pm-resizable" style={{"--pm-tree-w":treeWidth+"px","--pm-tree-h":treeHeight+"px"}}>
  <aside className="product-tree"><div className="tree-title">Product Groups</div><div className="tree-category"><div className="tree-row" style={{paddingLeft:"4px"}}>{mainGroups.length?<button type="button" className="tree-toggle" aria-label={rootExpanded?"Collapse Products":"Expand Products"} aria-expanded={rootExpanded} onClick={()=>toggleGroup("__products_root_collapsed__")}>{rootExpanded?"−":"+"}</button>:<span className="tree-toggle-spacer"/>}<button type="button" className={selectedGroup==="All Groups"?"tree-item selected":"tree-item"} onClick={()=>selectGroup("All Groups")}>{treeFolder}<span className="tree-name">Products</span><em>{catalog.length}</em></button></div>{rootExpanded&&mainGroups.map(main=>renderGroupTree(main,0))}</div></aside><div className="doc-splitter doc-splitter-v pm-splitter-v" role="separator" aria-orientation="vertical" aria-label="Resize product groups" aria-valuenow={treeWidth} tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={e=>startPanelResize(e,"x",treeWidth,setTreeWidth)} onDoubleClick={()=>setTreeWidth(285)} onKeyDown={e=>splitterKeys(e,"x",treeWidth,setTreeWidth)}><span/></div><div className="doc-splitter doc-splitter-h pm-splitter-h" role="separator" aria-orientation="horizontal" aria-label="Resize product groups height" aria-valuenow={treeHeight} tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={e=>startPanelResize(e,"y",treeHeight,setTreeHeight)} onDoubleClick={()=>setTreeHeight(260)} onKeyDown={e=>splitterKeys(e,"y",treeHeight,setTreeHeight)}><span/></div>
   <div className="product-master-main">
    <div className="product-master-toolbar2"><div><b title={selectedGroup!=="All Groups"?groupPath(selectedGroup):"Products"}>{selectedGroup!=="All Groups"?selectedGroup:"Products"}</b><span>Products count: {visible.length}</span></div><div className="product-list-actions"><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search name, code, barcode..."/><button className="secondary smallbtn" onClick={()=>{selectGroup("All Groups");setFilter("")}}>Reset</button></div></div>
    <div className="product-table-wrap"><table className="product-master-table"><thead><tr><th>Code</th><th>Name</th><th>Group</th><th>Barcode</th><th>Cost</th><th>Sale price</th><th>Tax</th><th>Active</th><th>Stock</th><th>Updated</th></tr></thead><tbody>{visible.map(p=><tr key={p.id} className={[selectedProductId===p.id?"selected-product":"",p.active===false?"inactive-product":""].filter(Boolean).join(" ")} onClick={()=>setSelectedProductId(p.id)} onDoubleClick={()=>openEdit(p)}><td>{p.code||"-"}</td><td><b>{p.name}</b><small>{p.description||p.unit||""}</small></td><td>{p.group||p.category||"-"}</td><td>{(p.barcodes?.length?p.barcodes:[p.barcode]).filter(Boolean).join(", ")||"-"}</td><td>{money(p.cost)}</td><td>{money(p.price)}</td><td>{p.taxInclusive===false?"Exclusive":"Inclusive"}</td><td>{p.active===false?"—":"✓"}</td><td>{p.stock}</td><td>{p.updatedAt?new Date(p.updatedAt).toLocaleDateString("en-GB"):"-"}</td></tr>)}</tbody></table>{!visible.length&&<Empty text="No products found."/>}</div>
   </div>
  </div>
  {showEditor&&<div className="ar-modal-backdrop" onMouseDown={()=>setShowEditor(false)}><div className="ar-modal product-editor-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><small>PRODUCT MASTER</small><h3>{editing?"Edit Product":"New Product"}</h3></div><button onClick={()=>setShowEditor(false)}>×</button></div><form onSubmit={submit} className="product-editor-form">
   <div className="product-editor-tabs" role="tablist" aria-label="Product sections">{["General","Image","Pricing","Stock","Warranty & Maintenance","Details"].map(x=><button key={x} type="button" role="tab" aria-selected={editorTab===x} className={editorTab===x?"active":""} onClick={()=>setEditorTab(x)}>{x}</button>)}</div>
   <div className="product-editor-tab-content">
    {editorTab==="General"&&<div className="editor-section"><h4>General</h4><div className="editor-grid"><label>Product Name*<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Product Code<input value={form.code} readOnly={!editing} onChange={e=>setForm({...form,code:e.target.value})}/></label><label>PLU<input value={form.plu} onChange={e=>setForm({...form,plu:e.target.value})}/></label><label>Measurement Unit<input value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/></label><label>Product Group*<div className="inline-field"><select value={form.group} title={form.group?groupPath(form.group):""} onChange={e=>{const group=e.target.value;setForm(f=>({...f,group,category:group?(inferGroupCategory(group)||f.category):f.category}))}}><option value="">Select group...</option>{form.group&&!groups.includes(form.group)&&<option value={form.group}>{form.group}</option>}{groupOptions.map(o=><option key={o.name} value={o.name}>{o.path}</option>)}</select><button type="button" className="secondary smallbtn" title="New group" onClick={(e)=>{e.stopPropagation();openGroupModal()}}>+</button></div></label><label>Category<div className="inline-field"><select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}><option value="">(from group)</option>{form.category&&!categories.includes(form.category)&&<option value={form.category}>{form.category}</option>}{categories.map(c=><option key={c}>{c}</option>)}</select><button type="button" className="secondary smallbtn" onClick={(e)=>{e.stopPropagation();setShowCategory(true)}}>+</button></div></label></div></div>}
    {editorTab==="Image"&&<div className="editor-section product-image-section"><h4>Product Image</h4><div className="product-image-editor"><div className="product-image-preview"><img src={form.image||DEFAULT_PRODUCT_IMAGE} alt="Product preview"/></div><div className="product-image-controls"><div><b>POS product image</b><small>Upload an image to display this product in POS. If no image is uploaded, SP-Manager uses the default image automatically.</small></div><div className="product-image-buttons"><label className="secondary image-upload-btn">＋ Add image<input type="file" accept="image/*" onChange={handleProductImage}/></label>{form.image&&<button type="button" className="secondary image-remove-btn" onClick={clearProductImage}>Remove image</button>}</div></div></div></div>}
    {editorTab==="Pricing"&&<div className="editor-section"><h4>Barcodes & Pricing</h4><div className="editor-grid"><label className="full">Barcode<div className="barcode-tags-editor">{(form.barcodes||[]).map(b=><span key={b}>{b}<button type="button" onClick={()=>setForm(f=>{const next=(f.barcodes||[]).filter(x=>x!==b);return {...f,barcode:next[0]||"",barcodes:next}})}>×</button></span>)}<input value="" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const b=e.currentTarget.value.replace(/\D/g,"");if(b){setForm(f=>{const next=[...(f.barcodes||[]),b].filter((x,i,a)=>a.indexOf(x)===i);return {...f,barcode:next[0]||"",barcodes:next}});e.currentTarget.value=""}}}} placeholder="Enter barcode and press Enter"/></div><button type="button" className="secondary barcode-generate-btn" onClick={generateBarcode}>Generate barcode</button></label><label>Selling Price (RM)<input type="number" min="0" step="0.01" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label><label>Cost Price (RM)<input type="number" min="0" step="0.01" value={form.cost} onChange={e=>setForm({...form,cost:e.target.value})}/></label><label>Markup / Margin<input type="number" step="0.01" value={form.margin} onChange={e=>setForm({...form,margin:e.target.value})}/></label><label>Last Purchase Price<input type="number" min="0" step="0.01" value={form.lastPurchasePrice} onChange={e=>setForm({...form,lastPurchasePrice:e.target.value})}/></label></div><div className="check-grid"><label><input type="checkbox" checked={!!form.taxInclusive} onChange={e=>setForm({...form,taxInclusive:e.target.checked})}/> Tax inclusive price</label><label><input type="checkbox" checked={!!form.priceChangeAllowed} onChange={e=>setForm({...form,priceChangeAllowed:e.target.checked})}/> Allow price change at POS</label><label><input type="checkbox" checked={!!form.isService} onChange={e=>setForm({...form,isService:e.target.checked})}/> Service item</label><label><input type="checkbox" checked={!!form.defaultQuantity} onChange={e=>setForm({...form,defaultQuantity:e.target.checked})}/> Use default quantity</label><label><input type="checkbox" checked={!!form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Active</label></div></div>}
    {editorTab==="Stock"&&<div className="editor-section stock-control-editor-section"><h4>Stock control</h4><div className="stock-control-info"><span>i</span><div>Set low stock quantity rules that can be used as a stock reorder point.<br/><a href="#" target="_blank" rel="noreferrer">Learn more</a></div></div><div className="editor-grid"><label>Supplier<select value={form.supplierId||""} onChange={e=>setForm({...form,supplierId:e.target.value})}><option value="">(none)</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Reorder point<input type="number" min="0" step="1" value={form.reorder} onChange={e=>setForm({...form,reorder:e.target.value})}/></label><label>Preferred quantity<input type="number" min="0" step="1" value={form.preferredQuantity} onChange={e=>setForm({...form,preferredQuantity:e.target.value})}/></label><label className="toggle-field"><span>Low stock warning</span><input type="checkbox" checked={!!form.lowStockWarning} onChange={e=>setForm({...form,lowStockWarning:e.target.checked})}/></label><label>Low stock warning quantity<input type="number" min="0" step="1" value={form.lowStockWarningQuantity} onChange={e=>setForm({...form,lowStockWarningQuantity:e.target.value})}/></label></div></div>}
    {editorTab==="Warranty & Maintenance"&&<div className="editor-section product-warranty-section"><h4>Warranty & Maintenance</h4><p className="settings-help">Enable only the services that should appear on the invoice for this product.</p><div className="warranty-maintenance-grid"><div className="warranty-card"><label className="warranty-toggle"><input type="checkbox" checked={!!form.warrantyEnabled} onChange={e=>setForm({...form,warrantyEnabled:e.target.checked})}/><span><b>Warranty</b><small>Show warranty information on invoice</small></span></label><label>Warranty period<span className="warranty-period"><input type="number" min="1" step="1" disabled={!form.warrantyEnabled} value={form.warrantyYears??1} onChange={e=>setForm({...form,warrantyYears:Math.max(1,Number(e.target.value)||1)})}/><select aria-label="Warranty period unit" disabled={!form.warrantyEnabled} value={warrantyUnitOf(form.warrantyUnit)} onChange={e=>setForm({...form,warrantyUnit:e.target.value})}><option value="Year">Years</option><option value="Month">Months</option></select></span></label><div className="warranty-preview">Invoice: <b>{warrantyLabel(form.warrantyYears,form.warrantyUnit)}</b></div></div><div className="warranty-card"><label className="warranty-toggle"><input type="checkbox" checked={!!form.maintenanceEnabled} onChange={e=>setForm({...form,maintenanceEnabled:e.target.checked})}/><span><b>Free Maintenance</b><small>Show free maintenance on invoice</small></span></label><label>Free maintenance (times)<input type="number" min="1" step="1" disabled={!form.maintenanceEnabled} value={form.maintenanceCount??1} onChange={e=>setForm({...form,maintenanceCount:Math.max(1,Number(e.target.value)||1)})}/></label><div className="warranty-preview">Invoice: <b>Free Maintenance {Math.max(1,Number(form.maintenanceCount)||1)} x</b></div></div></div></div>}
    {editorTab==="Details"&&<div className="editor-section"><h4>Stock & Details</h4><div className="editor-grid"><label>Opening / Current Stock<input type="number" min="0" step="1" value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})}/></label><label>Rank / Sort Order<input type="number" value={form.rank} onChange={e=>setForm({...form,rank:e.target.value})}/></label><label>Age Restriction<input value={form.ageRestriction} onChange={e=>setForm({...form,ageRestriction:e.target.value})}/></label><label className="full">Description<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label><label className="full">Product Comment<textarea value={form.comments} onChange={e=>setForm({...form,comments:e.target.value})}/></label></div></div>}
   </div>
   <div className="form-actions"><button type="submit">{editing?"Save Changes":"Create Product"}</button><button type="button" className="secondary" onClick={()=>setShowEditor(false)}>Cancel</button></div>
  </form></div></div>}
  {productDeleteTarget&&<div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-product-title" onMouseDown={()=>setProductDeleteTarget(null)}><div className="modal group-confirm-modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">PRODUCT MASTER</span><h3 id="delete-product-title">Delete Product</h3></div><button type="button" className="iconbtn" aria-label="Close" onClick={()=>setProductDeleteTarget(null)}>×</button></div><div className="group-confirm-body"><div className="confirm-icon danger">!</div><p>Are you sure you want to delete <b>"{productDeleteTarget.name}"</b>?</p><small className="muted">This removes the product from Product Master and POS in every outlet. A product with sales, document or stock history is archived instead, so that history is kept.</small></div><div className="group-confirm-actions"><button type="button" className="secondary" onClick={()=>setProductDeleteTarget(null)}>No</button><button type="button" className="danger-button" onClick={confirmDeleteProduct}>Yes</button></div></div></div>}
  {showPriceTags&&<PriceTagsModal products={products} groups={groups} groupMeta={groupMeta} money={money} settings={settings} priceTagSettings={priceTagSettings} onPriceTagSettings={onPriceTagSettings} onClose={()=>setShowPriceTags(false)} setNotice={setNotice}/>}
  {showCategory&&<div className="modal-backdrop" onMouseDown={()=>setShowCategory(false)}><div className="modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h3>Product Categories</h3><button className="iconbtn" onClick={()=>setShowCategory(false)}>×</button></div><div className="category-list">{categories.map(c=><div key={c}><span>{c}</span><small>{products.filter(p=>(p.category||p.group)===c).length} product(s)</small></div>)}</div><div className="inline-field"><input value={newCategory} placeholder="New category name" onChange={e=>setNewCategory(e.target.value)}/><button onClick={addCat}>Add Category</button></div></div></div>}
  {showGroup&&<div className="modal-backdrop" onMouseDown={()=>setShowGroup(false)}><form className="modal group-editor-modal" onSubmit={saveGroup} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">PRODUCT GROUPS</span><h3>New group</h3></div><button type="button" className="iconbtn" onClick={()=>setShowGroup(false)}>×</button></div><div className="group-editor-grid"><label>Parent group<select value={groupForm.parent} onChange={e=>{setGroupForm(f=>({...f,parent:e.target.value}));setGroupFormLevel(e.target.value?"Subgroup":"Main group");setGroupError("")}}><option value="">Products</option>{groupOptions.filter(o=>o.name!==groupForm.name).map(o=><option key={o.name} value={o.name}>{o.path}</option>)}</select></label><label>Group name<input autoFocus value={groupForm.name} onChange={e=>{setGroupForm(f=>({...f,name:e.target.value}));setGroupError("")}} placeholder="Enter group name"/></label><div className="group-image-field"><span>Group image</span><div className="group-image-row">{(groupImageFile||groupForm.image)?<img src={groupImageFile||groupForm.image} alt=""/>:<div className="group-image-empty">No image</div>}<div><input id="new-group-image" type="file" accept="image/*" onChange={handleGroupImage}/>{(groupImageFile||groupForm.image)&&<button type="button" className="secondary smallbtn group-image-download" title="Download this image" onClick={()=>downloadImageFile(groupImageFile||groupForm.image,groupForm.name||groupForm.group||"group")}>⤓ Download</button>}<button type="button" className="secondary smallbtn" onClick={()=>{setGroupImageFile("");setGroupForm(f=>({...f,image:""}));const el=document.getElementById("new-group-image");if(el)el.value=""}}>Clear image</button></div></div><small>Image is optional and stored with the group.</small></div></div>{groupError&&<p className="modal-inline-error">{groupError}</p>}<div className="group-editor-actions"><button type="button" className="secondary" onClick={()=>setShowGroup(false)}>Cancel</button><button type="submit">Create group</button></div></form></div>}
  {groupConfirm&&<div className="modal-backdrop group-confirm-backdrop" onMouseDown={()=>setGroupConfirm(null)}><div className="modal group-confirm-modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">PRODUCT GROUPS</span><h3>{groupConfirm.type==="save"?"Save new group":groupConfirm.type==="edit"?"Save group changes":"Delete group"}</h3></div><button type="button" className="iconbtn" aria-label="Close" onClick={()=>setGroupConfirm(null)}>×</button></div><div className="group-confirm-body"><div className={groupConfirm.type==="delete"?"confirm-icon danger":"confirm-icon"}>{groupConfirm.type==="delete"?"!":"✓"}</div><p>{groupConfirm.type==="save"?`Save "${groupConfirm.name}" as a product group?`:groupConfirm.type==="edit"?`Rename "${groupConfirm.oldName}" to "${groupConfirm.name}"?`:groupConfirm.subgroups?.length?`Delete "${groupConfirm.name}" and its ${groupConfirm.subgroups.length} subgroup(s): ${groupConfirm.subgroups.join(", ")}?`:`Delete the empty product group "${groupConfirm.name}"?`}</p></div><div className="group-confirm-actions"><button type="button" className="secondary" onClick={()=>setGroupConfirm(null)}>No</button><button type="button" className={groupConfirm.type==="delete"?"danger-button":"primary-button"} onClick={confirmGroupAction}>{groupConfirm.type==="delete"?"Yes":groupConfirm.type==="edit"?"Yes":"Yes"}</button></div></div></div>}
  {showEditGroup&&<div className="modal-backdrop" onMouseDown={()=>setShowEditGroup(false)}><form className="modal group-editor-modal" onSubmit={e=>{e.preventDefault();saveEditGroup()}} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">PRODUCT GROUPS</span><h3>Edit group &quot;{selectedGroup}&quot;</h3></div><button type="button" className="iconbtn" aria-label="Close" onClick={()=>setShowEditGroup(false)}>×</button></div><div className="group-editor-grid"><label>Parent group<select value={groupForm.parent} onChange={e=>{setGroupForm(f=>({...f,parent:e.target.value}));setGroupFormLevel(e.target.value?"Subgroup":"Main group");setGroupError("")}}><option value="">Products</option>{(()=>{const blocked=groupScope(selectedGroup);return groupOptions.filter(o=>!blocked.has(o.name)).map(o=><option key={o.name} value={o.name}>{o.path}</option>)})()}</select></label><label>Group name<input autoFocus value={groupForm.name} onChange={e=>{setGroupForm(f=>({...f,name:e.target.value}));setGroupError("")}}/></label><div className="group-image-field"><span>Group image</span><div className="group-image-row">{(groupImageFile||groupForm.image)?<img src={groupImageFile||groupForm.image} alt=""/>:<div className="group-image-empty">No image</div>}<div><input id="edit-group-image" type="file" accept="image/*" onChange={handleGroupImage}/>{(groupImageFile||groupForm.image)&&<button type="button" className="secondary smallbtn group-image-download" title="Download this image" onClick={()=>downloadImageFile(groupImageFile||groupForm.image,groupForm.name||groupForm.group||"group")}>⤓ Download</button>}<button type="button" className="secondary smallbtn" onClick={()=>{setGroupImageFile("");setGroupForm(f=>({...f,image:""}));const el=document.getElementById("edit-group-image");if(el)el.value=""}}>Clear image</button></div></div><small>Image is optional. The same image is used in the product-group tree and POS group tile.</small></div></div>{groupError&&<p className="modal-inline-error">{groupError}</p>}<div className="group-editor-actions"><button type="button" className="secondary" onClick={()=>setShowEditGroup(false)}>Cancel</button><button type="submit">Save changes</button></div></form></div>}
 </section>
}
function Inventory({products:catalogProducts,setProducts,stockHistory,setStockHistory,categories}){
 // Inventory works on the real stock on hand (it can be negative). The POS list shows available stock, which never goes below 0.
 const products=useMemo(()=>(catalogProducts||[]).map(p=>Number.isFinite(Number(p.stockOnHand))?{...p,stock:Number(p.stockOnHand)}:p),[catalogProducts]);
 const refreshInventory=async()=>{try{const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(remote.length){setProducts(remote);cacheSetJSON("products",JSON.stringify(remote));}const latestHistory=await centralStateRefresh("stockHistory",load("stockHistory",stockHistory));setStockHistory(Array.isArray(latestHistory)?latestHistory:stockHistory);}catch(e){const latestProducts=load("products",products).map(normalizeProductStockControl);const latestHistory=load("stockHistory",stockHistory);setProducts(latestProducts);setStockHistory(Array.isArray(latestHistory)?latestHistory:stockHistory);}};
 const [category,setCategory]=useState("All Products");
 const [search,setSearch]=useState("");
 
 const [negative,setNegative]=useState(false);
 const [nonZero,setNonZero]=useState(false);
 const [zero,setZero]=useState(false);
 const [modal,setModal]=useState(null);
 const [selectedId,setSelectedId]=useState(null);
 const [desired,setDesired]=useState(0);
 const [countRows,setCountRows]=useState({});
 const filtered=products.filter(p=>{
  const text=[p.code,p.name,p.category,p.group,p.barcode].filter(Boolean).join(" ").toLowerCase();
  if(category!=="All Products"&&(p.category||p.group)!==category)return false;
  if(search&&!text.includes(search.toLowerCase()))return false;
  if(negative&&Number(p.stock)>=0)return false;
  if(nonZero&&Number(p.stock)===0)return false;
  if(zero&&Number(p.stock)!==0)return false;
  return true;
 });
 const neg=products.filter(p=>Number(p.stock)<0).length;
 const zeroCount=products.filter(p=>Number(p.stock)===0).length;
 const positive=products.filter(p=>Number(p.stock)>0).length;
 const totalCost=filtered.reduce((a,p)=>a+Number(p.stock||0)*Number(p.cost||0),0);
 const totalValue=filtered.reduce((a,p)=>a+Number(p.stock||0)*Number(p.price||0),0);
 const selected=products.find(p=>p.id===selectedId);
 const openQuick=p=>{setSelectedId(p.id);setDesired(Number(p.stock||0));setModal("quick")};
  const applyQuick=async()=>{if(!selected)return;const qty=Number(desired)||0;const old=Number(selected.stock||0);const product={...selected,stock:qty,updatedAt:new Date().toISOString()};try{await centralProductsRequest("stock-adjust",{outlet_id:activeOutletId(),expected_stock:old,product})}catch(e){setNoticeText("Inventory update failed: "+(e?.message||"the database could not complete the request."));return}setProducts(list=>list.map(p=>p.id===selected.id?{...p,stock:Math.max(0,qty),stockOnHand:qty}:p));try{const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(Array.isArray(remote)){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote);}const entry={id:uid(),date:new Date().toISOString(),productId:selected.id,productName:selected.name,code:selected.code||"",type:"Inventory Count",change:qty-old,stockBefore:old,quantityAfter:qty,reference:"IC-"+String(uid()).slice(-7)};const fresh=await centralRelationalRead("stockHistory");setStockHistory(fresh);setModal(null);setNoticeText("Stock quantity changed successfully. Inventory count document "+entry.reference+" created.")}catch(e){setModal(null);setNoticeText("Stock quantity was saved, but the list could not refresh ("+(e?.message||"database busy")+"). Press Refresh.")}};
 const [noticeText,setNoticeText]=useState("");
 useEffect(()=>{if(!noticeText)return;const t=setTimeout(()=>setNoticeText(""),5000);return()=>clearTimeout(t)},[noticeText]);
  const applyCount=async()=>{const updates=[];const next=products.map(p=>{if(countRows[p.id]===undefined||countRows[p.id]==="")return p;const q=Number(countRows[p.id]);const old=Number(p.stock||0);if(q===old)return p;const ref="IC-"+String(uid()).slice(-7);updates.push({id:uid(),date:new Date().toISOString(),productId:p.id,productName:p.name,code:p.code||"",type:"Inventory Count",change:q-old,stockBefore:old,quantityAfter:q,reference:ref});return {...p,stock:q,updatedAt:new Date().toISOString()}});if(!updates.length){setModal(null);return}let saved=0;for(const product of next){if(!updates.some(u=>u.productId===product.id))continue;try{await centralProductsRequest("stock-adjust",{outlet_id:activeOutletId(),expected_stock:Number(products.find(p=>p.id===product.id)?.stock||0),product});saved++}catch(e){setNoticeText(`Inventory count stopped at ${product.code||""} ${product.name}: ${e?.message||"the database could not complete the request."}`+(saved?` ${saved} product(s) were already updated.`:""));if(saved){try{const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(remote.length){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote)}}catch{}}return}}try{const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(Array.isArray(remote)){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote);}const fresh=await centralRelationalRead("stockHistory");setStockHistory(fresh);setCountRows({});setModal(null);setNoticeText("Inventory count completed successfully. "+updates.length+" product(s) updated.")}catch(e){setCountRows({});setModal(null);setNoticeText("Inventory count was saved ("+updates.length+" product(s)), but the list could not refresh ("+(e?.message||"database busy")+"). Press Refresh.")}};
 const recalc=async()=>{try{for(const product of products)await centralProductsRequest("save",{outlet_id:activeOutletId(),product:{...product,stock:Number(product.stock||0),updatedAt:new Date().toISOString()}});const pr=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remote=(pr.products||[]).map(centralProductToApp).filter(Boolean);if(Array.isArray(remote)){cacheSetJSON("products",JSON.stringify(remote));setProducts(remote);}setNoticeText("Stock quantities synchronized successfully with the database.")}catch(e){setNoticeText("Stock quantities could not be synchronized with the database.")}};
 const exportCsv=()=>{const head=["Code","Name","Category","Group","Quantity","Unit","Cost Price","Total Cost","Sale Price","Total Value","Status"];const body=filtered.map(p=>{const quantity=Number(p.stock||0);const cost=Number(p.cost||0);const price=Number(p.price||0);return [p.code||"",p.name,p.category||"",p.group||"",quantity,p.unit||"pcs",cost.toFixed(2),(quantity*cost).toFixed(2),price.toFixed(2),(quantity*price).toFixed(2),quantity<0?"Negative":quantity===0?"Zero":"OK"]});saveExcelTable("sp-manager-inventory",head,body,{sheet:"Inventory",text:[0]}).then(()=>setNoticeText("Inventory data exported to Excel successfully.")).catch(e=>setNoticeText("Export failed: "+(e?.message||e)))};
 return <section className="inventory-modern">
  <Toast message={noticeText} onClose={()=>setNoticeText("")}/>
  <div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Inventory"><DrTool icon="refresh" label="Refresh" onClick={refreshInventory}/><DrTool icon="history" label="Stock history" onClick={()=>setModal("history")}/><DrTool icon="print" label="Print" onClick={()=>{const t=filtered.reduce((a,p)=>{const q=Number(p.stock||0);a.q+=q;a.c+=q*Number(p.cost||0);a.v+=q*Number(p.price||0);return a},{q:0,c:0,v:0});printListReport({title:"Stock",landscape:true,columns:[{label:"Code"},{label:"Product"},{label:"Product group"},{label:"Qty",align:"right"},{label:"Unit"},{label:"Cost price",align:"right"},{label:"Total cost",align:"right"},{label:"Sale price",align:"right"},{label:"Total value",align:"right"}],rows:filtered.map(p=>{const q=Number(p.stock||0);return [p.code||"",p.name||"",p.group||p.category||"",q,p.unit||"pcs",money(p.cost),money(q*Number(p.cost||0)),money(p.price),money(q*Number(p.price||0))]}),totals:["","","Total",t.q,"","",money(t.c),"",money(t.v)]})}}/><DrTool icon="pdf" label="Save as PDF" onClick={()=>downloadReportPDF("Inventory",["Code","Name","Quantity","Cost","Value"],filtered.map(p=>[p.code||"",p.name,p.stock,money(p.cost),money(p.stock*p.price)]))}/><DrTool icon="export" label="Export" title="Export to Excel" onClick={exportCsv}/><DrTool icon="count" label="Inventory count report" onClick={()=>setModal("count")}/><DrTool icon="quick" label="Quick inventory" onClick={()=>selected?openQuick(selected):setModal("quick")}/><DrTool icon="help" label="Help" onClick={()=>setNoticeText("Inventory supports stock history, quick inventory, inventory counts, negative/zero quantity filters, cost/value totals and low stock control.")}/></div>
  <div className="inventory-summary"><div className="inventory-stat negative"><b>{neg}</b><span>Negative quantity</span></div><div className="inventory-stat positive"><b>{positive}</b><span>Positive quantity</span></div><div className="inventory-stat zero"><b>{zeroCount}</b><span>Zero quantity</span></div><div className="inventory-total"><span>Cost price</span><b>Total cost: {money(totalCost)}</b><b>Total value: {money(totalValue)}</b></div></div>
  <div className="inventory-shell">
   <aside className="inventory-tree"><div className="tree-title">Products</div><button className={category==="All Products"?"tree-item selected":"tree-item"} onClick={()=>setCategory("All Products")}>▣ <span>Products</span><em>{products.length}</em></button>{categories.map(c=><button key={c} className={category===c?"tree-item selected":"tree-item"} onClick={()=>setCategory(c)}>▾ <span>{c}</span><em>{products.filter(p=>(p.category||p.group)===c).length}</em></button>)}</aside>
   <div className="inventory-main"><div className="inventory-filterbar"><div className="inventory-search"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product name, code, barcode..."/></div><label><input type="checkbox" checked={negative} onChange={e=>{setNegative(e.target.checked);if(e.target.checked){setNonZero(false);setZero(false)}}}/> Negative quantity</label><label><input type="checkbox" checked={nonZero} onChange={e=>{setNonZero(e.target.checked);if(e.target.checked){setNegative(false);setZero(false)}}}/> Non zero quantity</label><label><input type="checkbox" checked={zero} onChange={e=>{setZero(e.target.checked);if(e.target.checked){setNegative(false);setNonZero(false)}}}/> Zero quantity</label></div>
    <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th></th><th>Code</th><th>Name</th><th>Quantity</th><th>Unit</th><th>Cost price</th><th>Cost</th><th>Sale price</th><th>Value</th><th>Status</th><th></th></tr></thead><tbody>{filtered.map(p=>{const q=Number(p.stock||0);return <tr key={p.id} className={selectedId===p.id?"selected":""} onClick={()=>setSelectedId(p.id)} onDoubleClick={()=>openQuick(p)}><td><i className={q<0?"stock-dot red":q===0?"stock-dot blue":"stock-dot green"}></i></td><td>{p.code||"—"}</td><td><b>{p.name}</b><small>{p.category||p.group||""}</small></td><td className={q<0?"qty-negative":q===0?"qty-zero":""}>{q}</td><td>{p.unit||"pcs"}</td><td>{money(p.cost)}</td><td>{money(q*Number(p.cost||0))}</td><td>{money(p.price)}</td><td>{money(q*Number(p.price||0))}</td><td><span className={q<0?"inventory-badge danger":q===0?"inventory-badge zero":"inventory-badge ok"}>{q<0?"Negative":q===0?"Zero":"OK"}</span></td><td><button className="inventory-row-btn" onClick={e=>{e.stopPropagation();openQuick(p)}}>Adjust</button></td></tr>})}</tbody></table>{!filtered.length&&<div className="inventory-empty">No products found.</div>}</div><div className="inventory-footer"><span>Products count: <b>{filtered.length}</b></span><span>Cost price <b>{money(totalCost)}</b></span><span>Sale price <b>{money(totalValue)}</b></span></div></div>
  </div>
  {modal==="quick"&&<div className="inventory-modal-backdrop" onMouseDown={()=>setModal(null)}><div className="inventory-modal small" onMouseDown={e=>e.stopPropagation()}><div className="inventory-modal-head"><div><span className="eyebrow">QUICK INVENTORY</span><h3>Update stock quantity</h3></div><button onClick={()=>setModal(null)}>×</button></div><div className="inventory-modal-body"><label>Product<select value={selectedId||""} onChange={e=>{const id=Number(e.target.value);const p=products.find(x=>x.id===id);setSelectedId(id);setDesired(Number(p?.stock||0))}}>{products.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>{selected&&<div className="inventory-current"><span>Current quantity</span><b>{selected.stock}</b></div>}<label>New quantity<input type="number" step="1" value={desired} onChange={e=>setDesired(e.target.value)}/></label></div><div className="inventory-modal-foot"><button className="secondary" onClick={()=>setModal(null)}>Cancel</button><button onClick={applyQuick}>Update quantity</button></div></div></div>}
  {modal==="count"&&<div className="inventory-modal-backdrop" onMouseDown={()=>setModal(null)}><div className="inventory-modal count" onMouseDown={e=>e.stopPropagation()}><div className="inventory-modal-head"><div><span className="eyebrow">INVENTORY COUNT</span><h3>Inventory count report</h3></div><button onClick={()=>setModal(null)}>×</button></div><div className="inventory-count-table"><table><thead><tr><th>Code</th><th>Product</th><th>Current</th><th>Actual quantity</th></tr></thead><tbody>{filtered.map(p=><tr key={p.id}><td>{p.code}</td><td>{p.name}</td><td>{p.stock}</td><td><input type="number" step="1" value={countRows[p.id]??""} placeholder={String(p.stock)} onChange={e=>setCountRows({...countRows,[p.id]:e.target.value})}/></td></tr>)}</tbody></table></div><div className="inventory-modal-foot"><button className="secondary" onClick={()=>setModal(null)}>Cancel</button><button onClick={applyCount}>Complete inventory count</button></div></div></div>}
  {modal==="history"&&<div className="inventory-modal-backdrop" onMouseDown={()=>setModal(null)}><div className="inventory-modal history" onMouseDown={e=>e.stopPropagation()}><div className="inventory-modal-head"><div><span className="eyebrow">STOCK HISTORY</span><h3>Stock history</h3></div><button onClick={()=>setModal(null)}>×</button></div><div className="inventory-history-list">{stockHistory.length?<table><thead><tr><th>Date</th><th>Type</th><th>Product</th><th>Change</th><th>In stock</th><th>Reference</th></tr></thead><tbody>{stockHistory.slice(0,300).map(h=><tr key={h.id}><td>{new Date(h.date).toLocaleString("en-GB")}</td><td>{h.type}</td><td>{h.code} · {h.productName}</td><td className={h.change<0?"qty-negative":"qty-positive"}>{h.change>0?"+":""}{h.change}</td><td>{h.quantityAfter}</td><td>{h.reference||"—"}</td></tr>)}</tbody></table>:<div className="inventory-empty">No stock history yet.</div>}</div><div className="inventory-modal-foot"><button onClick={recalc}>Recalculate stock quantities</button><button className="secondary" onClick={()=>setModal(null)}>Close</button></div></div></div>}
 </section>
}
function Customers({customers,addCustomer,setCustomers,setSuppliers,setNotice,sales,draft=null,onDraftUsed}){
 const empty={name:"",code:"",taxNumber:"",streetName:"",buildingNumber:"",additionalStreetName:"",plotIdentification:"",district:"",postalCode:"",city:"",state:"",country:"Malaysia",phone:"",email:"",vehicleNumber:"",carBrand:"",enabled:true,isCustomer:true,isSupplier:false,taxExempt:false,dueDatePeriod:0,discount:0,loyaltyCard:""};
 const [search,setSearch]=useState(""); const [kind,setKind]=useState("All"); const [editing,setEditing]=useState(null); const [selectedCustomerId,setSelectedCustomerId]=useState(null); const [form,setForm]=useState(empty); const [tab,setTab]=useState("General"); const [deleteTarget,setDeleteTarget]=useState(null);
 const rows=customers.filter(c=>{if(c.archived)return false;const q=search.toLowerCase();const text=[c.name,c.code,c.taxNumber,c.phone,c.email,c.city,c.country,c.carBrand].join(" ").toLowerCase();const type=kind==="All"||(kind==="Customers"&&c.isCustomer!==false)||(kind==="Suppliers"&&c.isSupplier);return type&&text.includes(q)}).sort((a,b)=>(Number(b.dbId||b.id)||0)-(Number(a.dbId||a.id)||0)); // newest customer first
  const generateCustomerCode=(list=customers)=>{
   const numbers=list.map(c=>{const match=String(c.code||"").match(/^SP(\d{6})$/i);return match?Number(match[1]):null}).filter(Number.isFinite);
   const next=numbers.length?Math.max(...numbers)+1:0;
   return `SP${String(next).padStart(6,"0")}`;
  };
 useEffect(()=>{
  const missing=customers.some(c=>!String(c.code||"").trim());
  if(!missing)return;
  let alive=true;
  let counter=customers.map(c=>{const m=String(c.code||"").match(/^SP(\d{6})$/i);return m?Number(m[1]):-1}).reduce((a,b)=>Math.max(a,b),0);
  const next=customers.map(c=>{if(String(c.code||"").trim())return c;counter+=1;return {...c,code:`SP${String(counter).padStart(6,"0")}`};});
  save("customers",next).then(()=>{if(alive)setCustomers(next)}).catch(()=>{});
  return()=>{alive=false};
 },[customers]);
 const openNew=()=>{setSelectedCustomerId(null);setForm({...empty,code:generateCustomerCode()});setTab("General");setEditing("new")};
 const selectCustomer=c=>{if(!c)return;setSelectedCustomerId(c.id);setEditing(null)};
 const[visitDetails,setVisitDetails]=useState(null);const[registerQr,setRegisterQr]=useState(null);
 // Visit counts come from sales, so reload them whenever this page opens.
 // A converted booking opens the form filled in; a customer with the same phone or plate is opened instead of duplicated.
 const openDraft=list=>{if(!draft)return;onDraftUsed?.();const text=v=>String(v||"").trim().toUpperCase();const phone=customerPhoneKey(draft.phone),plate=customerPlateKey(draft.vehicleNumber);const match=list.find(c=>phone&&customerPhoneKey(c.phone)===phone)||list.find(c=>plate&&customerPlateKey(c.vehicleNumber)===plate);setTab("General");if(match){setSelectedCustomerId(match.id);setForm({...empty,...match,email:match.email||text(draft.email),vehicleNumber:match.vehicleNumber||text(draft.vehicleNumber),carBrand:match.carBrand||text(draft.carBrand)});setEditing(match.id);setNotice?.("This customer already exists. Their record is open so nothing is duplicated.")}else{setSelectedCustomerId(null);setForm({...empty,code:generateCustomerCode(list),name:text(draft.name),phone:text(draft.phone),email:text(draft.email),vehicleNumber:text(draft.vehicleNumber),carBrand:text(draft.carBrand)});setEditing("new")}};
 useEffect(()=>{let alive=true;centralCustomersRequest("list",{outlet_id:activeOutletId()}).then(r=>{const latest=Array.isArray(r?.customers)?r.customers.map(centralCustomerToApp).filter(Boolean):[];if(!alive)return;if(latest.length){cacheSet("customers",latest);setCustomers(latest)}openDraft(latest.length?latest:customers)}).catch(e=>{console.warn("Customer visit refresh failed",e?.message||e);if(alive)openDraft(customers)});return()=>{alive=false}},[]);
 useEffect(()=>{setVisitDetails(null);const target=customers.find(c=>c.id===selectedCustomerId);if(!target?.dbId)return;let alive=true;centralCustomersRequest("visit-details",{outlet_id:activeOutletId(),id:target.dbId}).then(r=>{if(alive)setVisitDetails(r)}).catch(e=>console.warn("Customer visit details unavailable",e?.message||e));return()=>{alive=false}},[selectedCustomerId]);
 const openRegisterQr=async()=>{try{const r=await centralCustomersRequest("register-link",{outlet_id:activeOutletId()});const url=centralApiBase().replace(/\/app-state\.php$/i,"").replace(/\/$/,"")+"/customer-register.php?o="+encodeURIComponent(r.outlet_id)+"&k="+encodeURIComponent(r.key);const code=qrcode(0,"M");code.addData(url);code.make();setRegisterQr({url,svg:code.createSvgTag({cellSize:6,margin:12,scalable:true})})}catch(e){await showActionMessage("QR Register",professionalDatabaseError(e))}};
 const printRegisterQr=()=>{const w=window.open("","_blank","width=520,height=680");if(!w){window.alert("Please allow pop-ups for SP-Manager printing.");return}w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Customer registration</title><style>body{margin:0;padding:24px;text-align:center;font:16px Arial,sans-serif}h1{font-size:22px;margin:0 0 6px}svg{width:320px;height:320px}</style></head><body><h1>Customer registration</h1><p>Scan to register</p>${registerQr.svg}</body></html>`);w.document.close();spAutoPrint(w,180)};
 const openEdit=c=>{if(!c)return;setSelectedCustomerId(c.id);setForm({...empty,...c});setTab("General");setEditing(c.id)};
 const update=k=>e=>{
  const value=e.target.type==="checkbox"?e.target.checked:e.target.value;
  const upper=(typeof value==="string"&&e.target.type!=="number")?value.toUpperCase():value;
  setForm(f=>({...f,[k]:upper}));
 };
 const saveCustomer=async e=>{e.preventDefault();if(!form.name.trim())return;const prepared={...form,name:String(form.name||"").toUpperCase(),code:form.code||generateCustomerCode()};const isEdit=editing!=="new";const ok=await showActionConfirm(isEdit?"Confirm Customer Update":"Confirm Customer Save",isEdit?`Update customer "${prepared.name}"?`:`Save customer "${prepared.name}"?`,isEdit?"Yes":"Yes");if(!ok)return;let next;if(editing==="new") next=[...customers,{...prepared,id:uid(),visits:0,spend:0}];else next=customers.map(c=>c.id===editing?{...c,...prepared}:c);try{await save("customers",next);setCustomers(next);try{const supplierRows=await centralRelationalRead("suppliers");if(Array.isArray(supplierRows)){cacheSet("suppliers",supplierRows);setSuppliers?.(supplierRows)}}catch(syncError){console.warn("Supplier role refresh failed",syncError?.message||syncError)}setEditing(null);await showActionMessage(isEdit?"Customer Updated":"Customer Saved",`Customer ${isEdit?"updated":"saved"} successfully and synchronized with database.`)}catch(e){setNotice?.("Customer could not be saved because the database could not complete the request.")} };
 const remove=async id=>{if(id==null)return;const target=customers.find(c=>c.id===id);if(!target)return;try{const r=await centralCustomersRequest("delete",{outlet_id:activeOutletId(),id:target.dbId||target.id,code:target.code||""});const archived=Boolean(r?.archived);const next=archived?customers.map(c=>c.id===id?{...c,archived:true,enabled:false}:c):customers.filter(c=>c.id!==id);setCustomers(next);cacheSetJSON("customers",JSON.stringify(next));setEditing(null);setSelectedCustomerId(null);setDeleteTarget(null);await showActionMessage("Customer Deleted",archived?`${target.name} has sales or documents, so the record is kept for history (old receipts and reports still show the name) and removed from the customer list.`:"Customer deleted successfully and synchronized with database.")}catch(e){await showActionMessage("Customer Delete Failed",professionalDatabaseError(e))}};
 const requestDelete=id=>{if(id==null)return;const target=customers.find(c=>c.id===id);if(target)setDeleteTarget(target)};
 const exportCsv=()=>{const head=["Code","Name","Tax Number","Street Name","Building Number","Additional Street Name","Plot Identification","District","Postcode","City","State / Province","Country","Phone","Email","Vehicle Number","Car Brand","Customer","Supplier","Active","Discount (%)","Due Date Period (days)","Loyalty Card"];const body=rows.map(c=>[c.code||"",c.name,c.taxNumber||"",c.streetName||"",c.buildingNumber||"",c.additionalStreetName||"",c.plotIdentification||"",c.district||"",c.postalCode||"",c.city||"",c.state||"",c.country||"",c.phone||"",c.email||"",c.vehicleNumber||"",c.carBrand||"",c.isCustomer!==false?"Yes":"No",c.isSupplier?"Yes":"No",c.enabled!==false?"Yes":"No",Number(c.discount||0).toFixed(2),Number(c.dueDatePeriod||0),c.loyaltyCard||""]);saveExcelTable("sp-manager-customers",head,body,{sheet:"Customers",text:[0,2,3,4,5,6,7,8,9,10,11,12,13,14,15,21],money:[]}).catch(e=>window.alert("Export failed: "+(e?.message||e)))};
 return <section className="customer-master">
  <div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Customers"><DrTool icon="refresh" label="Refresh" onClick={async()=>{try{const r=await centralCustomersRequest("list",{outlet_id:activeOutletId()});const latest=Array.isArray(r?.customers)?r.customers.map(centralCustomerToApp).filter(Boolean):[];if(Array.isArray(latest)){cacheSetJSON("customers",JSON.stringify(latest));setCustomers(latest);if(selectedCustomerId&&!latest.some(c=>String(c.id)===String(selectedCustomerId)))setSelectedCustomerId(null);setNotice?.("Customers refreshed from database.");}}catch(e){const fallback=load("customers",customers);setCustomers(fallback);setNotice?.("Customers could not be refreshed because the database could not complete the request.");}setEditing(null);setForm({...empty});setTab("General")}}/><DrTool icon="add" label="Add" onClick={openNew}/><DrTool icon="edit" label="Edit" disabled={!selectedCustomerId} onClick={()=>selectedCustomerId&&openEdit(customers.find(c=>c.id===selectedCustomerId))}/><DrTool icon="delete" label="Delete" danger title={selectedCustomerId?"Delete the selected customer":"Select a customer in the list first"} disabled={!selectedCustomerId} onClick={()=>selectedCustomerId&&requestDelete(selectedCustomerId)}/><DrTool icon="export" label="Export" title="Export to Excel" onClick={exportCsv}/><DrTool icon="print" label="Print" onClick={()=>printListReport({title:"Customers",columns:[{label:"Code"},{label:"Name"},{label:"Phone"},{label:"Email"},{label:"Vehicle No."}],rows:rows.map(c=>[c.code||"",c.name||"",c.phone&&c.phone!=="-"?c.phone:"",c.email&&c.email!=="-"?c.email:"",c.vehicleNumber&&c.vehicleNumber!=="-"?c.vehicleNumber:""])})}/><DrTool icon="qr" label="QR Register" onClick={openRegisterQr}/></div>
  {registerQr&&<div className="ar-modal-backdrop" onMouseDown={()=>setRegisterQr(null)}><div className="ar-modal customer-qr-modal" onMouseDown={e=>e.stopPropagation()}><div className="ar-modal-head"><div><h3>QR Register</h3></div><button type="button" aria-label="Close" onClick={()=>setRegisterQr(null)}>×</button></div><div className="customer-qr-body"><div className="customer-qr-code" dangerouslySetInnerHTML={{__html:registerQr.svg}}/><p>Customers scan this code to register at this outlet.</p><input readOnly aria-label="Registration link" value={registerQr.url} onFocus={e=>e.target.select()}/></div><div className="customer-qr-foot"><button type="button" className="secondary" onClick={()=>navigator.clipboard?.writeText(registerQr.url)}>Copy link</button><button type="button" onClick={printRegisterQr}>Print QR</button></div></div></div>}
  <div className="customer-workspace">
   <div className="customer-list-panel"><div className="customer-list-head"><div><b>{rows.length} record(s)</b><small>Customers & suppliers</small></div><select value={kind} onChange={e=>setKind(e.target.value)}><option>All</option><option>Customers</option><option>Suppliers</option></select></div><div className="customer-search"><select><option>Name</option><option>Code</option><option>Phone</option><option>Email</option></select><ListSearch value={search} onChange={v=>(e=>setSearch(e.target.value))({target:{value:v}})} placeholder={"Search customers & suppliers..."}/></div><div className="customer-table-wrap"><table className="customer-table"><thead><tr><th>Code</th><th>Name</th><th>Car Brand</th><th>Phone</th><th>Email</th><th className="customer-visits-col">Total Visits</th><th>Status</th></tr></thead><tbody>{<PagedRows items={rows}>{c=><tr key={c.id} className={selectedCustomerId===c.id?"selected": ""} onClick={()=>selectCustomer(c)} onDoubleClick={()=>openEdit(c)}><td>{c.code||"—"}</td><td><b>{c.name}</b><small>{c.isSupplier?"Customer · Supplier":"Customer"}</small></td><td>{c.carBrand||"(none)"}</td><td>{c.phone||"(none)"}</td><td>{c.email||"(none)"}</td><td className="customer-visits-col">{c.totalVisits||0}</td><td><span className={c.enabled===false?"status off":"status"}>{c.enabled===false?"Inactive":"Active"}</span></td></tr>}</PagedRows>}</tbody></table>{!rows.length&&<div className="customer-empty">No customers found.</div>}</div></div>
   <div className="customer-summary"><div className="customer-summary-head"><div><span className="eyebrow">CUSTOMER</span><h3>{selectedCustomerId?customers.find(c=>c.id===selectedCustomerId)?.name||"Customer": "Customer details"}</h3></div><div className="customer-summary-actions">{selectedCustomerId&&<button type="button" className="customer-summary-delete" onClick={()=>requestDelete(selectedCustomerId)}>Delete</button>}<button onClick={openNew}>＋ New</button></div></div>{selectedCustomerId?<><div className="customer-profile"><div><b>{customers.find(c=>c.id===selectedCustomerId)?.name}</b><small>{customers.find(c=>c.id===selectedCustomerId)?.email||"No email address"}</small></div></div><div className="customer-stats"><div><b>{visitDetails?.total_visits??customers.find(c=>c.id===selectedCustomerId)?.totalVisits??0}</b><small>Total Visits</small></div><div><b>{showDate(String(visitDetails?.last_visit_at??customers.find(c=>c.id===selectedCustomerId)?.lastVisitAt??"").slice(0,10))||"—"}</b><small>Last Visit</small></div><div><b>{money(customers.find(c=>c.id===selectedCustomerId)?.spend||0)}</b><small>Total spend</small></div><div><b>{customers.find(c=>c.id===selectedCustomerId)?.loyaltyCard||"—"}</b><small>Loyalty card</small></div><div><b>{Number(customers.find(c=>c.id===selectedCustomerId)?.loyaltyPoints??0)}</b><small>Loyalty points</small></div></div><button className="customer-edit-main" onClick={()=>openEdit(customers.find(c=>c.id===selectedCustomerId))}>Edit customer</button>{(()=>{const c=customers.find(x=>x.id===selectedCustomerId);if(!c)return null;const address=[c.streetName,c.buildingNumber,c.city,c.state,c.postalCode].filter(Boolean).join(", ");const vehicles=visitDetails?.vehicles||(c.vehicleNumber?[{plate:c.vehicleNumber,brand:c.carBrand||"",model:""}]:[]);return <div className="customer-visit-info"><section><h4>Customer information</h4><dl><dt>Code</dt><dd>{c.code||"—"}</dd><dt>Phone</dt><dd>{c.phone||"—"}</dd><dt>Email</dt><dd>{c.email||"—"}</dd><dt>Address</dt><dd>{address||"—"}</dd></dl></section><section><h4>Vehicles <span>({vehicles.length})</span></h4>{vehicles.length?<ul>{vehicles.map(v=><li key={v.plate}><b>{v.plate}</b>{[v.brand,v.model].filter(Boolean).join(" ")&&<small>{[v.brand,v.model].filter(Boolean).join(" ")}</small>}</li>)}</ul>:<p>No vehicles recorded.</p>}</section>{visitDetails&&Array.isArray(visitDetails.history)&&<section><h4>Visit history <span>({visitDetails.total_visits})</span></h4>{visitDetails.history.length?<ul>{visitDetails.history.map(s=><li key={s.id}><b>{s.sale_no}</b><small>{showDate(s.sale_date)}{s.outlet_name?" · "+s.outlet_name:""}</small><em>{money(s.total)}</em></li>)}</ul>:<p>No completed visits yet.</p>}</section>}{visitDetails?.registrations?.length>0&&<section><h4>QR registrations</h4><ul>{visitDetails.registrations.map((n,i)=><li key={i}><small>{showDate(n.created_at)}</small><span>{n.note_text}</span></li>)}</ul></section>}</div>})()}</>:<div className="customer-placeholder">Select a customer from the list or click <b>+ New</b> to create a customer.</div>}</div>
  </div>
  {editing&&<div className="customer-modal-backdrop" onMouseDown={()=>setEditing(null)}><form className="customer-modal" onSubmit={saveCustomer} onMouseDown={e=>e.stopPropagation()}><div className="customer-modal-head"><div><span className="eyebrow">CUSTOMER MASTER</span><h3>{editing==="new"?"New customer / supplier":"Edit customer / supplier"}</h3></div><button type="button" onClick={()=>setEditing(null)}>×</button></div><div className="customer-tabs">{["General","Discounts","Loyalty cards","Payment terms"].map(t=><button type="button" className={tab===t?"active":""} onClick={()=>setTab(t)} key={t}>{t}</button>)}</div><div className="customer-form-body">
   {tab==="General"&&<><div className="customer-form-section"><h4>General information</h4><div className="customer-form-grid"><label>Name*<input value={form.name} onChange={update("name")} autoFocus/></label><label>Code<input value={form.code} onChange={update("code")} readOnly/></label><label>Tax number<input value={form.taxNumber} onChange={update("taxNumber")}/></label><label>Country<select value={form.country} onChange={update("country")}><option>Malaysia</option><option>Singapore</option><option>Indonesia</option><option>Thailand</option><option>Other</option></select></label></div></div><div className="customer-form-section"><h4>Address</h4><div className="customer-form-grid"><label>Street name<input value={form.streetName} onChange={update("streetName")}/></label><label>Building number<input value={form.buildingNumber} onChange={update("buildingNumber")}/></label><label>Additional street name<input value={form.additionalStreetName} onChange={update("additionalStreetName")}/></label><label>Plot identification<input value={form.plotIdentification} onChange={update("plotIdentification")}/></label><label>District<input value={form.district} onChange={update("district")}/></label><label>Postcode<input value={form.postalCode} onChange={update("postalCode")}/></label><label>City<input value={form.city} onChange={update("city")}/></label><label>State / Province<input value={form.state} onChange={update("state")}/></label></div></div><div className="customer-form-section"><h4>Contact & status</h4><div className="customer-form-grid"><label>Phone number<input value={form.phone} onChange={update("phone")}/></label><label>Email<input type="email" value={form.email} onChange={update("email")}/></label><label>Vehicle Number<input value={form.vehicleNumber||""} onChange={update("vehicleNumber")} placeholder="e.g. VXX 1234"/></label><label>Car Brand<input list="customer-car-brands" maxLength={100} value={form.carBrand||""} onChange={update("carBrand")} placeholder="e.g. PERODUA"/><datalist id="customer-car-brands">{["PERODUA","PROTON","TOYOTA","HONDA","NISSAN","MAZDA","MITSUBISHI","HYUNDAI","KIA","BMW","MERCEDES-BENZ","VOLKSWAGEN","AUDI","LEXUS","SUBARU","SUZUKI","ISUZU","FORD","TESLA","BYD","CHERY"].map(b=><option key={b} value={b}/>)}</datalist></label></div><div className="customer-checks"><label><input type="checkbox" checked={!!form.enabled} onChange={update("enabled")}/> Active</label><label><input type="checkbox" checked={form.isCustomer!==false} onChange={update("isCustomer")}/> Customer</label><label><input type="checkbox" checked={!!form.isSupplier} onChange={update("isSupplier")}/> Supplier</label><label><input type="checkbox" checked={!!form.taxExempt} onChange={update("taxExempt")}/> Tax exempt</label></div></div></>}
   {tab==="Discounts"&&<div className="customer-form-section"><h4>Customer discount</h4><div className="customer-form-grid"><label>Discount (%)<input type="number" min="0" max="100" value={form.discount} onChange={update("discount")}/></label></div></div>}
   {tab==="Loyalty cards"&&<div className="customer-form-section"><h4>Loyalty cards</h4><div className="customer-form-grid"><label>Card number<input value={form.loyaltyCard} onChange={update("loyaltyCard")} placeholder="Scan or enter card number"/></label></div></div>}
   {tab==="Payment terms"&&<div className="customer-form-section"><h4>Payment terms</h4><div className="customer-form-grid"><label>Due date period (days)<input type="number" min="0" value={form.dueDatePeriod} onChange={update("dueDatePeriod")}/></label></div></div>}
  </div><div className="customer-modal-foot"><button type="button" className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button type="submit">Save customer</button></div></form></div>}
  {deleteTarget&&<div className="customer-delete-backdrop" onMouseDown={()=>setDeleteTarget(null)}><div className="customer-delete-modal" onMouseDown={e=>e.stopPropagation()}><div className="customer-delete-icon">⌫</div><div className="customer-delete-content"><h3>Delete customer?</h3><p>Are you sure you want to delete <b>{deleteTarget.name}</b>?</p><small>This action cannot be undone.</small></div><div className="customer-delete-actions"><button type="button" className="delete-no" onClick={()=>setDeleteTarget(null)}>No</button><button type="button" className="delete-yes" onClick={()=>remove(deleteTarget.id)}>Yes</button></div></div></div>}
 </section>
}

function Purchases({products,suppliers,receivePurchase,purchases,setPurchases,setNotice,paymentTypes,activeUser,setProducts,setPage,initialId,company={}}){
 const empty={supplierId:"",number:"",externalDocument:"",date:localDate(),dueDate:localDate(),stockDate:localDate()+"T"+new Date().toLocaleTimeString("en-GB",{timeZone:"Asia/Kuala_Lumpur",hour:"2-digit",minute:"2-digit"}),paid:true,items:[],discount:0,discountType:"percent",paymentType:"Cash",paymentAmount:0,internalNote:"",note:""};
 const [view,setView]=useState("list");
 const [editing,setEditing]=useState(null);
 const [form,setForm]=useState(empty);
 const [tab,setTab]=useState("Document items");
 const [search,setSearch]=useState("");
 const [supplierFilter,setSupplierFilter]=useState("All suppliers");
 const [paidFilter,setPaidFilter]=useState("All transactions");
 const [selected,setSelected]=useState(null);
 const filteredPurchases=purchases.filter(x=>{
   const supplier=suppliers.find(s=>s.id===x.supplierId)?.name||"";
   const a=supplierFilter==="All suppliers"||supplier===supplierFilter;
   const b=paidFilter==="All transactions"||(paidFilter==="Paid"?x.paid!==false:x.paid===false);
   return a&&b;
 }).slice().reverse();
 const openNew=()=>{setForm({...empty,items:[]});setTab("Document items");setEditing("new");setView("editor")};
 const openEdit=p=>{setForm({...empty,...p,items:(p.items||[]).map(i=>({...i})),paymentAmount:Number(p.paymentAmount||p.total||0)});setTab("Document items");setEditing(p.id);setView("editor")};const openedFor=React.useRef("");useEffect(()=>{if(!initialId||openedFor.current===initialId)return;if(initialId==="new"){openedFor.current="new";openNew()}else{const match=purchases.find(p=>String(p.dbId||p.id)===String(initialId));if(match){openedFor.current=initialId;openEdit(match)}}},[initialId,purchases.length]);
 const addItem=p=>setForm(f=>{const found=f.items.find(i=>i.productId===p.id);return {...f,items:found?f.items.map(i=>i.productId===p.id?{...i,qty:Number(i.qty||0)+1}:i):[...f.items,{productId:p.id,productCode:p.code||"",productName:p.name||"",qty:1,cost:Number(p.lastPurchasePrice??p.cost??0),taxRate:Number(p.taxRate||0),discount:0}]}});
 const updateItem=(id,key,val)=>setForm(f=>({...f,items:f.items.map(i=>i.productId===id?{...i,[key]:val}:i)}));
 const removeItem=id=>setForm(f=>({...f,items:f.items.filter(i=>i.productId!==id)}));
 const subtotal=form.items.reduce((sum,i)=>sum+Number(i.qty||0)*Number(i.cost||0),0);
 const discount=form.discountType==="percent"?subtotal*Number(form.discount||0)/100:Number(form.discount||0);
 const taxable=Math.max(0,subtotal-discount);
 const tax=form.items.reduce((sum,i)=>sum+Math.max(0,Number(i.qty||0)*Number(i.cost||0)-discount*(Number(i.qty||0)*Number(i.cost||0)/(subtotal||1)))*Number(i.taxRate||0)/100,0);
 const total=Math.max(0,taxable+tax);
 const savePurchase=async()=>{
   if(!form.items.length){await showActionMessage("Purchase not saved","Add at least one product to this purchase.");return;}
   if(!form.supplierId){await showActionMessage("Purchase not saved","Please select a supplier.");return;}
   const supplier=suppliers.find(s=>String(s.id)===String(form.supplierId));
   if(!supplier){setNotice("Please select a valid supplier.");return;}
   let no=form.number.trim();if(!no||/^(auto generated|auto-generated|automatic|auto)$/i.test(no)){do{no="PUR-"+String(Math.floor(Math.random()*100000000)).padStart(8,"0")}while(purchases.some(x=>String(x.no||x.number||"")===no));}
   const preparedItems=form.items.map(i=>{const p=products.find(x=>String(x.id)===String(i.productId));return {...i,productCode:i.productCode||p?.code||"",productName:i.productName||p?.name||""};});
   const doc={...form,id:form.id||uid(),no,number:no,date:form.date,stockDate:form.stockDate||new Date().toISOString(),total,subtotal,discount,tax,paid:Boolean(form.paid),paymentAmount:Number(form.paymentAmount||0),status:"Received",createdBy:activeUser?.id||activeUser?.username||"",dateUpdated:new Date().toISOString(),supplierDbId:supplier.dbId||null,supplier:{id:supplier.id,dbId:supplier.dbId||null,code:supplier.code||"",name:supplier.name||"",phone:supplier.phone||"",email:supplier.email||""},items:preparedItems};
   const existing=purchases.find(x=>x.id===doc.id);
   const confirmed=await showActionConfirm(existing?"Confirm Purchase Update":"Confirm Purchase Save",existing?`Update purchase "${doc.no}"?`:`Save purchase "${doc.no}"?`,existing?"Yes":"Yes");
   if(!confirmed)return;
   setNotice("");
   const latestPurchases=async()=>{const rows=await centralRelationalRead("purchases");if(!Array.isArray(rows))throw new Error("The current purchases could not be read from the database, so nothing was saved. Please try again.");return rows};
   try{
     if(existing){
       const latest=await latestPurchases();
       const next=latest.some(x=>x.id===doc.id)?latest.map(x=>x.id===doc.id?doc:x):[...latest,doc];
       const syncResult=await centralRelationalSync("purchases",next);
       const normalized=applyServerPurchaseNumbers(next,syncResult);
       cacheSet("purchases",normalized);setPurchases(normalized);
       const freshPurchases=await centralRelationalRead("purchases");if(Array.isArray(freshPurchases)){cacheSet("purchases",freshPurchases);setPurchases(freshPurchases);}
       await showActionMessage("Purchase Updated",`Purchase ${doc.no} updated successfully and synchronized with database.`);
     } else {
       const latest=await latestPurchases();
       const next=[...latest.filter(x=>x.id!==doc.id),doc];
       const syncResult=await centralRelationalSync("purchases",next);
       const normalized=applyServerPurchaseNumbers(next,syncResult);
       cacheSet("purchases",normalized);setPurchases(normalized);
       const purchaseProducts=await centralProductsRequest("list",{outlet_id:activeOutletId()});const remoteProducts=(purchaseProducts.products||[]).map(centralProductToApp).filter(Boolean);if(remoteProducts.length){cacheSet("products",remoteProducts);setProducts?.(remoteProducts);}
       
       const freshPurchases=await centralRelationalRead("purchases");if(Array.isArray(freshPurchases)){cacheSet("purchases",freshPurchases);setPurchases(freshPurchases);}
       await showActionMessage("Purchase Saved",`Purchase ${doc.no} saved successfully, stock updated, and synchronized with database.`);
     }
     setEditing(null);setView("list");setPage?.("Documents");
   }catch(e){await showActionMessage(existing?"Purchase Update Failed":"Purchase Save Failed",professionalDatabaseError(e));}
 };
 const printGoodsReceipt=(p,autoPrint)=>{const w=window.open("","_blank","width=900,height=760");if(!w){window.alert("Please allow pop-ups for SP-Manager printing.");return}const supplier=suppliers.find(x=>String(x.id)===String(p.supplierId)||String(x.dbId||"")===String(p.supplierId))||null;const items=(p.items||[]).map(i=>{const pr=products.find(x=>x.id===i.productId);return{...i,name:pr?.name||i.productName||i.name||"",unit:pr?.unit||i.unit||""}});const doc={...p,no:p.no||p.number||"",items,total:p.total??undefined};w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Goods receipt ${escapeHtml(doc.no)}</title><style>${goodsReceiptCss}</style></head><body>${buildGoodsReceiptHtml(doc,supplier,company)}</body></html>`);w.document.close();if(autoPrint)spAutoPrint(w,180)};
 const printPurchase=p=>downloadReportPDF("Purchase-"+(p.no||p.number||p.id),["Qty","Product","Cost","Total"],(p.items||[]).map(i=>{const pr=products.find(x=>x.id===i.productId);return [i.qty,pr?.name||i.productName||"",money(i.cost||0),money(Number(i.qty||0)*Number(i.cost||0))]}));
 if(view==="editor") return <section className="purchase-modern purchase-editor-page dr">
   <div className="dr-toolbar pe-toolbar" role="toolbar" aria-label="Purchase"><button type="button" className="pe-back" onClick={()=>{setPage?.("Documents");setView("list");setEditing(null)}}>← Documents</button><h2>{editing==="new"?"New purchase":"Edit purchase"}</h2><span className="pe-grow"/><button type="button" className="dr-tool pe-save" onClick={savePurchase}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v15H5zM8 3v5h8V3M8 21v-7h8v7"/></svg><span>Save</span></button><button type="button" className="dr-tool" onClick={()=>printGoodsReceipt({...form,total,tax},false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6zM14 2v6h6M11 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM13.2 15.2 16 18"/></svg><span>Print preview</span></button><button type="button" className="dr-tool" onClick={()=>printGoodsReceipt({...form,total,tax},true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h4"/></svg><span>Save as PDF</span></button></div>
   <div className="purchase-document-head"><div className="purchase-meta-grid"><label>Number<input value={form.number} placeholder="Auto generated" onChange={e=>setForm({...form,number:e.target.value})}/></label><label>External document<input value={form.externalDocument} onChange={e=>setForm({...form,externalDocument:e.target.value})}/></label><label>Date<DateInput value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><label>Due date<DateInput value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/></label><label>Supplier<select value={form.supplierId} onChange={e=>setForm({...form,supplierId:e.target.value})}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name||s.code||s.phone||"Supplier "+(s.dbId||s.id)}</option>)}</select></label><label>Stock date<DateInput type="datetime-local" value={form.stockDate} onChange={e=>setForm({...form,stockDate:e.target.value})}/></label></div><label className="purchase-paid"><input type="checkbox" checked={!!form.paid} onChange={e=>setForm({...form,paid:e.target.checked})}/> Paid</label></div>
   <div className="purchase-tabs">{["Document items","Payments"].map(t=><button className={tab===t?"active":""} onClick={()=>setTab(t)} key={t}>{t}</button>)}</div>
   {tab==="Document items"?<div className="purchase-builder"><div className="purchase-product-picker"><h3>Products</h3><DocumentProductPicker products={products} onPick={addItem} priceOf={p=>p.lastPurchasePrice??p.cost??0}/></div><div className="purchase-items-panel"><div className="panel-title"><div><h3>Document items</h3><small>{form.items.length} item(s)</small></div></div><div className="purchase-items-table"><table><thead><tr><th>Code</th><th>Name</th><th>Unit</th><th>Quantity</th><th>Cost price</th><th>Tax %</th><th>Discount</th><th>Total</th><th></th></tr></thead><tbody>{form.items.map(i=>{const p=products.find(x=>x.id===i.productId);return <tr key={i.productId}><td>{p?.code||"-"}</td><td><b>{p?.name||i.productName||"Product"}</b></td><td>{p?.unit||"pcs"}</td><td><input className="table-input" type="number" min="0.001" step="0.001" value={i.qty} onChange={e=>updateItem(i.productId,"qty",e.target.value)}/></td><td><input className="table-input" type="number" min="0" step="0.01" value={i.cost} onChange={e=>updateItem(i.productId,"cost",e.target.value)}/></td><td><input className="table-input short" type="number" min="0" step="0.01" value={i.taxRate||0} onChange={e=>updateItem(i.productId,"taxRate",e.target.value)}/></td><td><input className="table-input short" type="number" min="0" step="0.01" value={i.discount||0} onChange={e=>updateItem(i.productId,"discount",e.target.value)}/></td><td>{money(Number(i.qty||0)*Number(i.cost||0))}</td><td><button className="smallbtn" onClick={()=>removeItem(i.productId)}>Delete</button></td></tr>})}</tbody></table>{!form.items.length&&<div className="purchase-empty">No items yet.</div>}</div><div className="purchase-summary"><div className="purchase-discount"><select value={form.discountType} onChange={e=>setForm({...form,discountType:e.target.value})}><option value="percent">Discount percent</option><option value="fixed">Discount amount</option></select><input type="number" min="0" step="0.01" value={form.discount} onChange={e=>setForm({...form,discount:e.target.value})}/></div><div><span>Total before tax</span><b>{money(subtotal)}</b></div><div><span>Tax</span><b>{money(tax)}</b></div><div className="grand"><span>Total</span><b>{money(total)}</b></div></div><div className="purchase-notes"><label>Internal note<textarea value={form.internalNote} onChange={e=>setForm({...form,internalNote:e.target.value})}/></label><label>Note<textarea value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label></div></div></div>
   :<div className="purchase-payments"><div className="payment-card"><h3>Payments</h3><label>Payment type<select value={form.paymentType} onChange={e=>setForm({...form,paymentType:e.target.value})}>{paymentTypes.filter(x=>x.enabled).sort((a,b)=>a.position-b.position).map(x=><option key={x.id}>{x.name}</option>)}</select></label><label>Amount<input type="number" min="0" step="0.01" value={form.paymentAmount} onChange={e=>setForm({...form,paymentAmount:e.target.value})}/></label><div className="payment-total"><span>Document total</span><b>{money(total)}</b></div></div></div>}
 </section>;
 return <section className="purchase-modern"><div className="purchase-toolbar"><div><div className="eyebrow">DOCUMENTS</div><h2>Documents</h2><p>Purchase documents, goods received, supplier records and stock movements.</p></div><div className="purchase-actions"><button onClick={async()=>{const latest=await centralStateRefresh("purchases",load("purchases",purchases));setPurchases(Array.isArray(latest)?latest:purchases);if(selected&&!latest.some(x=>x.id===selected.id))setSelected(null)}}><span>Refresh</span></button><button onClick={openNew}><span>Add</span></button><button disabled={!selected} onClick={()=>selected&&openEdit(selected)}><span>Edit</span></button><button disabled={!selected} onClick={async()=>{if(!selected)return;const ok=await showActionConfirm("Confirm Purchase Delete",`Delete purchase "${selected.no||selected.number||selected.id}"?`,"Yes");if(!ok)return;setNotice("");let n;try{const latest=await centralRelationalRead("purchases");if(!Array.isArray(latest))throw new Error("The current purchases could not be read from the database, so nothing was deleted.");n=latest.filter(x=>String(x.dbId||x.id)!==String(selected.dbId||selected.id));await save("purchases",n);setPurchases(n);setSelected(null);await showActionMessage("Purchase Deleted",`Purchase was deleted successfully and synchronized with database.`)}catch(e){await showActionMessage("Purchase Delete Failed",professionalDatabaseError(e))}}}><span>Delete</span></button><button disabled={!selected} onClick={()=>selected&&printPurchase(selected)}><span>Print</span></button></div></div><div className="purchase-filterbar"><select value={supplierFilter} onChange={e=>setSupplierFilter(e.target.value)}><option>All suppliers</option>{suppliers.map(s=><option key={s.id}>{s.name}</option>)}</select><select value={paidFilter} onChange={e=>setPaidFilter(e.target.value)}><option>All transactions</option><option>Paid</option><option>Unpaid</option></select><ListSearch value={search} onChange={v=>(e=>setSearch(e.target.value))({target:{value:v}})} placeholder={"Search document, supplier or product..."}/></div><div className="purchase-list-card"><div className="purchase-list-head"><b>Documents ({filteredPurchases.length})</b><span>Goods received are posted to Inventory automatically.</span></div><div className="purchase-table-wrap"><table><thead><tr><th></th><th>Number</th><th>External document</th><th>Document type</th><th>Paid</th><th>Supplier</th><th>Date</th><th>Stock date</th><th>Discount</th><th>Tax</th><th>Total</th><th>Internal note</th></tr></thead><tbody>{<PagedRows items={filteredPurchases.filter(x=>!search||[x.no,x.number,x.externalDocument,suppliers.find(s=>s.id===x.supplierId)?.name,...(x.items||[]).map(i=>products.find(p=>p.id===i.productId)?.name)].join(" ").toLowerCase().includes(search.toLowerCase()))}>{x=><tr key={x.id} className={selected?.id===x.id?"selected":""} onClick={()=>setSelected(x)} onDoubleClick={()=>openEdit(x)}><td><input type="checkbox" checked={selected?.id===x.id} readOnly/></td><td><b>{x.no||x.number}</b></td><td>{x.externalDocument||"—"}</td><td>Purchase</td><td>{x.paid!==false?"Yes":"No"}</td><td>{suppliers.find(s=>s.id===x.supplierId)?.name||"—"}</td><td>{x.date?new Date(x.date).toLocaleDateString("en-GB"):"—"}</td><td>{x.stockDate?new Date(x.stockDate).toLocaleString("en-GB"):"—"}</td><td>{money(x.discount)}</td><td>{money(x.tax)}</td><td><b>{money(x.total)}</b></td><td>{x.internalNote||"—"}</td></tr>}</PagedRows>}</tbody></table>{!filteredPurchases.length&&<div className="purchase-empty">No documents found.</div>}</div></div><div className="purchase-item-card"><div className="purchase-list-head"><b>Document items ({selected?.items?.length||0})</b><span>{selected?selected.no:"Select a purchase document"}</span></div>{selected?<table><thead><tr><th>ID</th><th>Code</th><th>Name</th><th>Unit of measure</th><th>Quantity</th><th>Cost price</th><th>Tax</th><th>Price</th><th>Total before discount</th><th>Discount</th><th>Total</th></tr></thead><tbody>{(selected.items||[]).map((i,n)=>{const p=products.find(x=>x.id===i.productId);const line=Number(i.qty||0)*Number(i.cost||0);return <tr key={i.productId||n}><td>{n+1}</td><td>{p?.code||"-"}</td><td>{p?.name||i.productName||"-"}</td><td>{p?.unit||"pcs"}</td><td>{i.qty}</td><td>{money(i.cost)}</td><td>{money(i.taxRate||0)}%</td><td>{money(i.cost)}</td><td>{money(line)}</td><td>{money(i.discount||0)}</td><td>{money(line)}</td></tr>})}</tbody></table>:<div className="purchase-empty">Select a document to view its items.</div>}</div></section>
}

function PaymentTypes({paymentTypes,setPaymentTypes,onRefresh}){const [listQ,setListQ]=useState("");
 const[editing,setEditing]=useState(null);
 const[form,setForm]=useState(null);
 const ordered=[...paymentTypes].sort((a,b)=>a.position-b.position);
 useEffect(()=>{onRefresh?.({silent:true})},[]);
 const openNew=()=>{setForm({name:"",code:"",position:(ordered.length?Math.max(...ordered.map(x=>x.position)):0)+1,enabled:true,quickPayment:true,customerRequired:false,changeAllowed:true,markPaid:true,printReceipt:true,shortcutKey:"",openCashDrawer:false,customerDisplayImage:"",imageLoading:false});setEditing("new")};
 const openEdit=x=>{setForm({...x,customerDisplayImage:"",imageLoading:true});setEditing(x.id)};
 useEffect(()=>{const id=Number(form?.id||0);if(!id||editing==="new")return;let alive=true;centralPaymentTypesRequest("image",{outlet_id:activeOutletId(),id,read:true}).then(r=>{if(alive)setForm(current=>current&&Number(current.id)===id?{...current,customerDisplayImage:String(r?.imageData||""),imageLoading:false}:current)}).catch(()=>{if(alive)setForm(current=>current&&Number(current.id)===id?{...current,customerDisplayImage:"",imageLoading:false}:current)});return()=>{alive=false}},[form?.id,editing]);
 const updateDisplayImage=async(file)=>{if(!file||!form?.id)return;if(!["image/png","image/jpeg","image/webp"].includes(String(file.type).toLowerCase())){await showActionMessage("Image Not Supported","Choose a PNG, JPG or WebP image.");return}if(file.size>6*1024*1024){await showActionMessage("Image Too Large","The maximum image size is 6 MB.");return}const reader=new FileReader();reader.onload=async()=>{try{const r=await centralPaymentTypesRequest("image",{outlet_id:activeOutletId(),id:Number(form.id),image_data:String(reader.result||"")});setForm(current=>current&&Number(current.id)===Number(form.id)?{...current,customerDisplayImage:String(r?.imageData||"")}:current);setPaymentTypes(current=>current.map(x=>Number(x.id)===Number(form.id)?{...x,hasCustomerDisplayImage:!!r?.imageData}:x));await showActionMessage("Display Image Saved","The Customer Display image was saved to this payment type.")}catch(e){await showActionMessage("Image Upload Failed",professionalDatabaseError(e))}};reader.onerror=()=>showActionMessage("Image Upload Failed","The selected image could not be read.");reader.readAsDataURL(file)};
 const removeDisplayImage=async()=>{if(!form?.id)return;try{await centralPaymentTypesRequest("image",{outlet_id:activeOutletId(),id:Number(form.id),remove:true});setForm(current=>current&&Number(current.id)===Number(form.id)?{...current,customerDisplayImage:""}:current);setPaymentTypes(current=>current.map(x=>Number(x.id)===Number(form.id)?{...x,hasCustomerDisplayImage:false}:x));await showActionMessage("Display Image Removed","This payment type no longer has a Customer Display image.")}catch(e){await showActionMessage("Image Removal Failed",professionalDatabaseError(e))}};
 const saveForm=async e=>{e.preventDefault();if(!form.name.trim())return;const isEdit=editing!=="new";const clean={...form,name:form.name.trim(),position:Math.max(1,Number(form.position||1))};const ok=await showActionConfirm(isEdit?"Confirm Payment Type Update":"Confirm Payment Type Save",isEdit?`Update payment type "${clean.name}"?`:`Save payment type "${clean.name}"?`,"Yes");if(!ok)return;try{const r=await centralPaymentTypesRequest("save",{outlet_id:activeOutletId(),paymentType:{...clean,id:isEdit?Number(form.id):undefined}});const latest=Array.isArray(r?.data)?r.data:[];if(!latest.length&&!r?.paymentType)throw new Error("The database did not return the saved payment type.");const confirmed=latest.length?latest:(isEdit?paymentTypes.map(x=>String(x.id)===String(form.id)?r.paymentType:x):[...paymentTypes,r.paymentType]);cacheSet("paymentTypes",confirmed);setPaymentTypes(confirmed);setEditing(null);setForm(null);await showActionMessage(isEdit?"Payment Type Updated":"Payment Type Saved",`Payment type ${isEdit?"updated":"saved"} successfully and synchronized with database.`)}catch(e){console.warn("Payment Type save failed",e?.message||e);await showActionMessage(isEdit?"Payment Type Update Failed":"Payment Type Save Failed",professionalDatabaseError(e))}};
 const remove=async()=>{
  if(editing==="new"||!form)return;
  if(paymentTypes.length<=1)return;
  const ok=await showActionConfirm("Confirm Payment Type Delete",`Delete payment type "${form.name}"? Existing transactions may depend on it.`);
  if(!ok)return;
  try{const r=await centralPaymentTypesRequest("delete",{outlet_id:activeOutletId(),id:Number(form.id)});const confirmed=Array.isArray(r?.data)?r.data:paymentTypes.filter(x=>String(x.id)!==String(form.id));cacheSet("paymentTypes",confirmed);setPaymentTypes(confirmed);setEditing(null);setForm(null);await showActionMessage("Payment Type Deleted",r?.disabled_instead_of_deleted?"Payment type is used by existing transactions, so it was disabled instead of being removed.":"Payment type deleted successfully and synchronized with database.")}catch(e){console.warn("Payment Type delete failed",e?.message||e);await showActionMessage("Payment Type Delete Failed",professionalDatabaseError(e))}};
 return <section className="payment-types-modern">
  <div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Payment Types"><DrTool icon="refresh" label="Refresh" onClick={()=>onRefresh?.()}/><DrTool icon="add" label="New payment type" onClick={openNew}/><DrTool icon="edit" label="Edit" disabled={!form} onClick={()=>form&&openEdit(form)}/><DrTool icon="delete" label="Delete" danger disabled={!form||editing==="new"} onClick={remove}/><DrTool icon="print" label="Print" onClick={()=>printListReport({title:"Payment types",columns:[{label:"Name"},{label:"Mark as paid"},{label:"Change allowed"},{label:"Customer required"},{label:"Enabled"}],rows:ordered.map(x=>[x.name||"",x.markPaid===false?"No":"Yes",x.changeAllowed===false?"No":"Yes",x.customerRequired?"Yes":"No",x.enabled===false?"No":"Yes"])})}/><DrTool icon="help" label="Help" onClick={()=>alert("Payment Types control how each payment method behaves in POS. Use Quick payment for one-click POS buttons.")}/></div>
  <div className="payment-types-layout">
   <div className="payment-types-table panel"><div className="payment-types-count"><b>{ordered.length}</b><span>payment type(s)</span></div><div className="table"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table><thead><tr><th>Name</th><th>Position</th><th>Code</th><th>Enabled</th><th>Quick payment</th><th>Customer required</th><th>Change allowed</th><th>Mark transaction as paid</th><th>Print receipt</th><th>Shortcut key</th><th>Cash drawer</th></tr></thead><tbody>{<PagedRows items={ordered} query={listQ}>{x=><tr key={x.id} className={form?.id===x.id?"selected-row":""} onClick={()=>{setForm(x);setEditing(x.id)}}><td><b>{x.name}</b></td><td>{x.position}</td><td>{x.code||"—"}</td><td>{x.enabled?"✓":"—"}</td><td>{x.quickPayment?"✓":"—"}</td><td>{x.customerRequired?"✓":"—"}</td><td>{x.changeAllowed?"✓":"—"}</td><td>{x.markPaid?"✓":"—"}</td><td>{x.printReceipt?"✓":"—"}</td><td>{x.shortcutKey?`Ctrl+${x.shortcutKey}`:"—"}</td><td>{x.openCashDrawer?"✓":"—"}</td></tr>}</PagedRows>}</tbody></table></div></div>
   <div className="payment-types-info panel"><div className="eyebrow">PAYMENT TYPE</div><h3>{form?form.name||"New payment type":"Select a payment type"}</h3>{form?<div className="payment-preview"><div><b>{form.markPaid?"Paid transaction":"Credit / Unpaid"}</b><span>{form.quickPayment?"Quick payment enabled":"Manual payment only"}</span></div><div><b>{form.changeAllowed?"Change allowed":"Change not allowed"}</b><span>{form.customerRequired?"Customer required":"Customer optional"}</span></div><div><b>{form.printReceipt?"Receipt enabled":"Receipt disabled"}</b><span>{form.openCashDrawer?"Cash drawer opens":"Cash drawer stays closed"}</span></div></div>:null}</div>
  </div>
  {editing&&form&&<div className="payment-type-modal-backdrop" onMouseDown={()=>{setEditing(null);setForm(null)}}><form className="payment-type-modal" onSubmit={saveForm} onMouseDown={e=>e.stopPropagation()}><div className="payment-type-modal-head"><div><span className="eyebrow">PAYMENT TYPE</span><h3>{editing==="new"?"New payment type":"Edit payment type"}</h3></div><button type="button" onClick={()=>{setEditing(null);setForm(null)}}>×</button></div><div className="payment-type-form"><div className="payment-type-fields"><label>Name*<input autoFocus value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Code<input value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/></label><label>Shortcut key<input maxLength="1" value={form.shortcutKey} onChange={e=>setForm({...form,shortcutKey:e.target.value.toUpperCase()})}/><small>Used as Ctrl + key in POS.</small></label><label>Position<input type="number" min="1" value={form.position} onChange={e=>setForm({...form,position:e.target.value})}/><small>Lower position appears first and becomes the default payment.</small></label></div><section className="payment-display-image"><div><b>Customer Display image</b><small>PNG, JPG or WebP · Maximum 6 MB</small></div><div className="payment-display-image-preview">{form.customerDisplayImage?<img src={form.customerDisplayImage} alt="Payment display preview"/>:<span>{form.imageLoading?"Loading image…":"No image selected"}</span>}</div><div className="payment-display-image-actions"><label className={editing==="new"?"disabled":""}>Upload / Change<input type="file" accept="image/png,image/jpeg,image/webp" disabled={editing==="new"||form.imageLoading} onChange={e=>{updateDisplayImage(e.target.files?.[0]);e.target.value=""}}/></label><button type="button" className="secondary" disabled={!form.customerDisplayImage||editing==="new"} onClick={removeDisplayImage}>Remove</button>{editing==="new"&&<small>Save this payment type before adding its image.</small>}</div></section><div className="payment-switch-grid">{[["enabled","Enabled"],["quickPayment","Quick payment"],["customerRequired","Customer required"],["printReceipt","Print receipt"],["changeAllowed","Change allowed"],["markPaid","Mark transaction as paid"],["openCashDrawer","Open cash drawer"]].map(([k,l])=><label className="payment-switch" key={k}><input type="checkbox" checked={!!form[k]} onChange={e=>setForm({...form,[k]:e.target.checked})}/><span></span>{l}</label>)}</div><div className="payment-type-help"><b>POS behaviour</b><p>Quick payment adds this method to the POS quick-payment buttons. If Mark transaction as paid is off, the sale is treated as unpaid/credit. Customer required forces a customer before completing the sale. Change allowed controls whether change can be calculated for this method.</p></div></div><div className="payment-type-modal-foot"><button type="button" className="secondary" onClick={()=>{setEditing(null);setForm(null)}}>Cancel</button><button type="submit">Save</button></div></form></div>}
 </section>
}


function ConvertQuotationDialog({doc,customerName,canUsePos,onClose,onInvoice,onPos}){
 useEffect(()=>{const onKey=e=>{if(e.key==="Escape")onClose()};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)},[onClose]);
 const deposit=Number(doc.paidAmount||0);
 const hasManualItem=(doc.items||[]).some(x=>!Number(x.productId));
 const posBlocked=!canUsePos?"You do not have access to POS.":hasManualItem?"Not available: this quotation has a manual item, and POS only sells products from the catalogue. Convert to Invoice.":"";
 const posText=deposit>0?`Open the POS payment screen. Deposit ${money(deposit)} is deducted and the customer pays ${money(Math.max(0,Number(doc.total||0)-deposit))}.`:"Open the POS payment screen and take payment. The quotation is converted when the sale completes.";
 return <div className="sp-action-dialog-backdrop" data-ui="management" role="dialog" aria-modal="true" aria-label="Convert quotation" onMouseDown={onClose}><div className="sp-action-dialog" onMouseDown={e=>e.stopPropagation()}>
  <div className="sp-action-dialog-head"><h3>Convert Quotation</h3></div>
  <div className="sp-action-dialog-body convert-dialog-body">
   <p>{doc.no}{customerName?` · ${customerName}`:""} · <b>{money(doc.total)}</b></p>
   <button type="button" className="convert-option" autoFocus onClick={onInvoice}><b>Invoice</b><span>Create an invoice now. Any deposit carries forward.</span></button>
   <button type="button" className="convert-option" disabled={!!posBlocked} onClick={onPos}><b>POS</b><span>{posBlocked||posText}</span></button>
  </div>
  <div className="sp-action-dialog-actions"><button type="button" className="sp-action-dialog-btn secondary" onClick={onClose}>Cancel</button></div>
 </div></div>;
}

function DocumentsModule({mode,products,customers,company,settings,activeUser,setPage,paymentTypes=[],initialId,backPage,onConvertToPos}){
 const[pickerWidth,setPickerWidth]=useStoredSize("sp_doc_picker_width",340,240,720);
 const returnPage=backPage||mode;const isQuotation=mode==="Quotation";
 const docCacheKey=isQuotation?"quotations":"invoices";
 const [docs,setDocs]=useState(()=>load(docCacheKey,[]));
 const [selected,setSelected]=useState(null);
 const [editing,setEditing]=useState(null);
 const [search,setSearch]=useState("");
 const [convertTarget,setConvertTarget]=useState(null);
 const empty=()=>({id:null,no:"Auto generated",documentType:mode,date:localDate(),dueDate:localDate(new Date(Date.now()+(isQuotation?30:0)*86400000)),customerId:customers.find(c=>c.enabled!==false&&c.isCustomer!==false)?.id||customers[0]?.id||"",items:[],discount:0,tax:0,note:"",status:isQuotation?"DRAFT":"ISSUED",paymentStatus:"UNPAID",paymentMethod:"",newPaymentAmount:"",newPaymentMethod:(paymentTypes.find(x=>x.enabled!==false)?.name||"Cash"),newPaymentReference:""});
 const [form,setForm]=useState(empty);
 const loadDocs=async({silent=false}={})=>{try{const r=await centralDocumentsRequest(isQuotation?"list-quotations":"list-invoices",{outlet_id:activeOutletId()});const rows=Array.isArray(r?.documents)?r.documents:[];cacheSet(docCacheKey,rows);setDocs(rows);if(selected&&!rows.some(x=>String(x.id)===String(selected.id)))setSelected(null);return true}catch(e){console.warn(`${mode} database refresh failed`,e?.message||e);if(!silent)await showActionMessage(`${mode} Refresh Failed`,professionalDatabaseError(e));return false}};
 useEffect(()=>{loadDocs({silent:true})},[mode]);useEffect(()=>{if(!initialId)return;if(initialId==="new")openNew();else{const d=docs.find(x=>String(x.id)===String(initialId));if(d)openEdit(d)}},[initialId,docs.length]);
 const openNew=()=>{setForm(empty());setEditing({new:true})};
 const openEdit=d=>{if(isQuotation&&String(d.status||"").toUpperCase()==="CONVERTED")return;setForm({...empty(),...d,items:(d.items||[]).map(x=>({...x}))});setEditing({id:d.id})};
 const customer=customers.find(c=>String(c.id)===String(form.customerId))||form.customer||null;
 const itemSubtotal=(form.items||[]).reduce((a,x)=>a+Number(x.qty||0)*Number(x.price||0),0);
 const itemDiscount=(form.items||[]).reduce((a,x)=>a+Number(x.discount||0),0);
 const itemTax=(form.items||[]).reduce((a,x)=>a+Number(x.tax||0),0);
 const subtotal=itemSubtotal;
 const total=Math.max(0,subtotal-itemDiscount-Number(form.discount||0)+itemTax+Number(form.tax||0));
 const addProduct=p=>setForm(f=>({...f,items:[...(f.items||[]),{productId:p.id,name:p.name,description:p.description||"",qty:1,price:Number(p.price||0),discount:0,tax:0,warrantyEnabled:!!p.warrantyEnabled,warrantyYears:Number(p.warrantyYears||0),warrantyUnit:warrantyUnitOf(p.warrantyUnit),maintenanceEnabled:!!p.maintenanceEnabled,maintenanceCount:Number(p.maintenanceCount||0)}]}));
 const addManualItem=()=>setForm(f=>({...f,items:[...(f.items||[]),{productId:null,name:"",description:"",qty:1,price:0,discount:0,tax:0}]}));
 const patchItem=(i,patch)=>setForm(f=>({...f,items:f.items.map((x,n)=>n===i?{...x,...patch}:x)}));
 const removeItem=i=>setForm(f=>({...f,items:f.items.filter((_,n)=>n!==i)}));
 const saveDoc=async()=>{if(!form.items?.length){await showActionMessage(`${mode} Save Failed`,"Add at least one item before saving.");return}if(form.items.some(x=>!Number(x.productId)&&!String(x.name||"").trim())){await showActionMessage(`${mode} Save Failed`,"Enter a name for every manual item.");return}if(!form.customerId){await showActionMessage(`${mode} Save Failed`,"Select a customer before saving.");return}try{const paymentAmount=Math.max(0,Number(form.newPaymentAmount||0));if(paymentAmount>total){await showActionMessage(`${mode} Save Failed`,"Deposit / payment cannot be greater than the document total.");return}const document={...form,documentType:mode,subtotal,discount:Number(form.discount||0),tax:Number(form.tax||0),total,customer,newPayment:paymentAmount>0?{amount:paymentAmount,payment:form.newPaymentMethod||"Cash",referenceNo:form.newPaymentReference||"",paidAt:new Date().toISOString()}:null};const r=await centralDocumentsRequest(isQuotation?"save-quotation":"save-invoice",{outlet_id:activeOutletId(),document});const saved=r?.document;if(!saved)throw new Error("The database did not return the saved document.");setEditing(null);setSelected(saved);await loadDocs();if(returnPage!==mode)setPage?.(returnPage);await showActionMessage(`${mode} Saved`,`${mode} ${saved.no} saved successfully.`)}catch(e){await showActionMessage(`${mode} Save Failed`,professionalDatabaseError(e))}};
 const deleteDoc=async d=>{if(!d)return;const deposit=isQuotation?Number(d.paidAmount||0):0;const ok=await showActionConfirm(`Confirm ${mode} Delete`,deposit>0?`Delete ${mode.toLowerCase()} "${d.no}"? It has a deposit of ${money(deposit)}. The deposit record is deleted with it, so return the deposit to the customer first.`:`Delete ${mode.toLowerCase()} "${d.no}"?`,"Yes");if(!ok)return;try{await centralDocumentsRequest(isQuotation?"delete-quotation":"delete-invoice",{outlet_id:activeOutletId(),id:d.id,...(deposit>0?{delete_payments:true}:{})});setSelected(null);await loadDocs();await showActionMessage(`${mode} Deleted`,`${mode} deleted successfully.`)}catch(e){await showActionMessage(`${mode} Delete Failed`,professionalDatabaseError(e))}};
 const convert=async d=>{if(!d||!isQuotation)return;setConvertTarget(null);try{const r=await centralDocumentsRequest("convert",{outlet_id:activeOutletId(),quotation_id:d.id,dueDate:localDate()});await loadDocs();await showActionMessage("Invoice Created",`Invoice ${r?.document?.no||""} was created successfully from quotation ${d.no}.`);setPage?.("Invoice")}catch(e){await showActionMessage("Conversion Failed",professionalDatabaseError(e))}};
 const printDoc=d=>printInvoice({...d,documentType:mode,customer:d.customer&&Object.keys(d.customer).length?d.customer:customers.find(c=>String(c.id)===String(d.customerId)),payment:d.paymentMethod||d.payments?.[0]?.payment||"",payments:d.payments||[],paymentAmount:Number(d.paidAmount||0),paid:Number(d.balanceDue||d.total||0)<=0},company,customers,settings);
 const filtered=docs.filter(d=>!search||[d.no,d.status,d.paymentStatus,customers.find(c=>String(c.id)===String(d.customerId))?.name,d.customer?.name].join(" ").toLowerCase().includes(search.toLowerCase()));
 const closeEditor=()=>{setEditing(null);if(returnPage!==mode)setPage?.(returnPage)};
 if(editing)return <section className="document-module document-editor"><div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label={`${mode} editor`}><DrTool icon="back" label={returnPage===mode?"Back":returnPage} onClick={closeEditor}/><span className="dr-sep"/><DrTool icon="save" label="Save" onClick={saveDoc}/><DrTool icon="print" label="Print preview" onClick={()=>printDoc({...form,subtotal,discount:Number(form.discount||0),tax:Number(form.tax||0),total,customer})}/><span className="document-editor-title">{editing.new?`New ${mode.toLowerCase()}`:`Edit ${mode.toLowerCase()} ${form.no||""}`}</span></div>
   <div className="dr-filters dr document-editor-fields"><div className="dr-filter-grid">
    <label>Number<input value={form.no||"Auto generated"} readOnly/></label>
    <label>Date<DateInput value={String(form.date||"").slice(0,10)} onChange={e=>setForm({...form,date:e.target.value})}/></label>
    <label>{isQuotation?"Valid until":"Due date"}<DateInput value={String(form.dueDate||"").slice(0,10)} onChange={e=>setForm({...form,dueDate:e.target.value})}/></label>
    <label>Customer<select value={form.customerId||""} onChange={e=>setForm({...form,customerId:e.target.value})}><option value="">Select customer</option>{customers.filter(c=>!c.archived&&c.enabled!==false&&c.isCustomer!==false).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {isQuotation?<label>Status<select value={form.status||"DRAFT"} onChange={e=>setForm({...form,status:e.target.value})}><option>DRAFT</option><option>SENT</option><option>ACCEPTED</option><option>REJECTED</option><option>EXPIRED</option></select></label>:<><label>Status<select value={form.status||"ISSUED"} onChange={e=>setForm({...form,status:e.target.value})}><option>ISSUED</option><option>CANCELLED</option></select></label><label>Payment status<select value={form.paymentStatus||"UNPAID"} onChange={e=>setForm({...form,paymentStatus:e.target.value})}><option>UNPAID</option><option>PAID</option><option>PARTIAL</option></select></label><label>Payment method<input value={form.paymentMethod||""} onChange={e=>setForm({...form,paymentMethod:e.target.value})} placeholder="Cash / Card / QR"/></label></>}
   </div></div>
   <div className="document-editor-layout doc-resizable" style={{"--doc-picker-w":pickerWidth+"px"}}><div className="document-products panel"><h3>Products</h3><DocumentProductPicker products={products} onPick={addProduct}/></div><div className="doc-splitter doc-splitter-v" role="separator" aria-orientation="vertical" aria-label="Resize product panel" aria-valuenow={pickerWidth} tabIndex={0} title="Drag to resize. Double-click to reset." onPointerDown={e=>startPanelResize(e,"x",pickerWidth,setPickerWidth)} onDoubleClick={()=>setPickerWidth(340)} onKeyDown={e=>splitterKeys(e,"x",pickerWidth,setPickerWidth)}><span/></div>
    <div className="document-items panel"><div className="document-items-head"><h3>Document items</h3><button type="button" onClick={addManualItem}>+ Add manual item</button></div><div className="table"><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Discount</th><th>Total</th><th></th></tr></thead><tbody>{form.items?.length?form.items.map((i,n)=><tr key={n}><td>{Number(i.productId)?<><b>{i.name}</b>{i.description&&<small>{i.description}</small>}</>:<div className="document-manual-item"><input autoFocus={!i.name} aria-label="Item name" placeholder="Item name" maxLength={255} value={i.name||""} onChange={e=>patchItem(n,{name:e.target.value})}/><input aria-label="Item description" placeholder="Description (optional)" value={i.description||""} onChange={e=>patchItem(n,{description:e.target.value})}/></div>}</td><td><input type="number" min="0.001" step="0.001" value={i.qty} onChange={e=>patchItem(n,{qty:Number(e.target.value)})}/></td><td><input type="number" min="0" step="0.01" value={i.price} onChange={e=>patchItem(n,{price:Number(e.target.value)})}/></td><td><input type="number" min="0" step="0.01" value={i.discount||0} onChange={e=>patchItem(n,{discount:Number(e.target.value)})}/></td><td><b>{money(Number(i.qty||0)*Number(i.price||0)-Number(i.discount||0)+Number(i.tax||0))}</b></td><td><button className="danger-text" onClick={()=>removeItem(n)}>Remove</button></td></tr>):<tr><td colSpan="6" className="empty">Select products from the left or add a manual item.</td></tr>}</tbody></table></div>
     <div className="document-summary"><label>Document discount<input type="number" min="0" step="0.01" value={form.discount||0} onChange={e=>setForm({...form,discount:Number(e.target.value)})}/></label><div><span>Subtotal</span><b>{money(subtotal)}</b></div><div><span>Tax</span><b>{money(Number(form.tax||0)+itemTax)}</b></div><div className="grand"><span>Total</span><b>{money(total)}</b></div></div>
     <div className="document-payment-card"><div className="document-payment-card-head"><div><span className="eyebrow">PAYMENT</span><h4>{isQuotation?"Deposit received":"Payment received"}</h4></div><div className="document-balance-preview"><span>Balance after payment</span><b>{money(Math.max(0,total-Number(form.newPaymentAmount||0)-(Number(form.paidAmount||0))))}</b></div></div><div className="document-payment-grid"><label>Amount<input type="number" min="0" max={Math.max(0,total-Number(form.paidAmount||0))} step="0.01" value={form.newPaymentAmount||""} onChange={e=>setForm({...form,newPaymentAmount:e.target.value})} placeholder="0.00"/></label><label>Payment type<select value={form.newPaymentMethod||""} onChange={e=>setForm({...form,newPaymentMethod:e.target.value})}>{paymentTypes.filter(x=>x.enabled!==false).map(x=><option key={x.id||x.name} value={x.name}>{x.name}</option>)}{!paymentTypes.some(x=>x.enabled!==false)&&<><option>Cash</option><option>Card</option><option>QR</option></>}</select></label><label>Reference no.<input value={form.newPaymentReference||""} onChange={e=>setForm({...form,newPaymentReference:e.target.value})} placeholder="Optional"/></label></div>{Number(form.paidAmount||0)>0&&<div className="document-existing-payment"><span>Already paid / deposit</span><b>{money(form.paidAmount)}</b></div>}<small>{isQuotation?"Deposit is recorded against this quotation and will automatically carry forward when converted to an invoice.":"Payment is recorded against this invoice. The payment status and balance are updated automatically."}</small></div>
     <label className="document-note">Notes<textarea value={form.note||""} onChange={e=>setForm({...form,note:e.target.value})} placeholder="Notes printed on document"/></label>
    </div></div>
  </section>;
 return <section className="document-module"><div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label={mode}><DrTool icon="refresh" label="Refresh" onClick={()=>loadDocs({silent:false})}/><DrTool icon="add" label="New" onClick={openNew}/><DrTool icon="edit" label="Edit" disabled={!selected||(isQuotation&&String(selected.status).toUpperCase()==="CONVERTED")} onClick={()=>selected&&openEdit(selected)}/><DrTool icon="print" label="Print" disabled={!selected} onClick={()=>selected&&printDoc(selected)}/>{isQuotation&&<DrTool icon="convert" label="Convert" disabled={!selected||String(selected.status).toUpperCase()==="CONVERTED"} onClick={()=>setConvertTarget(selected)}/>}<DrTool icon="delete" label="Delete" danger disabled={!selected||(isQuotation&&String(selected.status).toUpperCase()==="CONVERTED")} onClick={()=>deleteDoc(selected)}/></div>
  <div className="document-filter"><input placeholder={`Search ${mode.toLowerCase()}...`} value={search} onChange={e=>setSearch(e.target.value)}/></div>
  <div className="document-list panel"><div className="table"><table><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>{isQuotation?"Valid until":"Due date"}</th><th>Status</th>{!isQuotation&&<th>Payment</th>}<th>Deposit / Paid</th><th>Balance</th><th>Total</th></tr></thead><tbody>{filtered.length?<PagedRows items={filtered}>{d=><tr key={d.id} className={selected?.id===d.id?"selected":""} onClick={()=>setSelected(d)} onDoubleClick={()=>openEdit(d)}><td><b>{d.no}</b></td><td>{formatInvoiceDate(d.date)}</td><td>{d.customer?.name||customers.find(c=>String(c.id)===String(d.customerId))?.name||"—"}</td><td>{formatInvoiceDate(d.dueDate)}</td><td>{d.status}{d.convertedSaleNo&&<small className="doc-converted-sale">POS {d.convertedSaleNo}</small>}</td>{!isQuotation&&<td>{d.paymentStatus||"UNPAID"}</td>}<td>{money(d.paidAmount||0)}</td><td><b>{d.convertedSaleNo?"—":money(d.balanceDue??d.total)}</b></td><td><b>{money(d.total)}</b></td></tr>}</PagedRows>:<tr><td colSpan={isQuotation?8:9} className="empty">No {mode.toLowerCase()} documents found.</td></tr>}</tbody></table></div></div>
  {convertTarget&&<ConvertQuotationDialog doc={convertTarget} customerName={convertTarget.customer?.name||customers.find(c=>String(c.id)===String(convertTarget.customerId))?.name||""} canUsePos={!!onConvertToPos} onClose={()=>setConvertTarget(null)} onInvoice={()=>convert(convertTarget)} onPos={async()=>{const d=convertTarget;setConvertTarget(null);await onConvertToPos(d)}}/>}
 </section>;
}

// The database keeps document times in UTC without a zone ("2026-11-09 16:53:51"); read them as UTC and filter by the Malaysia business day.
const registerUtcDate=v=>{const t=String(v||"");return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(t)?t.replace(" ","T")+"Z":t};
const registerLocalDay=v=>{const d=new Date(v||"");return Number.isNaN(d.getTime())?String(v||"").slice(0,10):localDate(d)};
const PRINT_JOB_STATUS={QUEUED:"Pending",RECEIVED:"Received",PRINTING:"Printing",PRINTED:"Completed",FAILED:"Failed",CANCELLED:"Cancelled",EXPIRED:"Expired"};
const PRINT_JOB_ACTIVE=["QUEUED","RECEIVED","PRINTING"];
// Signed-in user for permission checks inside Settings (the API checks them again).
const hwCan=key=>{try{return isPermissionAllowed(JSON.parse(localStorage.getItem("sp_activeUser")||"null"),key)}catch{return false}};
const uptimeText=s=>{s=Number(s||0);const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d?`${d}d ${h}h`:h?`${h}h ${m}m`:`${m}m`};
const HOLD_LABEL=m=>m<60?`${m} minutes`:m===60?"1 hour":`${m/60} hours`;
const PRINT_EVENT_LABEL={PRINT_AGENT_PAIRING:"Pairing code created",PRINT_AGENT_PAIRED:"PC registered",PRINT_AGENT_RENAME:"PC renamed",PRINT_AGENT_REVOKE:"PC removed",PRINT_AGENT_UNPAIRED:"PC unpaired itself",PRINT_AGENT_ERROR:"Connection / print error",PRINT_JOB_RETRY:"Job retried",PRINT_JOB_REPRINT:"Job reprinted",PRINT_JOB_DELETE:"Job deleted",PRINT_HISTORY_CLEAR:"History cleared",PRINT_SETTINGS:"Waiting time changed",REMOTE_PC_OPEN:"Remote session opened",REMOTE_PC_NAME:"Remote PC name set"};
const epochText=v=>v?formatDisplayDateTime(new Date(Number(v)*1000)):"—";
// Local Agent on this computer (same rules as Settings > Hardware: pairing token from this browser).
const localAgentRequest=async(base,path,body)=>{const r=await fetch(String(base||"http://127.0.0.1:18765").replace(/\/$/,"")+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","Authorization":"Bearer "+(localStorage.getItem("sp_agent_pairing_token")||"")},body:body?JSON.stringify(body):undefined});let data=null;try{data=await r.json()}catch{};if(!r.ok)throw Error((data&&data.error)||("HTTP "+r.status));return data||{ok:true}};
const printAgentApiUrl=()=>new URL(centralApiBase().replace(/app-state\.php$/i,"print-agent.php"),window.location.href).href;
// Settings > Hardware > Device Status: every print PC of the outlet, including offline and removed ones.
function HardwareDeviceStatus({agents,loading}){
 const rows=agents.filter(a=>a.status!=="PENDING").sort((a,b)=>(b.status==="ACTIVE")-(a.status==="ACTIVE")||(b.online-a.online)||String(a.name).localeCompare(String(b.name)));
 if(!rows.length)return <p className="settings-help">{loading?"Loading…":"No print PC registered for this outlet."}</p>;
 const state=a=>a.status==="REVOKED"?["Removed","off"]:a.online?["Online","ok"]:["Offline","off"];
 return <div className="hw-device-table" role="region" aria-label="Device status" tabIndex={0}><table><thead><tr><th>PC</th><th>Status</th><th>Last connected</th><th>Windows</th><th>Load</th><th>Agent</th><th>Printers</th><th>Registered</th></tr></thead><tbody>{rows.map(a=>{const [label,cls]=state(a);const list=a.printers||[];const problem=list.filter(p=>/offline|error|paper|jam/i.test(String(p.status||""))).length;const dev=a.device||null;const spoolBad=dev?.spooler&&dev.spooler!=="Running";return <tr key={a.id}>
  <td><b>{a.name}</b><small>{a.machineName||"Windows PC"} · ID {a.id}</small></td>
  <td><span className={"hardware-remote-state "+cls}>● {label}</span>{dev&&a.status==="ACTIVE"&&<small className={spoolBad?"print-job-error":""}>Print Spooler: {dev.spooler||"—"}</small>}</td>
  <td>{epochText(a.lastSeen)}</td>
  <td>{dev?.windows?<>{dev.windows.replace(/^Microsoft /,"")}<small>Build {dev.build||"—"}{dev.uptimeSeconds!=null?" · up "+uptimeText(dev.uptimeSeconds):""}</small></>:<small>{a.status==="ACTIVE"?"Update the agent to 1.4":"—"}</small>}</td>
  <td>{dev&&(dev.cpuPercent!=null||dev.ramPercent!=null)?<>CPU {dev.cpuPercent??"—"}%<small>RAM {dev.ramPercent??"—"}%{dev.ramTotalMb?` of ${Math.round(dev.ramTotalMb/1024)} GB`:""}</small></>:"—"}</td>
  <td>{a.version?"v"+a.version:"—"}</td>
  <td>{list.length?<>{list.length} printer{list.length===1?"":"s"}{problem?<small className="print-job-error">{problem} need{problem===1?"s":""} attention</small>:<small>All ready</small>}</>:"—"}</td>
  <td>{epochText(a.created)}</td>
 </tr>})}</tbody></table></div>;
}
// Settings > Hardware > Printers: every Windows printer on this PC with status, default, A4/A5 support and a test print.
function HardwarePrinterList({agentUrl,connected,names,receiptPrinter,labelPrinter,setNotice}){
 const [list,setList]=useState(null),[busy,setBusy]=useState("");
 const load=useCallback(async()=>{if(!connected){setList(null);return}try{const st=await localAgentRequest(agentUrl,"/remote-print/status");setList(Array.isArray(st.printers)?st.printers:[])}catch{setList([])}},[agentUrl,connected]);
 useEffect(()=>{load()},[load,names.length]);
 if(!connected)return <p className="settings-help">Start the Local Agent on this PC to see its printers.</p>;
 const rich=list||[];const seen=new Set(rich.map(p=>p.name));
 const rows=[...rich,...names.filter(n=>!seen.has(n)&&!isVirtualPrinterName(n)).map(n=>({name:n,status:"",paperSizes:[]}))];
 if(!rows.length)return <p className="settings-help">{list?"No Windows printer found on this PC.":"Loading printers…"}</p>;
 const test=async(p,paper)=>{setBusy(p.name+paper);try{if(paper){const r=await localAgentRequest(agentUrl,"/remote-print/test",{printer:p.name,paperSize:paper});setNotice(r.message||`${paper} test page sent to ${p.name}.`)}else{await localAgentRequest(agentUrl,"/print",{printer:p.name,text:"SP-Manager\nPrinter test\n"+p.name+"\n",copies:1,options:{}});setNotice(`Test print sent to ${p.name}.`)}}catch(e){setNotice(`Test print on ${p.name} failed: ${e.message}`)}finally{setBusy("")}};
 return <ul className="hw-printer-list">{rows.map(p=>{const st=String(p.status||"");const bad=/offline|error|jam|paper/i.test(st);const sizes=p.paperSizes||[];const roles=[p.name===receiptPrinter&&"Receipt",p.name===labelPrinter&&"Label"].filter(Boolean);return <li key={p.name}>
  <div className="hw-printer-main"><b>{p.name}</b><span className="hw-printer-tags">{p.isDefault&&<i>Windows default</i>}{roles.map(r=><i key={r} className="role">{r}</i>)}{p.connection&&<i>{p.connection}</i>}</span></div>
  <span className={"hardware-remote-state "+(bad?"off":"ok")}>● {st&&st!=="Normal"?st:"Ready"}</span>
  <span className="hardware-remote-sizes">{sizes.length?sizes.map(x=><i key={x}>{x}</i>):<i className="none">Receipt / label</i>}</span>
  <span className="hw-printer-actions">{sizes.length?sizes.map(x=><button key={x} type="button" onClick={()=>test(p,x)} disabled={!!busy}>{busy===p.name+x?"Printing…":"Test "+x}</button>):<button type="button" onClick={()=>test(p,"")} disabled={!!busy}>{busy===p.name?"Printing…":"Test print"}</button>}</span>
 </li>})}</ul>;
}
// Settings > Hardware > Remote PC (accessRemotePc). Sessions run in Chrome Remote Desktop (Google); SP-Manager lists the
// registered PCs of the user's outlets, keeps each PC's Chrome Remote Desktop name and records who opened a session.
const remotePcRequest=async(action,payload)=>{const base=centralApiBase().replace(/app-state\.php$/i,"remote-pc.php");const write=!!payload;const r=handleApiUnauthorized(await fetch(base+"?"+new URLSearchParams({action,outlet_id:String(activeOutletId())}),{method:write?"POST":"GET",cache:"no-store",headers:apiHeaders({"Content-Type":"application/json"}),...(write?{body:JSON.stringify({action,outlet_id:activeOutletId(),...payload})}:{})}));const data=await r.json().catch(()=>null);if(!r.ok||data?.ok!==true)throw new Error(data?.error||`Remote PC request failed (HTTP ${r.status})`);return data};
function HardwareRemotePc({setNotice,agentUrl}){
 // The PC this browser runs on (from its Local Agent). A remote session to itself would only mirror its own screen.
 const [self,setSelf]=useState(null);
 useEffect(()=>{let live=true;localAgentRequest(agentUrl,"/remote-print/status").then(st=>{if(live)setSelf({id:Number(st.agentId||0),machine:String(st.machineName||"").toUpperCase()})}).catch(()=>{});return()=>{live=false}},[agentUrl]);
 const isSelf=pc=>!!self&&((self.id>0&&self.id===pc.id)||(!!self.machine&&self.machine===String(pc.machineName||"").toUpperCase()));
 const [pcs,setPcs]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[edit,setEdit]=useState(null),[busy,setBusy]=useState(0),[guide,setGuide]=useState(false);
 const [account,setAccount]=useState({email:"",saved:false}),[accountDraft,setAccountDraft]=useState(null);
 const load=useCallback(async(quiet=false)=>{if(!quiet)setLoading(true);try{const r=await remotePcRequest("list");setPcs(r.pcs||[]);setAccount({email:r.account||"",saved:!!r.account_saved});setError("")}catch(e){setError(e.message)}finally{setLoading(false)}},[]);
 useEffect(()=>{load();const id=setInterval(()=>{if(document.visibilityState==="visible")load(true)},30000);return()=>clearInterval(id)},[load]);
 const saveAccount=async()=>{try{const r=await remotePcRequest("save-account",{email:accountDraft.trim()});setAccount({email:r.account||"",saved:!!r.account_saved});setAccountDraft(null);setNotice?.(r.account?`Remote sessions open with ${r.account}.`:"Google account cleared.")}catch(e){setNotice?.(e.message)}};
 const saveName=async pc=>{try{await remotePcRequest("set-name",{agent_id:pc.id,remote_name:edit.value});setEdit(null);load(true)}catch(e){setNotice?.(e.message)}};
 // The tab is opened at the click so pop-up blockers allow it; the address is set once the open is recorded.
 const open=async pc=>{if(busy)return;const w=window.open("about:blank","_blank");setBusy(pc.id);try{const r=await remotePcRequest("open",{agent_id:pc.id});if(w&&!w.closed){w.opener=null;w.location.href=r.url}else window.open(r.url,"_blank","noopener");setNotice?.(`Choose "${pc.remoteName||pc.name}" in Chrome Remote Desktop and enter its PIN.`)}catch(e){if(w&&!w.closed)w.close();setNotice?.(e.message)}finally{setBusy(0)}};
 const outlets=[...new Set(pcs.map(p=>p.outletCode||"—"))];
 return <section className="hardware-remote hw-rpc">
  <div className="hardware-remote-head"><div><h2>Remote PC</h2><small className="settings-help">Help outlet PCs with Chrome Remote Desktop. The outlet PC shows a sharing notice with Stop Sharing for the whole session.</small></div><div className="hw-rpc-head-actions"><button type="button" onClick={()=>setGuide(g=>!g)} aria-expanded={guide}>{guide?"Hide setup guide":"Setup guide"}</button><button type="button" onClick={()=>load()} disabled={loading}>{loading?"Loading…":"↻ Refresh"}</button></div></div>
  <div className="hw-rpc-account"><span className="hw-rpc-account-label">Google account</span>{accountDraft!==null?<><input type="email" value={accountDraft} autoFocus placeholder="company@gmail.com" aria-label="Google account for Chrome Remote Desktop" onChange={e=>setAccountDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")saveAccount();if(e.key==="Escape")setAccountDraft(null)}}/><button type="button" onClick={saveAccount}>Save</button><button type="button" onClick={()=>setAccountDraft(null)}>Cancel</button></>:<><b>{account.email||"Not set"}</b>{account.email&&!account.saved&&<small>from My company</small>}<button type="button" onClick={()=>setAccountDraft(account.email)}>Change</button></>}<small className="settings-help">Open remote session signs in to Chrome Remote Desktop with this account.</small></div>
  {guide&&<ol className="hw-rpc-guide">
   <li>On the outlet PC, open Google Chrome and go to <b>remotedesktop.google.com/access</b>. Sign in with the company Google account.</li>
   <li>Under <b>Set up remote access</b>, click Download and install Chrome Remote Desktop.</li>
   <li>Name the PC (for example <i>SP01-COUNTER</i>) and choose a PIN of at least 6 digits. Only HQ keeps the PIN.</li>
   <li>Type the same name in the <b>Chrome Remote Desktop name</b> column below.</li>
   <li>Turn on <b>2-Step Verification</b> for the company Google account (myaccount.google.com → Security).</li>
   <li>In Windows, set <b>Sleep</b> to Never so the PC can be reached while it is on.</li>
  </ol>}
  {error?<div className="hardware-remote-error" role="alert">{error}</div>:
   !pcs.length?<p className="settings-help">{loading?"Loading…":"No registered PC yet. Register each outlet PC in Remote Print first."}</p>:
   outlets.map(o=><div key={o} className="hw-rpc-outlet"><h3>{o}<small>{pcs.find(p=>(p.outletCode||"—")===o)?.outletName||""}</small></h3>
    <ul className="hw-rpc-list">{pcs.filter(p=>(p.outletCode||"—")===o).map(pc=><li key={pc.id}>
     <div className="hw-rpc-main"><b>{pc.name}{isSelf(pc)&&<i className="hw-rpc-self">This PC</i>}</b><small>{pc.machineName||"Windows PC"} · last connected {epochText(pc.lastSeen)}</small></div>
     <span className={"hardware-remote-state "+(pc.online?"ok":"off")}>● {pc.online?"Online":"Offline"}</span>
     <div className="hw-rpc-name">{edit?.id===pc.id?<><input value={edit.value} maxLength={120} autoFocus aria-label={"Chrome Remote Desktop name for "+pc.name} onChange={e=>setEdit({...edit,value:e.target.value})} onKeyDown={e=>{if(e.key==="Enter")saveName(pc);if(e.key==="Escape")setEdit(null)}}/><button type="button" onClick={()=>saveName(pc)}>Save</button></>:<button type="button" className="hw-rpc-rename" title="Chrome Remote Desktop name" onClick={()=>setEdit({id:pc.id,value:pc.remoteName||""})}>{pc.remoteName||<i>Set Chrome Remote Desktop name</i>}</button>}</div>
     <button type="button" className="primary" onClick={()=>open(pc)} disabled={!!busy||isSelf(pc)} title={isSelf(pc)?"You are using this PC. Open a session from another device.":undefined}>{busy===pc.id?"Opening…":isSelf(pc)?"You are on this PC":"Open remote session"}</button>
    </li>)}</ul></div>)}
  <p className="settings-help hw-rpc-note">Online / Offline is the SP-Manager agent on that PC. SP-Manager records who opened a session and when (History → Device events); Google does not report when a session ends.</p>
 </section>;
}
function RemotePrintingPanel({setNotice,draft,patch,agentUrl,localAgentConnected,view="remote"}){const [listQ,setListQ]=useState("");
 const [local,setLocal]=useState(null),[localBusy,setLocalBusy]=useState(""),[pcName,setPcName]=useState(""),[testPrinter,setTestPrinter]=useState(""),[testPaper,setTestPaper]=useState("A4");
 const loadLocal=useCallback(async()=>{if(!localAgentConnected){setLocal({missing:true});return}try{const st=await localAgentRequest(agentUrl,"/remote-print/status");setLocal(st);setPcName(n=>n||st.agentName||st.machineName||"");setTestPrinter(p=>p||(realPrinters(st.printers).find(x=>x.isDefault)||realPrinters(st.printers)[0])?.name||"")}catch(e){setLocal({error:e.message,old:/not found|404/i.test(e.message)})}},[agentUrl,localAgentConnected]);
 useEffect(()=>{loadLocal();const id=setInterval(()=>{if(document.visibilityState==="visible")loadLocal()},15000);return()=>clearInterval(id)},[loadLocal]);
 const [agents,setAgents]=useState([]),[jobs,setJobs]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[name,setName]=useState(""),[pairing,setPairing]=useState(null),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now());
 const registerThisPc=async()=>{const n=pcName.trim();if(!n){setNotice?.("Enter a name for this PC, for example Counter PC.");return}setLocalBusy("pair");try{const r=await centralPrintRequest("create-pairing",{agent_name:n},true);await localAgentRequest(agentUrl,"/remote-print/pair",{pairingCode:r.pairing_code,apiUrl:printAgentApiUrl()});setNotice?.(`This PC is registered as "${n}" for remote printing.`);await Promise.all([loadLocal(),load(true)])}catch(e){setNotice?.("This PC could not be registered: "+e.message)}finally{setLocalBusy("")}};
 const unpairThisPc=async()=>{if(!await showActionConfirm("Unpair this PC",`Stop remote printing on "${local?.agentName||"this PC"}"? Queued jobs for it are cancelled.`,"Unpair"))return;setLocalBusy("unpair");try{await localAgentRequest(agentUrl,"/remote-print/unpair",{});await Promise.all([loadLocal(),load(true)])}catch(e){setNotice?.(e.message)}finally{setLocalBusy("")}};
 const setLocalEnabled=async v=>{setLocalBusy("enabled");try{await localAgentRequest(agentUrl,"/remote-print/enabled",{enabled:v});await loadLocal()}catch(e){setNotice?.(e.message)}finally{setLocalBusy("")}};
 const testThisPc=async()=>{if(!testPrinter){setNotice?.("Choose a printer for the test page.");return}setLocalBusy("test");try{const r=await localAgentRequest(agentUrl,"/remote-print/test",{printer:testPrinter,paperSize:testPaper});setNotice?.(r.message||"Test page sent.")}catch(e){setNotice?.("Test page failed: "+e.message)}finally{setLocalBusy("")}};
 const canDevices=hwCan("viewHardwareDevices"),canRepeat=hwCan("manageRemotePrint");
 const [events,setEvents]=useState([]),[evFrom,setEvFrom]=useState(()=>localDate(new Date(Date.now()-29*864e5))),[evTo,setEvTo]=useState(()=>localDate()),[printCfg,setPrintCfg]=useState(null),[repeatBusy,setRepeatBusy]=useState(0);
 const load=useCallback(async(quiet=false)=>{if(!quiet)setLoading(true);try{const [a,h,ev,cfg]=await Promise.all([centralPrintRequest(view==="status"?"devices":"agents"),view==="status"?{jobs:[]}:centralPrintRequest("history",{limit:view==="history"?200:50}),view==="history"&&canDevices?centralPrintRequest("events",{from:evFrom,to:evTo}).catch(()=>({events:[]})):{events:[]},view==="remote"?centralPrintRequest("print-settings").catch(()=>null):null]);setAgents(a.agents||[]);setJobs(h.jobs||[]);setEvents(ev.events||[]);if(cfg)setPrintCfg(cfg);setError("")}catch(e){setError(e.message||"Remote printing is unavailable.")}finally{setLoading(false)}},[view,canDevices,evFrom,evTo]);
 const saveHold=async m=>{try{const r=await centralPrintRequest("save-print-settings",{hold_minutes:Number(m)},true);setPrintCfg(c=>({...c,hold_minutes:r.hold_minutes}));setNotice?.(`Jobs now wait ${HOLD_LABEL(r.hold_minutes)} for an offline print PC.`)}catch(e){setNotice?.(e.message)}};
 const repeatJob=async(j,kind)=>{if(repeatBusy)return;setRepeatBusy(j.id);try{const key=(crypto.randomUUID?.()||String(Date.now())+Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9-]/g,"").slice(0,64);const r=await centralPrintRequest(kind==="retry"?"retry-job":"reprint-job",{job_id:j.id,request_key:key},true);setNotice?.(r.message||"Sent.");load(true)}catch(e){setNotice?.(e.message)}finally{setRepeatBusy(0)}};
 useEffect(()=>{load();const id=setInterval(()=>{if(document.visibilityState==="visible")load(true)},15000);return()=>clearInterval(id)},[load]);
 useEffect(()=>{if(!pairing)return;const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id)},[pairing]);
 // While a code is shown, look for the PC to appear as paired.
 useEffect(()=>{if(!pairing)return;const id=setInterval(()=>load(true),4000);return()=>clearInterval(id)},[pairing,load]);
 useEffect(()=>{if(pairing&&agents.some(a=>a.id===pairing.agentId&&a.status==="ACTIVE")){setNotice?.(`"${pairing.name}" is paired and ready for remote printing.`);setPairing(null)}},[agents,pairing,setNotice]);
 const createPairing=async()=>{const n=name.trim();if(!n){setNotice?.("Enter a name for the PC, for example Counter PC.");return}setBusy(true);try{const r=await centralPrintRequest("create-pairing",{agent_name:n},true);setNow(Date.now());setPairing({agentId:r.agent_id,code:r.pairing_code,name:n,expiresAt:Date.now()+Number(r.expires_in||600)*1000});setName("");load(true)}catch(e){setNotice?.(e.message)}finally{setBusy(false)}};
 const removeAgent=async a=>{if(!await showActionConfirm("Remove print PC",`Remove "${a.name}"? It stops receiving print jobs and must be paired again to use it.`,"Remove"))return;try{await centralPrintRequest("revoke-agent",{agent_id:a.id},true);if(pairing?.agentId===a.id)setPairing(null);setNotice?.(`"${a.name}" was removed.`);load(true)}catch(e){setNotice?.(e.message)}};
 const deleteJob=async j=>{if(!await showActionConfirm("Delete print job",`Delete ${j.documentNo||"this job"} from Print history? This cannot be undone.`,"Delete"))return;try{await centralPrintRequest("delete-job",{job_id:j.id},true);load(true)}catch(e){setNotice?.(e.message)}};
 const clearHistory=async()=>{const n=jobs.filter(j=>!PRINT_JOB_ACTIVE.includes(j.status)).length;if(!n)return;if(!await showActionConfirm("Clear print history",`Delete ${n} finished print job(s) from the database? Jobs that are still queued or printing are kept. This cannot be undone.`,"Clear history"))return;try{const r=await centralPrintRequest("clear-history",{},true);setNotice?.(`Print history cleared (${r.deleted} job(s) deleted).`);load(true)}catch(e){setNotice?.(e.message)}};
 const cancelJob=async j=>{try{await centralPrintRequest("cancel-job",{job_id:j.id},true);load(true)}catch(e){setNotice?.(e.message)}};
 const left=pairing?Math.max(0,Math.round((pairing.expiresAt-now)/1000)):0;
 const paired=agents.filter(a=>a.status==="ACTIVE");
 const heading={remote:"Remote printing",status:"Device status",history:"Print history"}[view];
 return <section className="hardware-remote">
  <div className="hardware-remote-head"><div><h2>{heading}</h2>{view==="status"&&<small className="settings-help">Print PCs registered for this outlet.</small>}</div><button type="button" onClick={()=>load()} disabled={loading}>{loading?"Loading…":"↻ Refresh"}</button></div>
  {error&&<div className="hardware-remote-error" role="alert">{error}</div>}
  {!error&&view==="status"&&(canDevices?<HardwareDeviceStatus agents={agents} loading={loading}/>:<p className="settings-help">Your account does not have the "Hardware: Device Status & History" permission.</p>)}
  {!error&&view==="remote"&&<>
   <h3>Outlet / PC registration</h3>
   <div className="hardware-remote-thispc">{(()=>{
    if(!local)return <small className="settings-help">Checking this computer…</small>;
    if(local.missing)return <p className="settings-help">Local Agent not detected on this PC.</p>;
    if(local.old)return <p className="settings-help">Update the Local Agent (RESTART-SP-MANAGER-LOCAL-AGENT.bat), then Refresh.</p>;
    if(local.error)return <p className="hardware-remote-error">Local Agent: {local.error}</p>;
    const usable=realPrinters(local.printers);
    if(!local.paired)return <><p className="settings-help">{local.machineName||"This PC"} is not registered.</p><div className="hardware-remote-pair"><Field label="Name for this PC"><input value={pcName} maxLength={120} placeholder="Counter PC" onChange={e=>setPcName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")registerThisPc()}}/></Field><button type="button" className="primary" onClick={registerThisPc} disabled={!!localBusy}>{localBusy==="pair"?"Registering…":"Register this PC"}</button></div></>;
    return <div className="hardware-remote-agent this-pc"><div className="hardware-remote-agent-head"><div><b>This PC: {local.agentName}</b><small>{local.machineName} · Agent v{local.version}</small></div><span className={"hardware-remote-state "+(local.enabled&&!local.lastError?"ok":"off")}>● {!local.enabled?"Paused":local.lastError?"Problem":"Receiving jobs"}</span></div>
     {local.lastError&&<small className="print-job-error">{local.lastError}</small>}
     {local.lastJob&&<small className="settings-help">Last job: {local.lastJob.documentNo||("#"+local.lastJob.id)} on {local.lastJob.printer} ({local.lastJob.paperSize}) — {PRINT_JOB_STATUS[local.lastJob.status]||local.lastJob.status}{local.lastJob.error?": "+local.lastJob.error:""}</small>}
     <label className="hardware-remote-toggle"><input type="checkbox" checked={!!local.enabled} disabled={!!localBusy} onChange={e=>setLocalEnabled(e.target.checked)}/> Receive remote print jobs on this PC</label>
     {usable.length?<div className="hardware-remote-test"><select value={testPrinter} onChange={e=>setTestPrinter(e.target.value)} aria-label="Printer for test page">{!usable.length&&<option value="">No A4/A5 printer found</option>}{usable.map(p=><option key={p.name} value={p.name}>{p.name}{p.isDefault?" (default)":""}</option>)}</select><select value={testPaper} onChange={e=>setTestPaper(e.target.value)} aria-label="Paper size for test page">{DOCUMENT_PAPER_SIZES.filter(x=>(usable.find(p=>p.name===testPrinter)?.paperSizes||DOCUMENT_PAPER_SIZES).includes(x)).map(x=><option key={x}>{x}</option>)}</select><button type="button" onClick={testThisPc} disabled={!!localBusy||!usable.length}>{localBusy==="test"?"Printing…":"Print test page"}</button></div>:<small className="settings-help">No A4/A5 printer on this PC.</small>}
     <button type="button" className="danger" onClick={unpairThisPc} disabled={!!localBusy}>Unpair this PC</button>
    </div>;
   })()}</div>
   {printCfg?.v2&&<div className="hw-hold"><Field label="Wait for an offline print PC"><select value={printCfg.hold_minutes} onChange={e=>saveHold(e.target.value)} disabled={!hwCan("manageSettings")}>{(printCfg.choices||[]).map(m=><option key={m} value={m}>{HOLD_LABEL(m)}</option>)}</select></Field><small className="settings-help">A job not picked up within this time is marked Expired and can be retried from History.</small></div>}
   <h3>Printer selection</h3>
   {(()=>{const targets=agents.filter(a=>a.status==="ACTIVE").flatMap(a=>realPrinters(a.printers).map(p=>({key:a.id+"::"+p.name,label:a.name+" — "+p.name,agent:a,printer:p})));const cur=String(draft?.hardware?.documentPrinter||"");const sel=targets.find(t=>t.key===cur);return <div className="hardware-remote-default"><Field label="Default printer for documents"><select value={sel?cur:""} onChange={e=>patch?.("hardware","documentPrinter",e.target.value)}><option value="">This computer (browser print dialog)</option>{targets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></Field><small className="settings-help">{sel?<>Selected: <b>{sel.printer.name}</b> on {sel.agent.name} · <span className={sel.agent.online?"hardware-remote-state ok":"hardware-remote-state off"}>● {sel.agent.online?"Online":"Offline"}</span> · supports {sel.printer.paperSizes.join(", ")}{cur&&!sel?"":""}</>:cur?"Saved printer not available.":""}</small></div>})()}
   <h3>Remote print agent status</h3>
   {!paired.length?<p className="settings-help">No print PC registered.</p>:<div className="hardware-remote-agents">{paired.map(a=><div key={a.id} className="hardware-remote-agent">
     <div className="hardware-remote-agent-head"><div><b>{a.name}</b><small>{a.machineName||"Windows PC"}{a.version?" · Agent v"+a.version:""}</small></div><span className={"hardware-remote-state "+(a.online?"ok":"off")}>● {a.online?"Online":"Offline"}</span></div>
     <small className="settings-help">Last seen {epochText(a.lastSeen)}</small>
     {realPrinters(a.printers).length?<ul className="hardware-remote-printers">{realPrinters(a.printers).map(p=><li key={p.name}><span>{p.name}{p.isDefault?" (default)":""}</span><em>{p.status||"Ready"}</em><span className="hardware-remote-sizes">{p.paperSizes?.length?p.paperSizes.map(x=><i key={x}>{x}</i>):<i className="none">A4/A5 not reported</i>}</span></li>)}</ul>:<small className="settings-help">No A4/A5 printer.</small>}
     <button type="button" className="danger" onClick={()=>removeAgent(a)}>Remove</button>
    </div>)}</div>}
  </>}
  {!error&&view==="history"&&<>
   <div className="ph-head"><div><h3>Print jobs</h3>{jobs.length>0&&<span className="ph-count">{jobs.length} {jobs.length===1?"job":"jobs"}</span>}</div>{jobs.some(j=>!PRINT_JOB_ACTIVE.includes(j.status))&&<button type="button" className="ph-clear" onClick={clearHistory}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>Clear history</button>}</div>
   {!jobs.length?<div className="ph-empty">No print jobs yet.</div>:<div className="ph-card"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table className="ph-table"><thead><tr><th>Date</th><th>Document</th><th>Print PC / printer</th><th>Paper</th><th>Status</th><th>By</th><th aria-label="Actions"></th></tr></thead><tbody>{<PagedRows items={jobs} query={listQ}>{j=>{const [d,t]=String(epochText(j.created)).split(", ");const st=String(j.status).toLowerCase();return <tr key={j.id}><td><span className="ph-main">{d}</span><small>{t||""}</small></td><td><span className="ph-main ph-doc">{j.documentNo||j.documentId||"—"}</span><small>{j.documentType}</small></td><td><span className="ph-main">{j.agentName||"—"}</span><small>{j.printer}</small></td><td><span className="ph-paper">{j.paperSize}{j.copies>1?" × "+j.copies:""}</span></td><td><span className={"ph-badge "+st}>{PRINT_JOB_STATUS[j.status]||j.status}</span>{j.error&&<small className={st==="cancelled"?"ph-note":"ph-error"} title={j.error}>{j.error}</small>}</td><td><span className="ph-main ph-by">{j.requestedBy||"—"}</span></td><td className="ph-actions">{canRepeat&&j.canRepeat&&["FAILED","EXPIRED","CANCELLED","PRINTED"].includes(j.status)&&<button type="button" className="ph-cancel" disabled={!!repeatBusy} onClick={()=>repeatJob(j,j.status==="PRINTED"?"reprint":"retry")}>{repeatBusy===j.id?"Sending…":j.status==="PRINTED"?"Reprint":"Retry"}</button>}{j.status==="QUEUED"?<button type="button" className="ph-cancel" onClick={()=>cancelJob(j)}>Cancel</button>:!PRINT_JOB_ACTIVE.includes(j.status)&&<button type="button" className="ph-icon" title="Delete from history" aria-label={"Delete "+(j.documentNo||"job")} onClick={()=>deleteJob(j)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>}</td></tr>}}</PagedRows>}</tbody></table></div>}
   {canDevices&&<><div className="ph-head hw-events-head"><div><h3>Device events</h3>{events.length>0&&<span className="ph-count">{events.length}</span>}</div><div className="hw-events-range"><input type="date" aria-label="From" value={evFrom} max={evTo} onChange={e=>setEvFrom(e.target.value)}/><span>–</span><input type="date" aria-label="To" value={evTo} min={evFrom} onChange={e=>setEvTo(e.target.value)}/></div></div>
   {!events.length?<div className="ph-empty">No device events in this period.</div>:<div className="ph-card"><table className="ph-table"><thead><tr><th>Date</th><th>Event</th><th>PC</th><th>Details</th><th>By</th></tr></thead><tbody>{events.map(ev=>{const [d,t]=String(epochText(ev.created)).split(", ");const x=ev.detail||{};const info=ev.action==="PRINT_AGENT_ERROR"?x.error:ev.action==="PRINT_SETTINGS"?`${HOLD_LABEL(Number(x.hold_minutes||0))}`:ev.action==="PRINT_AGENT_PAIRED"?[x.machine_name,x.agent_version&&"Agent v"+x.agent_version].filter(Boolean).join(" · "):ev.action.startsWith("PRINT_JOB_R")?[x.document_no,x.printer].filter(Boolean).join(" · "):ev.action==="PRINT_HISTORY_CLEAR"?`${x.deleted||0} job(s)`:"";return <tr key={ev.id}><td><span className="ph-main">{d}</span><small>{t||""}</small></td><td><span className={"ph-badge "+(ev.action==="PRINT_AGENT_ERROR"?"failed":ev.action==="PRINT_AGENT_REVOKE"||ev.action==="PRINT_AGENT_UNPAIRED"?"cancelled":"printed")}>{PRINT_EVENT_LABEL[ev.action]||ev.action}</span></td><td><span className="ph-main">{ev.pc||"—"}</span></td><td><small className={ev.action==="PRINT_AGENT_ERROR"?"ph-error":""} title={info}>{info||"—"}</small></td><td><span className="ph-main ph-by">{ev.user||(ev.action.startsWith("PRINT_AGENT_")&&ev.action!=="PRINT_AGENT_PAIRING"&&ev.action!=="PRINT_AGENT_RENAME"&&ev.action!=="PRINT_AGENT_REVOKE"?"Print PC":"—")}</span></td></tr>})}</tbody></table></div>}</>}
  </>}
 </section>;
}
function DocumentsRegister({activeUser,customers,products,setPage,setNotice,company={},settings={},suppliers=[]}){
 const [rows,setRows]=useState([]),[selected,setSelected]=useState(null),[addType,setAddType]=useState("100 - Purchase"),[addGroup,setAddGroup]=useState("Expenses"),[addOpen,setAddOpen]=useState(false),[productFilter,setProductFilter]=useState("All products"),[customerFilter,setCustomerFilter]=useState("All customers"),[userFilter,setUserFilter]=useState("All users"),[typeFilter,setTypeFilter]=useState("All document types"),[registerFilter,setRegisterFilter]=useState("All cash registers"),[paidFilter,setPaidFilter]=useState("All transactions"),[number,setNumber]=useState(""),[external,setExternal]=useState(""),[from,setFrom]=useState(localDate()),[to,setTo]=useState(localDate()),[applied,setApplied]=useState(null),[busy,setBusy]=useState(false);
 const types=["100 - Purchase","120 - Stock Return","200 - Sales","220 - Refund","230 - Proforma","300 - Inventory Count","400 - Loss And Damage","Invoice"];
 const typeGroups=[["Expenses",["100 - Purchase","120 - Stock Return"]],["Sales",["200 - Sales","220 - Refund","230 - Proforma","Invoice"]],["Inventory",["300 - Inventory Count"]],["Loss",["400 - Loss And Damage"]]];
 const loadRows=async()=>{setBusy(true);try{let list=[];try{const data=await centralDocumentsRequest("list-register",{outlet_id:activeOutletId()});list=Array.isArray(data?.documents)?data.documents:[]}catch(primaryError){console.warn("Unified Documents API unavailable; loading existing document sources",primaryError?.message||primaryError);const results=await Promise.allSettled([centralRelationalRead("sales"),centralRelationalRead("purchases"),centralDocumentsRequest("list-quotations",{outlet_id:activeOutletId()}),centralDocumentsRequest("list-invoices",{outlet_id:activeOutletId()})]);const sales=results[0].status==="fulfilled"?results[0].value:[];const purchases=results[1].status==="fulfilled"?results[1].value:[];const quotations=results[2].status==="fulfilled"?(results[2].value?.documents||[]):[];const invoices=results[3].status==="fulfilled"?(results[3].value?.documents||[]):[];list=[...(sales||[]).map(x=>({ ...x,id:"sale:"+String(x.dbId||x.id),sourceType:"sale",sourceId:x.dbId||x.id,no:x.no||x.saleNo,documentType:"200 - Sales",paidStatus:String(x.paymentStatus||x.status||"PAID").toUpperCase()==="PAID"?"Paid":"Unpaid",customerName:customers.find(c=>String(c.id)===String(x.customerId))?.name||x.customer?.name||"",userName:x.createdByName||x.userName||"",cashRegister:"POS",items:(x.items||[]).map((i,n)=>({id:i.id||n,productId:i.productId,name:i.productName||i.name||"",code:i.productCode||i.code||"",unit:i.unit||"",qty:i.qty||i.quantity||0,price:i.price||i.unitPrice||0,tax:i.tax||0,discount:i.discount||0,total:i.total||i.lineTotal||0}))})),...(purchases||[]).map(x=>({ ...x,id:"purchase:"+String(x.dbId||x.id),sourceType:"purchase",sourceId:x.dbId||x.id,no:x.no||x.number,documentType:"100 - Purchase",externalDocument:x.externalDocument||"",paidStatus:x.paid===false?"Unpaid":"Paid",customerName:x.supplier?.name||"",userName:x.createdByName||x.createdBy||"",cashRegister:"POS",items:(x.items||[]).map((i,n)=>({id:i.id||n,productId:i.productId,name:i.productName||i.name||"",code:i.productCode||i.code||"",unit:i.unit||"",qty:i.qty||0,price:i.cost||i.price||0,tax:i.taxRate||0,discount:i.discount||0,total:Number(i.qty||0)*Number(i.cost||i.price||0)}))})),...(quotations||[]).map(x=>({...x,id:"quotation:"+x.id,sourceType:"quotation",sourceId:x.id,documentType:"230 - Proforma",customerName:x.customer?.name||customers.find(c=>String(c.id)===String(x.customerId))?.name||"",paidStatus:x.paymentStatus==="PAID"?"Paid":"Unpaid",cashRegister:"POS"})),...(invoices||[]).map(x=>({...x,id:"invoice:"+x.id,sourceType:"invoice",sourceId:x.id,documentType:"Invoice",customerName:x.customer?.name||customers.find(c=>String(c.id)===String(x.customerId))?.name||"",paidStatus:x.paymentStatus==="PAID"?"Paid":"Unpaid",cashRegister:"POS"}))].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));if(!list.length)throw primaryError}list=list.map(x=>({...x,date:registerUtcDate(x.date)}));setRows(list);setSelected(old=>old?list.find(x=>x.id===old.id)||null:null)}catch(e){console.error("Documents refresh failed",e);await showActionMessage("Documents Refresh Failed",e?.message||professionalDatabaseError(e))}finally{setBusy(false)}};
 useEffect(()=>{loadRows()},[]);
 const productNames=[...new Set(rows.flatMap(x=>(x.items||[]).map(i=>i.name)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const userNames=[...new Set(rows.map(x=>x.userName).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const filtered=rows.filter(x=>{const q=applied||{productFilter,customerFilter,userFilter,typeFilter,registerFilter,paidFilter,number,external,from,to};const date=registerLocalDay(x.date);return(q.productFilter==="All products"||(x.items||[]).some(i=>i.name===q.productFilter))&&(q.customerFilter==="All customers"||x.customerName===q.customerFilter)&&(q.userFilter==="All users"||x.userName===q.userFilter)&&(q.typeFilter==="All document types"||x.documentType===q.typeFilter)&&(q.registerFilter==="All cash registers"||x.cashRegister===q.registerFilter)&&(q.paidFilter==="All transactions"||x.paidStatus===q.paidFilter)&&(!q.number||String(x.no||"").toLowerCase().includes(q.number.toLowerCase()))&&(!q.external||String(x.externalDocument||"").toLowerCase().includes(q.external.toLowerCase()))&&(!q.from||date>=q.from)&&(!q.to||date<=q.to)});
 const search=()=>setApplied({productFilter,customerFilter,userFilter,typeFilter,registerFilter,paidFilter,number,external,from,to});
 const clear=()=>{setProductFilter("All products");setCustomerFilter("All customers");setUserFilter("All users");setTypeFilter("All document types");setRegisterFilter("All cash registers");setPaidFilter("All transactions");setNumber("");setExternal("");setFrom("");setTo("");setApplied({productFilter:"All products",customerFilter:"All customers",userFilter:"All users",typeFilter:"All document types",registerFilter:"All cash registers",paidFilter:"All transactions",number:"",external:"",from:"",to:""})};
 const openAdd=(addType)=>{setAddOpen(false);const required=addType==="100 - Purchase"?"managePurchases":addType==="230 - Proforma"?"manageQuotation":addType==="Invoice"?"manageInvoice":addType==="200 - Sales"||addType==="220 - Refund"?"managePayments":addType.includes("Inventory")||addType.includes("Loss")||addType.includes("Stock")?"manageInventory":"";if(required&&!isPermissionAllowed(activeUser,required)){showActionMessage("Permission required","Your account cannot add this document type.");return}if(addType==="100 - Purchase")setPage("Documents:Purchase");else if(addType==="230 - Proforma")setPage("Documents:Quotation");else if(addType==="Invoice")setPage("Documents:Invoice");else if(addType==="200 - Sales")setPage("POS / Sales");else if(addType==="220 - Refund"||addType==="120 - Stock Return")setPage("Refund / Void");else setPage("Inventory")};
 const openEdit=()=>{if(!selected)return;const required=selected.sourceType==="purchase"?"managePurchases":selected.sourceType==="quotation"?"manageQuotation":selected.sourceType==="invoice"?"manageInvoice":"";if(required&&!isPermissionAllowed(activeUser,required)){showActionMessage("Permission required","Your account cannot edit this document type.");return}if(selected.sourceType==="purchase")setPage("Documents:Purchase:"+selected.sourceId);else if(selected.sourceType==="quotation")setPage("Documents:Quotation:"+selected.sourceId);else if(selected.sourceType==="invoice")setPage("Documents:Invoice:"+selected.sourceId);else showActionMessage("Edit unavailable","This document type is changed through its original workflow.")};
 const removeSelected=async()=>{if(!selected)return;const required=selected.sourceType==="purchase"?"managePurchases":selected.sourceType==="quotation"?"manageQuotation":selected.sourceType==="invoice"?"manageInvoice":selected.sourceType==="sale"?"managePayments":"";if(required&&!isPermissionAllowed(activeUser,required)){await showActionMessage("Permission required","Your account cannot delete this document.");return}const ok=await showActionConfirm("Delete document","Delete document "+selected.no+"?","Delete");if(!ok)return;try{if(selected.sourceType==="sale")await centralSalesDelete(selected.sourceId,selected.no);else if(selected.sourceType==="purchase"){const latest=await centralRelationalRead("purchases");const next=(Array.isArray(latest)?latest:[]).filter(x=>String(x.dbId||x.id)!==String(selected.sourceId));await centralRelationalSync("purchases",next)}else if(selected.sourceType==="quotation"||selected.sourceType==="invoice")await centralDocumentsRequest("delete-"+selected.sourceType,{outlet_id:activeOutletId(),id:selected.sourceId});else{await showActionMessage("Delete unavailable","Refund and stock documents are retained as audit records.");return}setSelected(null);await loadRows()}catch(e){await showActionMessage("Delete Failed",professionalDatabaseError(e))}};
 // The window is opened straight after the click (pop-up blockers allow that) and filled once the document is loaded.
 const openLoadingWindow=title=>{const w=window.open("","_blank","width=900,height=760");if(!w){showActionMessage("Pop-up blocked","The browser blocked the print window. Allow pop-ups for this site in the browser address bar, then try again.");return null}try{w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="font:15px Arial,sans-serif;color:#475569;display:grid;place-items:center;height:90vh">Loading ${escapeHtml(title)}…</body></html>`);w.document.close()}catch{}return w};
 const writeDocumentWindow=(w,title,css,body,autoPrint)=>{if(!w||w.closed)return;w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>${body}</body></html>`);w.document.close();if(autoPrint)spAutoPrint(w,180)};
 const openDocumentWindow=(title,css,body,autoPrint)=>writeDocumentWindow(openLoadingWindow(title),title,css,body,autoPrint);
 const findFullRecord=async(stateKey,match,id)=>{try{const list=/^\d+$/.test(String(id||""))?await centralRelationalReadOne(stateKey,id):await centralRelationalRead(stateKey);return(Array.isArray(list)?list:[]).find(match)||null}catch(e){console.warn("Full document unavailable; printing the register summary",e?.message||e);return null}};
 const printSelected=async(label,preview=false)=>{if(!selected)return;const id=String(selected.sourceId);
  if(selected.sourceType==="sale"){let paper="",target=null;if(preview){paper=await chooseDocumentPaper(settings,"Print preview "+selected.no);if(!paper)return}else{const choice=await chooseDocumentPrint(settings,"Print "+selected.no);if(!choice)return;paper=choice.paper;target=choice.target||null}const w=target?null:openLoadingWindow("Invoice "+selected.no);if(!target&&!w)return;const full=await findFullRecord("sales",x=>String(x.dbId||x.id)===id||String(x.no||x.saleNo||"")===String(selected.no),id);const sale=full?{...full,no:full.no||full.saleNo||selected.no}:{no:selected.no,date:selected.date,customerId:selected.customerId,customerName:selected.customerName,total:selected.total,paymentAmount:selected.paidStatus==="Paid"?selected.total:0,items:(selected.items||[]).map(i=>({...i,lineTotal:i.total}))};const c=(customers||[]).find(x=>String(x.id)===String(sale.customerId))||null;const doc={...sale,customerId:c?.id||sale.customerId,customerName:c?.name||sale.customerName||selected.customerName,customer:c||sale.customer};{if(target){await sendRemotePrint({target,paper,title:"Invoice "+doc.no,css:invoiceCss.replace("__INVOICE_PAPER__",paper),body:buildInvoiceHtml(doc,company,customers,settings,paper),documentType:"sale",documentId:id,documentNo:doc.no});return}}writeDocumentWindow(w,"Invoice "+doc.no,invoiceCss.replace("__INVOICE_PAPER__",paper),buildInvoiceHtml(doc,company,customers,settings,paper),!preview);return}
  if(selected.sourceType==="purchase"){const full=await findFullRecord("purchases",x=>String(x.dbId||x.id)===id||String(x.no||x.number||"")===String(selected.no),id);const purchase=full||{no:selected.no,date:selected.date,total:selected.total,externalDocument:selected.externalDocument,supplierName:selected.customerName,items:(selected.items||[]).map(i=>({name:i.name,qty:i.qty,cost:i.price,unit:i.unit}))};const supplierId=String(purchase.supplierId??selected.customerId??"");const matchSupplier=s=>String(s?.dbId||s?.id)===supplierId||String(s?.id)===supplierId;const supplier=(suppliers||[]).find(matchSupplier)||(supplierId?await findFullRecord("suppliers",matchSupplier):null)||purchase.supplier||{name:selected.customerName};openDocumentWindow("Goods receipt "+(purchase.no||selected.no),goodsReceiptCss,buildGoodsReceiptHtml(purchase,supplier,company),!preview);return}
  printGeneric(label,preview)};
 const printGeneric=(label,preview=false)=>{if(!selected)return;const items=selected.items||[];const body='<div class="head"><h1>'+escapeHtml(selected.documentType)+'</h1><div class="meta">'+escapeHtml(selected.no)+' · '+escapeHtml(formatDisplayDateTime(selected.date))+'</div></div><p>Customer / supplier: '+escapeHtml(selected.customerName||"—")+'</p><table><thead><tr><th>Code</th><th>Item</th><th>Unit</th><th>Quantity</th><th>Price</th><th>Total</th></tr></thead><tbody>'+items.map(i=>'<tr><td>'+escapeHtml(i.code||"")+'</td><td>'+escapeHtml(i.name||"")+'</td><td>'+escapeHtml(i.unit||"")+'</td><td>'+escapeHtml(i.qty||0)+'</td><td>'+escapeHtml(money(i.price||0))+'</td><td>'+escapeHtml(money(i.total||0))+'</td></tr>').join("")+'</tbody></table><div class="total grand"><div><b>Total</b><b>'+escapeHtml(money(selected.total))+'</b></div></div>';if(preview){const w=window.open("","_blank","width=900,height=760");if(!w){showActionMessage("Pop-up blocked","The browser blocked the preview window. Allow pop-ups for this site in the browser address bar, then try again.");return}w.document.open();w.document.write("<!doctype html><html><head><meta charset=\"utf-8\"><title>"+escapeHtml(label+" "+selected.no)+"</title><style>body{font:14px Arial,sans-serif;padding:24px;color:#102a43}table{border-collapse:collapse;width:100%}th,td{text-align:left;border-bottom:1px solid #d8e3ec;padding:8px}</style></head><body>"+body+"</body></html>");w.document.close()}else openPrintDocument(label+" "+selected.no,body)};
 // The selection only counts while its row is in the filtered list, so its items never linger after a filter change.
 useEffect(()=>{if(selected&&!filtered.some(x=>x.id===selected.id))setSelected(null)},[filtered,selected]);
 const current=selected&&filtered.some(x=>x.id===selected.id)?selected:null;
 const canEdit=!!current&&["purchase","quotation","invoice"].includes(current.sourceType)&&isPermissionAllowed(activeUser,current.sourceType==="purchase"?"managePurchases":current.sourceType==="quotation"?"manageQuotation":"manageInvoice");
 const canDelete=!!current&&["purchase","quotation","invoice","sale"].includes(current.sourceType)&&isPermissionAllowed(activeUser,current.sourceType==="purchase"?"managePurchases":current.sourceType==="quotation"?"manageQuotation":current.sourceType==="invoice"?"manageInvoice":"managePayments");
 const icon={add:"M12 5v14M5 12h14",print:"M7 9V3h10v6M6 18H4v-7h16v7h-2M7 14h10v7H7z",preview:"M6 2h9l5 5v15H6zM14 2v6h6M11 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM13.2 15.2 16 18",pdf:"M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h4",edit:"M4 20h4L19 9l-4-4L4 16zM14 6l4 4",remove:"M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9 7V4h6v3",search:"M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",clear:"M4 5h16l-6 7v6l-4 2v-8zM16 16l4 4M20 16l-4 4",refresh:"M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"};
 const Svg=({d})=><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d}/></svg>;
 const Tool=({label,d,onClick,disabled,danger})=><button type="button" className={"dr-tool"+(danger?" danger":"")} onClick={onClick} disabled={disabled}><Svg d={d}/><span>{label}</span></button>;
 return <section className="document-module documents-register dr">
  <div className="dr-toolbar" role="toolbar" aria-label="Documents">
   <Tool label="Add" d={icon.add} onClick={()=>setAddOpen(true)}/>
   <span className="dr-sep"/>
   <Tool label="Print" d={icon.print} onClick={()=>printSelected("Print")} disabled={!current}/>
   <Tool label="Print preview" d={icon.preview} onClick={()=>printSelected("Print preview",true)} disabled={!current}/>
   <Tool label="Save as PDF" d={icon.pdf} onClick={()=>printSelected("Save as PDF")} disabled={!current}/>
   <span className="dr-sep"/>
   <Tool label="Edit" d={icon.edit} onClick={openEdit} disabled={!canEdit}/>
   <Tool label="Delete" d={icon.remove} onClick={removeSelected} disabled={!canDelete} danger/>
  </div>
  <div className="dr-filters">
   <div className="dr-filter-grid">
    <label>Product<select value={productFilter} onChange={e=>setProductFilter(e.target.value)}><option>All products</option>{productNames.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>User<select value={userFilter} onChange={e=>setUserFilter(e.target.value)}><option>All users</option>{userNames.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Cash register<select value={registerFilter} onChange={e=>setRegisterFilter(e.target.value)}><option>All cash registers</option><option>POS</option></select></label>
    <label>Customer<select value={customerFilter} onChange={e=>setCustomerFilter(e.target.value)}><option>All customers</option>{customers.filter(x=>x.enabled!==false).map(x=><option key={x.id}>{x.name}</option>)}</select></label>
    <label>Document type<select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option>All document types</option>{types.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Paid status<select value={paidFilter} onChange={e=>setPaidFilter(e.target.value)}><option>All transactions</option><option>Unpaid</option><option>Paid</option></select></label>
    <label>Document number<input value={number} onChange={e=>setNumber(e.target.value)}/></label>
    <label>External document<input value={external} onChange={e=>setExternal(e.target.value)}/></label>
    <label className="dr-period">Period<span><DateInput aria-label="From" value={from} onChange={e=>setFrom(e.target.value)}/><i>–</i><DateInput aria-label="To" value={to} onChange={e=>setTo(e.target.value)}/></span></label>
   </div>
   <div className="dr-filter-actions"><Tool label="Search" d={icon.search} onClick={search}/><Tool label="Clear" d={icon.clear} onClick={clear}/><Tool label={busy?"Loading…":"Refresh"} d={icon.refresh} onClick={loadRows} disabled={busy}/></div>
  </div>
  {addOpen&&createPortal(<div className="dr-type-backdrop" data-ui="management" onMouseDown={()=>setAddOpen(false)}><div className="dr-type-dialog" role="dialog" aria-modal="true" aria-label="Select document type" onMouseDown={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==="Escape")setAddOpen(false);if(e.key==="Enter")openAdd(addType)}}>
   <h3>Select document type</h3>
   <div className="dr-type-lists"><div className="dr-type-groups">{typeGroups.map(([g,list])=><button type="button" key={g} className={addGroup===g?"active":""} onClick={()=>{setAddGroup(g);if(!list.includes(addType))setAddType(list[0])}}>{g}</button>)}</div><div className="dr-type-items">{(typeGroups.find(g=>g[0]===addGroup)||typeGroups[0])[1].map(t=><button type="button" key={t} className={addType===t?"active":""} onClick={()=>setAddType(t)} onDoubleClick={()=>openAdd(t)} autoFocus={addType===t}>{t}</button>)}</div></div>
   <div className="dr-type-actions"><button type="button" className="secondary" onClick={()=>setAddOpen(false)}>Cancel</button><button type="button" className="dr-type-ok" onClick={()=>openAdd(addType)}>OK</button></div>
  </div></div>,document.body)}
  <div className="dr-panel">
   {(()=>{/* Totals of the listed documents: refunds are deducted, voided / cancelled documents are not counted. */const counted=filtered.filter(x=>!/^(VOID|VOIDED|CANCELLED|CANCELED)$/i.test(String(x.status||"")));const sign=x=>x.documentType==="220 - Refund"?-1:1;const total=counted.reduce((a,x)=>a+sign(x)*Number(x.total||0),0);const discount=counted.reduce((a,x)=>a+sign(x)*Number(x.discount||0),0);return <div className="dr-panel-head"><h3>Documents <span>({filtered.length})</span></h3><div className="dr-totals" aria-label="Totals of the listed documents"><div><small>Total before discount</small><b>{money(total+discount)}</b></div><div className="dr-total-discount"><small>Total discount</small><b>{money(discount)}</b></div><div className="dr-total-amount"><small>Total amount</small><b>{money(total)}</b></div></div></div>})()}
   <div className="dr-table"><table><thead><tr><th className="dr-check"></th><th>ID</th><th>Number</th><th>External…</th><th>Document type</th><th>Paid</th><th>Customer</th><th>Date</th><th>POS</th><th>User</th><th className="num">Total</th></tr></thead><tbody>{<PagedRows items={filtered}>{x=><tr key={x.id} className={current?.id===x.id?"selected":""} onClick={()=>setSelected(current?.id===x.id?null:x)}><td className="dr-check"><input type="checkbox" checked={current?.id===x.id} readOnly aria-label={"Select "+x.no}/></td><td>{x.sourceId}</td><td>{x.no}</td><td>{x.externalDocument||"—"}</td><td>{x.documentType}</td><td><span className={"dr-paid "+(x.paidStatus==="Paid"?"yes":"no")}>{x.paidStatus||"—"}</span></td><td>{x.customerName||"—"}</td><td>{formatInvoiceDate(x.date)}</td><td>{x.cashRegister||"—"}</td><td>{x.userName||"—"}</td><td className="num">{money(x.total)}</td></tr>}</PagedRows>}</tbody></table>{!filtered.length&&<div className="dr-empty">{busy?"Loading documents…":"No documents found."}</div>}</div>
  </div>
  <div className="dr-panel">
   <h3>Document items <span>({current?.items?.length||0})</span>{current&&<em>{current.documentType} · {current.no}</em>}</h3>
   <div className="dr-table"><table><thead><tr><th>ID</th><th>Code</th><th>Name</th><th>Unit of measure</th><th className="num">Quantity</th><th className="num">Price before tax</th><th className="num">Tax</th><th className="num">Price</th><th className="num">Total before discount</th><th className="num">Discount</th><th className="num">Total</th></tr></thead><tbody>{(current?.items||[]).map(i=><tr key={i.id}><td>{i.id}</td><td>{i.code||"—"}</td><td>{i.name}</td><td>{i.unit||"—"}</td><td className="num">{i.qty}</td><td className="num">{money(i.price)}</td><td className="num">{money(i.tax||0)}</td><td className="num">{money(i.price)}</td><td className="num">{money(i.qty*i.price)}</td><td className="num">{money(i.discount||0)}</td><td className="num">{money(i.total)}</td></tr>)}</tbody></table>{!current?<div className="dr-empty">Select a document to see its items.</div>:!current.items?.length&&<div className="dr-empty">No document items.</div>}</div>
  </div>
 </section>;
}
function Payments({sales,setSales,emailReceipt,company,customers,settings,activeUser}){
 const canDelete=isPermissionAllowed(activeUser,"managePayments");
 const deleteSale=async sale=>{
  if(!sale||!canDelete)return;
  if(sale.refunded||sale.voided||["REFUNDED","VOIDED","REFUND","VOID"].includes(String(sale.status||"").toUpperCase())){
   await showActionMessage("Sale Cannot Be Deleted","This sale has already been refunded or voided. Please use Refund / Void for transaction changes.");return;
  }
  const ok=await showActionConfirm("Confirm Sale Delete",`Delete sale "${sale.no}"? Stock will be restored and the sale will be removed from Sales History.`,"Yes");
  if(!ok)return;
  try{
   await centralSalesDelete(sale.dbId||sale.id,sale.no);
   const next=(sales||[]).filter(x=>String(x.dbId||x.id||x.no)!==String(sale.dbId||sale.id||sale.no));
   cacheSetJSON("sales",JSON.stringify(next));
   setSales(next);
   await showActionMessage("Sale Deleted",`Sale ${sale.no} was deleted successfully, stock was restored, and the database was synchronized.`);
  }catch(e){console.error("Sale delete failed:",e);await showActionMessage("Sale Delete Failed",professionalDatabaseError(e));}
 };
 const[search,setSearch]=useState("");
 const[viewCustomer,setViewCustomer]=useState(null);
 const q=search.trim().toLowerCase();
 const customerMap=useMemo(()=>new Map((customers||[]).map(c=>[String(c.id),c])),[customers]);
 
 const salesRows=(sales||[]).slice().reverse().filter(s=>{
  if(!q)return true;
  const c=customerMap.get(String(s.customerId));
  return [s.no,s.payment,money(s.total),formatDisplayDateTime(s.date),c?.name,c?.phone,c?.email,c?.vehicleNumber,customerAddressText(c)].filter(Boolean).join(" ").toLowerCase().includes(q);
 });
 const customerAddressLines=c=>[
  c?.buildingNumber,
  c?.streetName,
  c?.additionalStreetName,
  c?.plotIdentification,
  c?.district,
  c?.postalCode,
  c?.city,
  c?.state,
  c?.country
 ].filter(v=>String(v||"").trim());
 return <section className="content">
  <div className="panel payments-history-panel">
   <div className="toolbar payments-toolbar"><div><h3>Payments / Receipt</h3><small>Sales history, receipt PDF and customer email</small></div><div className="payments-search-wrap"><ListSearch value={search} onChange={v=>(e=>setSearch(e.target.value))({target:{value:v}})} placeholder={"Search invoice, customer, phone, email or vehicle..."}/></div></div>
   <div className="payments-tabs-spacer" aria-hidden="true"></div>
   <div className="table payments-table"><table><thead><tr><th>Document</th><th>Date</th><th>Payment Type</th><th>Amount</th><th>Status</th><th>Customer</th><th>Receipt</th><th>Action</th></tr></thead><tbody>{salesRows.length?<PagedRows items={salesRows}>{s=>{const c=customerMap.get(String(s.customerId));const isWalkIn=!c||String(c.name||"").trim().toLowerCase()==="walk-in customer";return <tr key={s.id||s.no}><td><b>{s.no}</b></td><td>{formatDisplayDateTime(s.date)}</td><td>{s.payment||"Cash"}</td><td>{money(s.total)}</td><td><span className={`payment-status ${s.refunded?"refunded":s.voided?"voided":"paid"}`}>{s.refunded?"Refunded":s.voided?"Voided":"Paid"}</span></td><td><div className="payment-customer-cell"><div><b>{c?.name||"Walk-in customer"}</b>{c?.phone&&c.phone!=="-"&&<small>{c.phone}</small>}</div>{!isWalkIn&&<RowAction icon="view" label="View" className="view-customer-button" onClick={()=>setViewCustomer(c)}/>}</div></td><td><span className="actions payment-receipt-actions"><RowAction icon="print" label="Invoice" onClick={()=>printInvoice({...s,customerId:c?.id||s.customerId,customerName:c?.name||s.customerName,customer:c||s.customer},company,customers,settings)}/><RowAction icon="pdf" label="PDF" onClick={()=>downloadReportPDF("Receipt-"+s.no,["Qty","Description","Amount"],(s.items||[]).map(i=>[i.qty,i.name,money(i.price*i.qty)]))}/><RowAction icon="mail" label="Email" onClick={()=>emailReceipt(s)}/></span></td><td>{canDelete&&!s.refunded&&!s.voided?<RowAction icon="delete" label="Delete" danger className="delete-sale-button" onClick={()=>deleteSale(s)}/>:<span className="muted">—</span>}</td></tr>}}</PagedRows> : <tr><td colSpan="8" className="empty">No sales found.</td></tr>}</tbody></table></div>
  </div>
  {viewCustomer&&<div className="customer-view-backdrop" onMouseDown={()=>setViewCustomer(null)}><div className="customer-view-modal" role="dialog" aria-modal="true" aria-labelledby="customer-view-title" onMouseDown={e=>e.stopPropagation()}><div className="customer-view-head"><div><span className="eyebrow">CUSTOMER DETAILS</span><h3 id="customer-view-title">{viewCustomer.name||"Customer"}</h3></div><button type="button" className="customer-view-close" aria-label="Close customer details" onClick={()=>setViewCustomer(null)}>×</button></div><div className="customer-view-grid"><div className="customer-view-field customer-view-field-wide"><span>Address</span><strong>{customerAddressLines(viewCustomer).length?customerAddressLines(viewCustomer).map((line,i)=><React.Fragment key={i}>{line}{i<customerAddressLines(viewCustomer).length-1?<br/>:null}</React.Fragment>):"—"}</strong></div><div className="customer-view-field"><span>Phone Number</span><strong>{viewCustomer.phone||"—"}</strong></div><div className="customer-view-field"><span>Email</span><strong>{viewCustomer.email||"—"}</strong></div><div className="customer-view-field"><span>Vehicle Number</span><strong>{viewCustomer.vehicleNumber||"—"}</strong></div><div className="customer-view-field"><span>Car Brand</span><strong>{viewCustomer.carBrand||"—"}</strong></div><div className="customer-view-field"><span>Customer Code</span><strong>{viewCustomer.code||"—"}</strong></div></div><div className="customer-view-foot"><button type="button" className="secondary" onClick={()=>setViewCustomer(null)}>Close</button></div></div></div>}
 </section>;
}
function RefundVoid({sales,refund,voidSale}){return <section className="content refund-void-page"><div className="panel"><Table cols={["Document","Date","Total","Status","Action"]} rows={sales.slice().reverse().map(s=>[s.no,new Date(s.date).toLocaleString("en-GB"),money(s.total),s.refunded?"Refunded":s.voided?"Voided":"Completed",<span className="actions">{!s.refunded&&!s.voided&&<><button onClick={()=>refund(s.id)}>Refund</button><button onClick={()=>voidSale(s.id)}>Void</button></>}</span>])}/></div></section>}
function Promotions({promos,setPromos,savePromo,products,categories,productGroups,onRefresh,setNotice}){const [listQ,setListQ]=useState("");
 const blank={id:null,name:"",active:true,startDate:"",startTime:"",endDate:"",endTime:"",daysOfWeek:[0,1,2,3,4,5,6],items:[]};
 const[editing,setEditing]=useState(null);
 const openNew=()=>setEditing({...blank});
 const openEdit=p=>setEditing({...blank,...p,items:(p.items||[]).map(i=>({...i})),daysOfWeek:p.daysOfWeek||[0,1,2,3,4,5,6]});
 const toggleProduct=id=>setEditing(e=>{const has=e.items.some(i=>i.productId===id);return {...e,items:has?e.items.filter(i=>i.productId!==id):[...e.items,{productId:id,priceType:"discount",value:0,conditional:false,quantity:0,quantityLimit:0}]}});
 const updateItem=(id,key,val)=>setEditing(e=>({...e,items:e.items.map(i=>i.productId===id?{...i,[key]:val}:i)}));
 const save=async()=>{if(!editing?.name?.trim()){setNotice?.("Enter a promotion name.");return} if(!editing.items.length){setNotice?.("Select at least one product for this promotion.");return}const isEdit=Boolean(editing.id);const ok=await showActionConfirm(isEdit?"Confirm Promotion Update":"Confirm Promotion Save",isEdit?`Update promotion "${editing.name}"?`:`Save promotion "${editing.name}"?`,"Yes");if(!ok)return;try{await savePromo({...editing,daysOfWeek:[...editing.daysOfWeek],items:editing.items.map(i=>({...i,value:Number(i.value||0),quantity:Number(i.quantity||0),quantityLimit:Number(i.quantityLimit||0)}))});setEditing(null);await showActionMessage(isEdit?"Promotion Updated":"Promotion Saved",`Promotion ${isEdit?"updated":"saved"} successfully and synchronized with database.`)}catch(e){await showActionMessage(isEdit?"Promotion Update Failed":"Promotion Save Failed",professionalDatabaseError(e))}};
 const remove=async p=>{if(!p)return;const ok=await showActionConfirm("Confirm Promotion Delete",`Delete promotion "${p.name}"?`,"Yes");if(!ok)return;try{await centralPromotionsRequest("delete",{outlet_id:activeOutletId(),id:Number(p.id)});const next=promos.filter(x=>x.id!==p.id);setPromos(next);cacheSetJSON("promos",JSON.stringify(next));setEditing(null);await showActionMessage("Promotion Deleted","Promotion deleted successfully and synchronized with database.")}catch(e){await showActionMessage("Promotion Delete Failed",professionalDatabaseError(e))}};
 return <section className="promotion-modern">
  <div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Promotions"><DrTool icon="refresh" label="Refresh" onClick={()=>onRefresh?.()}/><DrTool icon="add" label="Add promotion" onClick={openNew}/><DrTool icon="edit" label="Edit" disabled={!editing} onClick={()=>editing&&save()}/><DrTool icon="delete" label="Delete" danger disabled={!editing} onClick={()=>editing&&remove(editing)}/><DrTool icon="help" label="Help" onClick={()=>alert("Promotions can be scheduled by date, time and day, with product-level discounts, fixed prices and quantity conditions.")}/></div>
  <div className="promotion-list-panel"><div className="promotion-list-head"><div><b>{promos.length} promotion(s)</b><small>Promotion rules and schedules</small></div></div>{promos.length?<div className="promotion-table-wrap"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table className="promotion-table"><thead><tr><th></th><th>Name</th><th>Days of week</th><th>Start</th><th>End</th><th>Status</th></tr></thead><tbody>{<PagedRows items={promos} query={listQ}>{p=><tr key={p.id} className={editing?.id===p.id?"selected":""} onClick={()=>setEditing({...blank,...p})} onDoubleClick={()=>openEdit(p)}><td><input type="checkbox" checked={p.active!==false} readOnly/></td><td><b>{p.name}</b><small>{(p.items||[]).length} item(s)</small></td><td>{p.daysOfWeek?.length===7||!p.daysOfWeek?"All days":p.daysOfWeek.map(d=>["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d]).join(", ")}</td><td>{showDate(p.startDate)||"—"} {p.startTime||""}</td><td>{showDate(p.endDate)||"—"} {p.endTime||""}</td><td><span className={p.active===false?"promo-status off":"promo-status"}>{p.active===false?"Disabled":"Enabled"}</span></td></tr>}</PagedRows>}</tbody></table></div>:<div className="promotion-empty"><div className="promotion-empty-icon">◉</div><h3>No promotions</h3><button onClick={openNew}>Create new promotion</button></div>}</div>
  {editing&&<div className="promotion-modal-backdrop" onMouseDown={()=>setEditing(null)}><div className="promotion-modal" onMouseDown={e=>e.stopPropagation()}><div className="promotion-modal-head"><div><span className="eyebrow">PROMOTION MASTER</span><h3>{editing.id?`Edit promotion "${editing.name}"`:"New promotion"}</h3></div><button onClick={()=>setEditing(null)}>×</button></div><div className="promotion-form-top"><label>Promotion name<input autoFocus value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label><label className="toggle-label"><input type="checkbox" checked={editing.active!==false} onChange={e=>setEditing({...editing,active:e.target.checked})}/> Active</label></div><div className="promotion-schedule"><div className="promotion-fieldset"><h4>Schedule</h4><div className="promotion-grid"><label>Start date<DateInput value={editing.startDate} onChange={e=>setEditing({...editing,startDate:e.target.value})}/></label><label>Start time<input type="time" value={editing.startTime} onChange={e=>setEditing({...editing,startTime:e.target.value})}/></label><label>End date<DateInput value={editing.endDate} onChange={e=>setEditing({...editing,endDate:e.target.value})}/></label><label>End time<input type="time" value={editing.endTime} onChange={e=>setEditing({...editing,endTime:e.target.value})}/></label></div><div className="days-row"><b>Days of week</b>{[[0,"Sun"],[1,"Mon"],[2,"Tue"],[3,"Wed"],[4,"Thu"],[5,"Fri"],[6,"Sat"]].map(([d,n])=><label key={d}><input type="checkbox" checked={editing.daysOfWeek.includes(d)} onChange={()=>setEditing(e=>({...e,daysOfWeek:e.daysOfWeek.includes(d)?e.daysOfWeek.filter(x=>x!==d):[...e.daysOfWeek,d]}))}/>{n}</label>)}</div></div></div><div className="promotion-builder"><div className="promotion-product-picker"><h4>Products</h4><DocumentProductPicker products={products} onPick={p=>toggleProduct(p.id)} isChosen={p=>editing.items.some(i=>i.productId===p.id)}/></div><div className="promotion-items"><div className="promotion-items-head"><div><h4>Promotion items</h4><small>{editing.items.length} item(s) added</small></div></div>{editing.items.length?editing.items.map(i=>{const p=products.find(x=>x.id===i.productId);return <div className="promotion-item" key={i.productId}><div className="promotion-item-title"><b>{p?.name||"Product"}</b><button onClick={()=>toggleProduct(i.productId)}>Remove</button></div><div className="promotion-item-grid"><label>Price type<select value={i.priceType} onChange={e=>updateItem(i.productId,"priceType",e.target.value)}><option value="discount">Discount</option><option value="fixed">Fixed price</option></select></label><label>Value<input type="number" min="0" step="0.01" value={i.value} onChange={e=>updateItem(i.productId,"value",e.target.value)}/></label></div><label className="condition-row"><input type="checkbox" checked={!!i.conditional} onChange={e=>updateItem(i.productId,"conditional",e.target.checked)}/> Conditional quantity</label>{i.conditional&&<div className="promotion-item-grid"><label>Required quantity<input type="number" min="1" value={i.quantity||0} onChange={e=>updateItem(i.productId,"quantity",e.target.value)}/></label><label>Apply to next quantity limit<input type="number" min="0" value={i.quantityLimit||0} onChange={e=>updateItem(i.productId,"quantityLimit",e.target.value)}/></label></div>}</div>}) : <div className="promotion-no-items">Select products from the left to add them to this promotion.</div>}</div></div><div className="promotion-modal-foot"><button className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button onClick={save}>Save promotion</button></div></div></div>}
 </section>
}
function Tax({rate,setRate}){const[v,setV]=useState(rate);const saveTax=async()=>{const ok=await showActionConfirm("Confirm Tax Rate Save",`Save tax rate at ${Number(v||0)}%?`,"Yes");if(!ok)return;await setRate(+v);await showActionMessage("Tax Rate Saved",`Tax rate saved successfully and synchronized with database.`)};return <section className="content"><div className="panel narrow"><h3>Tax Configuration</h3><p>Set the default tax rate applied to POS sales.</p><input type="number" value={v} min="0" onChange={e=>setV(e.target.value)}/><button onClick={saveTax}>Save Tax Rate</button></div></section>}
function Loyalty({customers,setCustomers,setNotice}){
 const[search,setSearch]=useState("");
 const[selectedId,setSelectedId]=useState(null);
 const[cardNumber,setCardNumber]=useState("");
 useEffect(()=>{let alive=true;(async()=>{try{const r=await centralLoyaltyRequest("sync",activeOutletId());if(!alive)return;const rows=(r?.customers||[]).map(centralCustomerToApp).filter(Boolean);if(rows.length){cacheSetJSON("customers",JSON.stringify(rows));setCustomers(rows);}}catch(e){console.warn("Loyalty database sync failed",e?.message||e);setNotice?.("Customer loyalty could not be refreshed because the database could not complete the request.");}})();return()=>{alive=false};},[]);
 const ranking=[...customers].sort((a,b)=>Number(b.spend||0)-Number(a.spend||0));
 const visible=ranking.filter(c=>(c.name+" "+(c.phone||"")+" "+(c.loyaltyCard||"")).toLowerCase().includes(search.toLowerCase()));
 const selected=customers.find(c=>c.id===selectedId);
 const selectCustomer=c=>{setSelectedId(c.id);setCardNumber(c.loyaltyCard||"")};
 const saveCard=async()=>{if(!selected)return;const value=cardNumber.trim();const duplicate=customers.some(c=>c.id!==selected.id&&value&&c.loyaltyCard===value);if(duplicate)return;const ok=await showActionConfirm("Confirm Loyalty Card Update",`Update loyalty card for "${selected.name}"?`,"Yes");if(!ok)return;const next=customers.map(c=>c.id===selected.id?{...c,loyaltyCard:value}:c);try{await save("customers",next);setCustomers(next);await showActionMessage("Loyalty Card Updated","Loyalty card updated successfully and synchronized with database.")}catch(e){setNotice?.("Loyalty card could not be updated because the database could not complete the request.")}};
 return <section className="loyalty-modern">
  <div className="loyalty-topbar"><div><div className="eyebrow">CUSTOMER LOYALTY</div><h2>Loyalty</h2><p>Manage loyalty cards and customer reward points.</p></div><div className="loyalty-stats"><div><b>{customers.filter(c=>c.loyaltyCard).length}</b><span>Cards assigned</span></div><div><b>{customers.length}</b><span>Customers</span></div></div></div>
  <div className="loyalty-workspace">
   <div className="loyalty-ranking panel"><div className="loyalty-panel-head"><div><h3>Customer ranking</h3><small>Points are earned at 1 point per RM1 on paid sales.</small></div><ListSearch value={search} onChange={v=>(e=>setSearch(e.target.value))({target:{value:v}})} placeholder={"Search customer or card..."}/></div><div className="loyalty-table-wrap"><table><thead><tr><th>Customer</th><th>Visits</th><th>Spend</th><th>Points</th><th>Loyalty card</th></tr></thead><tbody>{<PagedRows items={visible}>{(c,i)=><tr key={c.id} className={selectedId===c.id?"selected":""} onClick={()=>selectCustomer(c)}><td><span className="loyalty-rank">{i+1}</span><b>{c.name}</b></td><td>{c.visits||0}</td><td>{money(c.spend)}</td><td>{Number(c.loyaltyPoints||0)}</td><td>{c.loyaltyCard||<span className="loyalty-unassigned">Not assigned</span>}</td></tr>}</PagedRows>}</tbody></table>{!visible.length&&<Empty text="No customers found."/>}</div></div>
   <div className="loyalty-card-panel panel"><div className="loyalty-panel-head"><div><h3>Loyalty card</h3><small>One card can be assigned to a customer.</small></div></div>{selected?<><div className="loyalty-selected"><span className="loyalty-avatar">{selected.name.slice(0,1).toUpperCase()}</span><div><b>{selected.name}</b><small>{selected.email||"No email address"}</small><small>Points: <b>{Number(selected.loyaltyPoints||0)}</b></small></div></div><label className="loyalty-card-field">Card number<input value={cardNumber} onChange={e=>setCardNumber(e.target.value)} placeholder="Scan or enter card number"/></label><div className="loyalty-card-actions"><button className="secondary" onClick={async()=>{if(!selected?.loyaltyCard)return;const ok=await showActionConfirm("Confirm Loyalty Card Delete",`Remove the loyalty card from "${selected.name}"?`,"Yes");if(!ok)return;const next=customers.map(c=>c.id===selected.id?{...c,loyaltyCard:""}:c);try{await save("customers",next);setCardNumber("");setCustomers(next);await showActionMessage("Loyalty Card Deleted","Loyalty card deleted successfully and synchronized with database.")}catch(e){setNotice?.("Loyalty card could not be removed because the database could not complete the request.")}}} disabled={!selected.loyaltyCard}>Clear card</button><button onClick={saveCard}>Save card</button></div></>:<div className="loyalty-placeholder">Select a customer to assign or update a loyalty card.</div>}</div>
  </div>
 </section>
}

function Users({users,setUsers,setNotice,activeUser,setCurrentUser}){const [listQ,setListQ]=useState("");
 const[editing,setEditing]=useState(null);const[resetResult,setResetResult]=useState(null);
 const canResetPassword=u=>activeUser?.role==="Administrator"&&String(u.dbId||u.id)!==String(activeUser?.dbId||activeUser?.id)&&String(u.username||"").toLowerCase()!==String(activeUser?.username||"").toLowerCase();
 const resetPassword=async u=>{const ok=await showActionConfirm("Reset Password",`Reset the password for "${u.name}" (${u.username})? A temporary password will be shown once, ${u.name} is signed out on all devices and must choose a new password at the next sign-in.`);if(!ok)return;try{const r=await centralUsersRequest("reset-password",{outlet_id:activeOutletId(),id:Number(u.dbId||u.id)||0});if(!r?.temporary_password)throw new Error("The database did not return a temporary password.");setResetResult({name:u.name,username:u.username,password:r.temporary_password,copied:false})}catch(e){await showActionMessage("Password Reset Failed",String(e?.message||"The password could not be reset."))}};const[showPassword,setShowPassword]=useState(false);const[outlets,setOutlets]=useState([]);const[outletsLoading,setOutletsLoading]=useState(true);const[hrEmployees,setHrEmployees]=useState(null);
 const loadHrEmployees=async()=>{try{const r=await centralUsersRequest("hr-employees",{outlet_id:activeOutletId()});setHrEmployees(r?.available&&Array.isArray(r?.employees)?r.employees:[])}catch(e){console.warn("HR employee list unavailable",e?.message||e);setHrEmployees([])}};
 useEffect(()=>{loadHrEmployees()},[]);
 useEffect(()=>{let alive=true;(async()=>{try{const [ur,or]=await Promise.all([centralUsersRequest("list",{outlet_id:activeOutletId()}),centralOutletsRequest("list")]);if(!alive)return;if(Array.isArray(or?.outlets))setOutlets(or.outlets.filter(x=>x?.active));if(Array.isArray(ur?.users))setUsers(ur.users);}catch(e){console.warn("Users/outlets refresh from Central Database failed",e?.message||e)}finally{if(alive)setOutletsLoading(false)}})();return()=>{alive=false}},[]);
 const blank={name:"",hr_employee_id:"",username:"",role:"Cashier",enabled:true,password:"",permissions:{...CASHIER_PERMISSIONS},outlet_ids:[],default_outlet_id:""};
 const begin=u=>{const ids=Array.isArray(u?.outlet_ids)&&u.outlet_ids.length?u.outlet_ids.map(Number).filter(Boolean):Array.isArray(u?.outlets)?u.outlets.map(x=>Number(x?.id)||0).filter(Boolean):[];const def=Number(u?.default_outlet_id)||ids.find(id=>u?.outlets?.some(x=>Number(x?.id)===id&&x?.is_default))||ids[0]||Number(outlets[0]?.id)||"";loadHrEmployees();setEditing({...u,hr_employee_id:u?.hr_employee_id?String(u.hr_employee_id):"",password:"",permissions:{...CASHIER_PERMISSIONS,...(u.permissions||{}),...(u.role==="Administrator"?ALL_PERMISSIONS:{})},outlet_ids:ids,default_outlet_id:def});setShowPassword(false)};
 const startAdd=()=>{loadHrEmployees();const first=Number(outlets[0]?.id)||"";setEditing({...blank,outlet_ids:first?[first]:[],default_outlet_id:first});setShowPassword(false)};
 const toggleOutlet=id=>{const n=Number(id);setEditing(cur=>{if(!cur)return cur;const ids=Array.isArray(cur.outlet_ids)?cur.outlet_ids.map(Number):[];const next=ids.includes(n)?ids.filter(x=>x!==n):[...ids,n];const def=next.includes(Number(cur.default_outlet_id))?cur.default_outlet_id:(next[0]||"");return {...cur,outlet_ids:next,default_outlet_id:def}})};
 const saveUser=async()=>{if(hrEmployees?.length&&!editing.id&&!editing.hr_employee_id){alert("Select the staff name registered in HR Management.");return}if(!editing?.name?.trim()||!editing?.username?.trim()||(!editing.id&&!editing.password)){alert("Name, username and password are required.");return}const assigned=Array.isArray(editing.outlet_ids)?editing.outlet_ids.map(Number).filter(Boolean):[];if(!assigned.length){alert("Please assign at least one outlet to this user.");return}const def=Number(editing.default_outlet_id)||assigned[0];if(!assigned.includes(def)){alert("Default outlet must be one of the assigned outlets.");return}const isEdit=Boolean(editing.id);const next={...editing,hr_employee_id:Number(editing.hr_employee_id)||0,name:editing.name.trim(),username:editing.username.trim().toLowerCase(),password:editing.password||"",outlet_ids:assigned,default_outlet_id:def,permissions:editing.role==="Administrator"?{...ALL_PERMISSIONS}:{...editing.permissions}};const ok=await showActionConfirm(isEdit?"Confirm User Update":"Confirm User Save",isEdit?`Update user "${next.name}"?`:`Save user "${next.name}"?`);if(!ok)return;try{const r=await centralUsersRequest("save",{outlet_id:activeOutletId(),user:next});const saved=r?.user;if(!saved)throw new Error("Central Database did not return the saved user.");const out=next.id?users.map(u=>String(u.id)===String(next.id)||String(u.dbId||"")===String(saved.dbId||"")?{...u,...saved}:u):[...users,saved];setUsers(out);cacheSetJSON("users",JSON.stringify(out));if(activeUser&&((saved.id&&String(activeUser.id)===String(saved.id))||String(activeUser.username||"").toLowerCase()===saved.username)){setCurrentUser(saved);save("activeUser",saved)}setEditing(null);await showActionMessage(isEdit?"User Updated":"User Saved",`User ${isEdit?"updated":"saved"} successfully and synchronized with database.`)}catch(e){const msg=String(e?.message||"").trim();await showActionMessage(isEdit?"User Update Failed":"User Save Failed",msg?`The database could not complete the user request. ${msg}`:"The database could not complete the user request. Please check the information and try again.");}};
 const remove=async u=>{if(u.role==="Administrator"&&users.filter(x=>x.role==="Administrator"&&x.enabled).length<=1){alert("At least one enabled Administrator must remain.");return}const ok=await showActionConfirm("Confirm User Delete",`Delete user "${u.name}"?`);if(!ok)return;try{await centralUsersRequest("delete",{outlet_id:activeOutletId(),id:Number(u.dbId||u.id)||0});const next=users.filter(x=>String(x.id)!==String(u.id)&&String(x.dbId||"")!==String(u.dbId||u.id));setUsers(next);cacheSetJSON("users",JSON.stringify(next));await showActionMessage("User Deleted","User deleted successfully and synchronized with database.")}catch(e){const msg=String(e?.message||"").trim();await showActionMessage("User Delete Failed",msg?`The user could not be deleted. ${msg}`:"The database could not complete the user request. Please try again.");}};
 const outletNames=u=>{const list=Array.isArray(u?.outlets)?u.outlets:[];return list.length?list.map(x=>x.outlet_code||x.outlet_name).join(", "):"—"};
 return <section className="users-modern"><div className="dr-toolbar dr page-dr-toolbar" role="toolbar" aria-label="Users"><DrTool icon="add" label="Add user" onClick={startAdd}/></div>
 <div className="users-role-note"><b>Administrator</b><span>Full access to all functions.</span><b>Cashier</b><span>POS-focused access with controlled Management permissions.</span></div>
 <div className="users-table panel"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table><thead><tr><th>User</th><th>Username</th><th>Role</th><th>Outlet(s)</th><th>Status</th><th>Management access</th><th>Actions</th></tr></thead><tbody>{<PagedRows items={users} query={listQ}>{u=><tr key={u.id}><td><b>{u.name}</b></td><td>{u.username}</td><td><span className={"role-badge "+u.role.toLowerCase()}>{u.role}</span></td><td>{outletNames(u)}</td><td><span className={u.enabled?"status-on":"status-off"}>{u.enabled?"Enabled":"Disabled"}</span></td><td>{u.role==="Administrator"?"Full access":PERMISSION_KEYS.filter(k=>u.permissions?.[k]).length+" permissions"}</td><td><button onClick={()=>begin(u)}>Edit</button>{canResetPassword(u)&&<button onClick={()=>resetPassword(u)}>Reset password</button>}{String(u.dbId||u.id)!==String(activeUser?.dbId||activeUser?.id)&&<button className="danger" onClick={()=>remove(u)}>Delete</button>}</td></tr>}</PagedRows>}</tbody></table></div>
 {resetResult&&<div className="users-modal-backdrop"><div className="users-modal users-reset-modal" role="dialog" aria-modal="true" aria-labelledby="users-reset-title"><div className="users-modal-head"><div><div className="eyebrow">PASSWORD RESET</div><h3 id="users-reset-title">Temporary password</h3></div><button type="button" aria-label="Close" onClick={()=>setResetResult(null)}>×</button></div><div className="users-reset-body"><p>Give this temporary password to <b>{resetResult.name}</b> ({resetResult.username}). It is shown only now and cannot be viewed again.</p><div className="users-reset-code"><code>{resetResult.password}</code><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(resetResult.password);setResetResult(r=>r&&{...r,copied:true})}catch{}}}>{resetResult.copied?"Copied":"Copy"}</button></div><p className="users-reset-note">At the next sign-in {resetResult.name} must choose a new password of at least 4 characters.</p></div><div className="users-reset-actions"><button type="button" className="primary" onClick={()=>setResetResult(null)}>Done</button></div></div></div>}
 {editing&&<div className="users-modal-backdrop"><div className="users-modal users-modal-outlet-aware"><div className="users-modal-head"><div><div className="eyebrow">USER ACCOUNT</div><h3>{editing.id?"Edit user":"Add user"}</h3></div><button onClick={()=>setEditing(null)}>×</button></div><div className="users-form-grid"><label>Name{hrEmployees?.length?<select value={editing.hr_employee_id||""} onChange={e=>{const emp=hrEmployees.find(x=>String(x.id)===e.target.value);setEditing({...editing,hr_employee_id:e.target.value,name:emp?emp.full_name:(editing.id?editing.name:"")})}}><option value="">{editing.id&&!editing.hr_employee_id&&editing.name?`${editing.name} (not linked to HR)`:"Select HR employee"}</option>{hrEmployees.filter(x=>x.active||String(x.id)===String(editing.hr_employee_id)).map(x=>{const taken=x.user_id&&String(x.user_id)!==String(editing.dbId||editing.id||"");return <option key={x.id} value={x.id} disabled={!!taken}>{x.staff_code} — {x.full_name}{taken?` (linked to ${x.linked_username||"another user"})`:""}</option>})}</select>:<input value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} placeholder={hrEmployees===null?"Loading HR employees…":"No HR employees registered yet"}/>}</label><label>Username<input name="sp-new-username" autoComplete="off" value={editing.username} onChange={e=>setEditing({...editing,username:e.target.value})}/></label><label>Role<select value={editing.role} onChange={e=>setEditing({...editing,role:e.target.value,permissions:e.target.value==="Administrator"?{...ALL_PERMISSIONS}:{...CASHIER_PERMISSIONS}})}><option>Administrator</option><option>Manager</option><option>Cashier</option><option>Staff</option></select></label><label>Password<div className="password-input"><input type={showPassword?"text":"password"} name="sp-new-password" autoComplete="new-password" value={editing.password||""} onChange={e=>setEditing({...editing,password:e.target.value})} placeholder={editing.id?"Leave unchanged":"Enter password"}/><button type="button" onClick={()=>setShowPassword(!showPassword)}>{showPassword?"Hide":"Show"}</button></div></label><label className="user-enabled">Enabled<input type="checkbox" checked={!!editing.enabled} onChange={e=>setEditing({...editing,enabled:e.target.checked})}/></label></div>
 <div className="user-outlet-section"><div className="user-outlet-section-head"><div><h4>Outlet Access</h4><p>Assign the outlets this user is allowed to access. Select one as the default outlet.</p></div>{outletsLoading&&<span className="user-outlet-loading">Loading outlets…</span>}</div><div className="user-outlet-grid">{outlets.map(o=>{const checked=(editing.outlet_ids||[]).map(Number).includes(Number(o.id));return <label key={o.id} className={checked?"user-outlet-option selected":"user-outlet-option"}><input type="checkbox" checked={checked} onChange={()=>toggleOutlet(o.id)}/><span><b>{o.outlet_code}</b><small>{o.outlet_name}</small></span></label>})}{!outletsLoading&&!outlets.length&&<div className="user-outlet-empty">No active outlets are available. Create an active outlet in Outlet Management first.</div>}</div><label className="user-default-outlet">Default outlet<select value={editing.default_outlet_id||""} onChange={e=>setEditing({...editing,default_outlet_id:Number(e.target.value)||""})} disabled={!editing.outlet_ids?.length}>{(editing.outlet_ids||[]).map(id=>{const o=outlets.find(x=>Number(x.id)===Number(id));return o?<option key={o.id} value={o.id}>{o.outlet_code} — {o.outlet_name}</option>:null})}</select></label></div>
 <h4>Permissions</h4><div className="permission-grid">{PERMISSION_KEYS.map(k=><label key={k} className={editing.role==="Administrator"?"permission-locked":""}><input type="checkbox" checked={editing.role==="Administrator"||!!editing.permissions?.[k]} disabled={editing.role==="Administrator"} onChange={e=>setEditing({...editing,permissions:{...editing.permissions,[k]:e.target.checked}})}/><span>{PERMISSION_LABELS[k]}</span></label>)}</div><div className="users-modal-actions"><button className="settings-cancel" onClick={()=>setEditing(null)}>Cancel</button><button className="settings-save" onClick={saveUser}>✓ Save user</button></div></div></div>}
 </section>
}

function Settings({settings,setSettings,businessDay,toggleBusiness,taxRate,setTaxRate,company,onCancel,customerDisplayTerminal,setCustomerDisplayTerminal}){
 const [terminalDraft,setTerminalDraft]=useState(()=>deepMerge(customerDisplayDefaults(),customerDisplayTerminal||{}));
 useEffect(()=>setTerminalDraft(deepMerge(customerDisplayDefaults(),customerDisplayTerminal||{})),[customerDisplayTerminal]);
 const [tab,setTab]=useState("General");
 const [printTab,setPrintTab]=useState("Printer selection");
 const [hwTab,setHwTab]=useState("Printers");
const hwTabs=["Printers","Paper Size","Remote Print",...(hwCan("accessRemotePc")?["Remote PC"]:[]),...(hwCan("viewHardwareDevices")?["Device Status"]:[]),"History"];
 const [printOperation,setPrintOperation]=useState("receipt");
 const [draft,setDraft]=useState(settings);
 const [notice,setNotice]=useState("");
 useEffect(()=>setDraft(settings),[settings]);
 useEffect(()=>{if(!notice)return;const ms=Math.max(1,Number(settings?.general?.messageDuration||5))*1000;const t=setTimeout(()=>setNotice(""),ms);return()=>clearTimeout(t)},[notice,settings?.general?.messageDuration]);
 const patch=(section,key,value)=>setDraft(d=>({...d,[section]:{...d[section],[key]:value}}));
 const patchNested=(section,key,value)=>setDraft(d=>({...d,[section]:{...d[section],buttonBar:{...d[section].buttonBar,[key]:value}}}));
 const backup=async(auto=false)=>{try{const r=await centralDatabaseRequest("backup",{outlet_id:activeOutletId()});const snapshot=r?.snapshot;if(!snapshot)throw new Error("The database did not return a backup snapshot.");const fileName=r?.file_name||("SP-Manager-SQL-Backup-"+new Date().toISOString().replace(/[:.]/g,"-")+".json");if(!auto){const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),500);setDraft(d=>({...d,database:{...d.database,lastBackup:new Date().toISOString()}}));setNotice("SQL database backup exported successfully.");}return snapshot;}catch(e){if(!auto)setNotice("Database backup could not be completed. Please check the database connection.");throw e;}};
 const showRestoreGuidance=()=>showActionMessage("Restore SQL database","Contact your server administrator to restore the backup into a separate staging database using the server restore tool. Verify the restored records before switching the application to that database.");
 const tabs=["General","Order & payment","Products","Documents","Weighing scale","Customer display","Email","Print","Hardware","Database","License","About"];
 const Toggle=({checked,onChange})=><input type="checkbox" checked={!!checked} onChange={e=>onChange(e.target.checked)}/>;
 const general=draft.general||{},order=draft.order||{},prod=draft.products||{},doc=draft.documents||{},w=draft.weighing||{},cd=draft.customerDisplay||{},email=draft.email||{},pr=draft.print||{},db=draft.database||{},hw=draft.hardware||{};
 const prt=pr;
 const [hardwareStatus,setHardwareStatus]=useState(null); const [printers,setPrinters]=useState([]); const [hardwareRefreshing,setHardwareRefreshing]=useState(false); const [autoStartInstalling,setAutoStartInstalling]=useState(false);
 const [printSettingsOpen,setPrintSettingsOpen]=useState(false);
 const [printDialogTab,setPrintDialogTab]=useState("General");
 const [printSettingsSnapshot,setPrintSettingsSnapshot]=useState(null);
 const openPrintSettings=(key)=>{setPrintOperation(key);setPrintDialogTab("General");setPrintSettingsSnapshot({print:JSON.parse(JSON.stringify(pr||{})),hardware:JSON.parse(JSON.stringify(hw||{}))});setPrintSettingsOpen(true)};
 const cancelPrintSettings=()=>{if(printSettingsSnapshot){setDraft(d=>({...d,print:printSettingsSnapshot.print,hardware:printSettingsSnapshot.hardware}))}setPrintSettingsOpen(false);setPrintSettingsSnapshot(null)};
 const savePrintSettingsDialog=()=>{setPrintSettingsOpen(false);setPrintSettingsSnapshot(null);setNotice("Printer settings updated. Click Save to apply the changes.")};
 const revertPrintSettings=()=>{if(printSettingsSnapshot){setDraft(d=>({...d,print:printSettingsSnapshot.print,hardware:printSettingsSnapshot.hardware}));setNotice("Previously saved printer settings restored.")}};
 const refreshHardware=async(showLoading=false)=>{if(showLoading)setHardwareRefreshing(true);const base=hw.agentUrl||"http://127.0.0.1:18765";try{const x=await hardwareRequestLocal(base,"/status");setHardwareStatus(x);const p=await hardwareRequestLocal(base,"/printers");setPrinters(normalizePrinterList(p));return x}catch(e){setHardwareStatus({connected:false,agentDetected:false,autoStartInstalled:false,printers:[]});setPrinters([]);throw e}finally{if(showLoading)setHardwareRefreshing(false)}};
 // Latest Local Agent version = the agent published with this web app (read from its $AgentVersion line).
 const [latestAgentVersion,setLatestAgentVersion]=useState("");
 useEffect(()=>{if(tab!=="Hardware"||latestAgentVersion)return;let alive=true;fetch(new URL((import.meta.env.BASE_URL||"/")+"sp-manager-agent/agent.ps1",window.location.origin).href,{cache:"no-store"}).then(r=>r.ok?r.text():"").then(t=>{const m=String(t).match(/\$AgentVersion\s*=\s*'([0-9.]+)'/);if(alive&&m)setLatestAgentVersion(m[1])}).catch(()=>{});return()=>{alive=false}},[tab,latestAgentVersion]);
 const agentVersionOlder=(a,b)=>{const x=String(a||"").split(".").map(n=>parseInt(n,10)||0),y=String(b||"").split(".").map(n=>parseInt(n,10)||0);for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)<(y[i]||0)}return false};
 const agentUpdateAvailable=!!(hardwareStatus?.connected&&hardwareStatus?.version&&latestAgentVersion&&agentVersionOlder(hardwareStatus.version,latestAgentVersion));
 const installAutoStart=async()=>{setAutoStartInstalling(true);const base=hw.agentUrl||"http://127.0.0.1:18765";try{if(!hardwareStatus?.connected||agentUpdateAvailable){const a=document.createElement("a");a.href=new URL((import.meta.env.BASE_URL||"/")+"RESTART-SP-MANAGER-LOCAL-AGENT.bat",window.location.origin).href;a.download="RESTART-SP-MANAGER-LOCAL-AGENT.bat";document.body.appendChild(a);a.click();a.remove();setNotice(agentUpdateAvailable?"Local Agent v"+latestAgentVersion+" installer downloaded. Run the BAT file once on this Windows POS computer to update from v"+hardwareStatus.version+".":"Local Agent installer downloaded. Run the BAT file once on this Windows POS computer.");return}await hardwareRequestLocal(base,"/install-autostart",{});const x=await hardwareRequestLocal(base,"/status");setHardwareStatus(x);setNotice("Local Agent Auto-start + Auto-restart installed successfully.")}catch(e){setNotice("Local Agent install failed: "+e.message)}finally{setAutoStartInstalling(false)}};
 // The agent status panel already shows "Agent not detected"; a message appears once when the tab opens and
 // when Refresh is pressed, not on every 5-second check.
 const agentErrorText=e=>/failed to fetch|networkerror|load failed|abort/i.test(String(e?.message||""))?"SP-Manager Local Agent is not running on this computer (or the browser blocked it). Start the agent (RESTART-SP-MANAGER-LOCAL-AGENT.bat or Install), then press Refresh.":"Could not load Windows printers: "+(e?.message||e);
 useEffect(()=>{if(tab!=="Hardware"&&tab!=="Print")return;refreshHardware(true).catch(e=>setNotice(agentErrorText(e)));const id=setInterval(()=>refreshHardware().catch(()=>{}),5000);return()=>clearInterval(id)},[tab,hw.agentUrl]);
 const hardwareRequestLocal=async(base,path,body)=>{const r=await fetch(String(base||"http://127.0.0.1:18765").replace(/\/$/,"")+path,{method:body?"POST":"GET",headers:agentHeaders(),body:body?JSON.stringify(body):undefined});let data=null;try{data=await r.json()}catch{};if(!r.ok)throw Error((data&&data.error)||("HTTP "+r.status));return data||{ok:true}};
 const terminalChanged=()=>JSON.stringify(deepMerge(customerDisplayDefaults(),customerDisplayTerminal||{}))!==JSON.stringify(deepMerge(customerDisplayDefaults(),terminalDraft||{}));
 const save=async()=>{const ok=await showActionConfirm("Confirm Settings Save","Save all current settings changes?","Yes");if(!ok)return;try{await setSettings(draft)}catch(e){setNotice("Settings could not be saved because the database could not complete the request.");return}
  // The Customer Display — Network fields (API Base URL, IDs) are part of the pairing; save them too when they changed.
  if(terminalChanged()&&!await syncTerminalPairing()){await showActionMessage("Settings Saved","Settings were saved, but the Customer Display pairing was not. See the message at the top of the page.");return}
  await showActionMessage("Settings Saved","Settings saved successfully and synchronized with database.")};
 const testPrinter=()=>{const printer=pr.printerReceipt||hw.printer||pr.printer||"";if(!printer){setNotice("Select a receipt printer before printing the test page.");return}hardwareRequestLocal(hw.agentUrl,"/print",{printer,text:(pr.header?pr.header+"\n":"")+"SP-Manager\nPrinter test\n"+(pr.footer||"")+"\n",copies:Number(pr.copies||1),options:{printerType:pr.printerType,paperSize:pr.paperSize,charactersPerLine:pr.charactersPerLine,rightToLeft:pr.rightToLeft,feedLines:pr.feedLines,cutPaper:pr.cutPaper,printBitmap:pr.printBitmap,richFormatting:pr.richFormatting,printBarcode:pr.printBarcode,printLogoFullWidth:pr.printLogoFullWidth,alignment:pr.alignment,codePage:pr.codePage,characterSet:pr.characterSet,marginTop:pr.marginTop,marginRight:pr.marginRight,marginBottom:pr.marginBottom,marginLeft:pr.marginLeft,fontFamily:pr.fontFamily,fontSize:pr.fontSize}}).then(()=>setNotice("Printer test sent successfully.")).catch(e=>setNotice("Printer test failed: "+e.message))};
 const testDrawer=()=>hardwareRequestLocal(hw.agentUrl,"/cash-drawer",{printer:hw.cashDrawerPrinter||hw.printer||pr.printer,bytes:hw.cashDrawerPulse||[27,112,0,25,250]}).then(()=>setNotice("Cash drawer test sent successfully.")).catch(e=>setNotice("Cash drawer test failed: "+e.message));
 // Closes the Customer Display window on the second monitor now, and says what the Local Agent found (helps to check auto-close).
 const closeDisplay=async()=>{const base=hw.agentUrl||"http://127.0.0.1:18765";let version="?";try{version=(await hardwareRequestLocal(base,"/status"))?.version||"?"}catch{}
  try{const r=await hardwareRequestLocal(base,"/display-window/close",{});setNotice(Number(r?.closed||0)>0?`Customer display closed (Local Agent v${version}).`:`No customer display window opened by the Local Agent was found (Local Agent v${version}). A display opened another way (shortcut, bookmark or browser tab) cannot be closed by SP-Manager.`)}
  catch(e){setNotice(/404|not found/i.test(String(e?.message))?`This Local Agent (v${version}) cannot close the customer display. Install Local Agent 1.4.2 or newer (RESTART-SP-MANAGER-LOCAL-AGENT.bat).`:"Close customer display failed: "+(e?.message||e))}};
 const testDisplay=()=>{const mode=cd.secondaryMonitor?"secondary":String(hw.customerDisplayMode||"COM").toLowerCase();const payload={port:cd.comPort||hw.customerDisplayPort,baud:Number(cd.baudRate||hw.customerDisplayBaud||9600),dataBits:Number(cd.dataBits||8),stopBits:Number(cd.stopBits||1),line1:cd.topLine||hw.customerDisplayTop||"WELCOME!",line2:cd.bottomLine||hw.customerDisplayBottom||"",chars:Number(cd.characters||20),mode,companyName:company?.name||"Shining Pearl Tinted",logo:company?.loginLogo||company?.logo||"",items:[],total:0,currency:"RM"};const request=mode==="secondary"?hardwareRequestLocal(hw.agentUrl,"/display-window",payload):hardwareRequestLocal(hw.agentUrl,"/display",payload);request.then(result=>setNotice(mode==="secondary"?(result?.details?.windowFound===false?"Customer display opened on monitor 2, but the browser window handle was not detected. Check the second monitor.":"Customer display opened on the secondary monitor successfully."):"Customer display test sent successfully.")).catch(e=>setNotice("Customer display test failed: "+e.message));};
 const openNetworkDisplay=()=>{const base=String(import.meta.env.BASE_URL||"/").replace(/\/$/,"");const id=encodeURIComponent(terminalDraft?.displayId||"CD-001");const key=encodeURIComponent(terminalDraft?.displayKey||"");window.open(`${window.location.origin}${base}/customer-display/?display=${id}&key=${key}`,"_blank","noopener,noreferrer")};
 const uploadDisplayImage=e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){return}if(file.size>6*1024*1024){return}const reader=new FileReader();reader.onload=async()=>{const imageData=String(reader.result||"");try{const ok=await showActionConfirm("Confirm Customer Display Image Save",`Save the selected image (${file.name}) to database?`,"Yes");if(!ok){e.target.value="";return}const r=await customerDisplayRequest("/customer-display.php?action=image",{method:"POST",body:JSON.stringify({display_code:terminalDraft?.displayId||"CD-001",image_data:imageData})});if(r?.ok){window.dispatchEvent(new Event("sp-display-image-updated"));await showActionMessage("Customer Display Image Saved","Customer Display image was saved successfully and synchronized with database.")}else setNotice("Unable to save Customer Display image to database.")}catch(err){setNotice("Image upload failed: "+String(err?.message||err))}finally{e.target.value=""}};reader.readAsDataURL(file)};
 // Saves the Customer Display pairing (API Base URL, terminal and display IDs). Returns true when saved.
const syncTerminalPairing=async()=>{try{const t={...customerDisplayDefaults(),...(terminalDraft||{}),outletId:String(activeOutletId())};const result=await customerDisplayRequest("/customer-display.php?action=terminal",{method:"POST",body:JSON.stringify(t)});const saved={...t,displayKey:String(result?.data?.displayKey||"")};await setCustomerDisplayTerminal(saved);setTerminalDraft(saved);return true}catch(e){const msg=String(e?.message||e);const clash=/already (assigned|has a Customer Display) .*another outlet/i.test(msg);const d=customerDisplayDefaults();setNotice("Terminal pairing could not be saved: "+msg+(clash?` Terminal ID and Customer Display ID must be unique for each outlet — for example ${d.terminalId}.`:""));return false}};
const saveTerminalPairing=async()=>{const ok=await showActionConfirm("Confirm Terminal Pairing Save","Save the Customer Display terminal pairing and synchronize it with database?","Yes");if(!ok)return;if(await syncTerminalPairing())await showActionMessage("Terminal Pairing Saved","Terminal and Customer Display pairing was saved successfully and synchronized with database.")};

 const buttonLabels={search:"Search",transfer:"Transfer",customer:"Customer",discount:"Discount",comment:"Comment",newSale:"New sale",refund:"Refund",cashDrawer:"Cash drawer",serviceType:"Service type",orderName:"Order name"};
 const printTabs=["Printer selection","Customize receipt","Localize receipt text","Print templates"];
 const printOperations=[["receipt","Print receipt","printerReceipt"],["creditPayments","Print credit payments","printerCreditPayments"],["lockedSale","Print locked sale","printerLockedSale"],["kitchenTicket","Print kitchen ticket","printerKitchenTicket"],["serviceMessages","Print service messages","printerServiceMessages"]];
 const printerForOperation=(key)=>pr[key]||pr.printer||hw.printer||"";
 const localize=pr.localize||{};
 const updateLocalize=(key,value)=>setDraft(d=>({...d,print:{...d.print,localize:{...(d.print?.localize||{}),[key]:value}}}));
 return <section className="settings-page"><div className="settings-shell">
  <aside className="settings-nav"><div className="settings-title">Settings</div>{tabs.map(t=><button key={t} className={tab===t?"active":""} onClick={()=>setTab(t)}>{t}</button>)}</aside>
  <div className="settings-main">
   <Toast message={notice} onClose={()=>setNotice("")} duration={Math.max(1,Number(settings?.general?.messageDuration||5))*1000}/>
   {tab==="General"&&<>
    <h2>Application style</h2><div className="settings-grid">
     <Field label="Language"><select value={general.language||"English"} onChange={e=>patch("general","language",e.target.value)}><option>English</option><option>Bahasa Melayu</option></select></Field>
     <Field label="Writing direction"><select value={general.direction||"ltr"} onChange={e=>patch("general","direction",e.target.value)}><option value="ltr">Left to right</option><option value="rtl">Right to left</option></select></Field>
     <Field label="Color scheme"><select value={general.colorScheme||"Light"} onChange={e=>patch("general","colorScheme",e.target.value)}>{["Dark","Light","Dimmed","High contrast","Gray","Night"].map(x=><option key={x}>{x}</option>)}</select></Field>
     <Field label="Layout"><select value={general.layout||"Visual"} onChange={e=>patch("general","layout",e.target.value)}><option>Visual</option><option>Standard</option></select></Field>
     <Field label="Number of rows / columns"><div className="settings-pair"><input type="number" min="1" max="12" value={general.rows??5} onChange={e=>patch("general","rows",Number(e.target.value))}/><span>/</span><input type="number" min="1" max="12" value={general.columns??5} onChange={e=>patch("general","columns",Number(e.target.value))}/></div></Field>
     <Field label="Enable virtual keyboard"><Toggle checked={general.virtualKeyboard} onChange={v=>patch("general","virtualKeyboard",v)}/></Field>
     <Field label="Zoom"><select value={general.zoom??100} onChange={e=>patch("general","zoom",Number(e.target.value))}>{[80,90,100,110,125].map(x=><option value={x} key={x}>{x}%</option>)}</select></Field>
    </div>
    <h2>Messages</h2><div className="settings-grid"><Field label={'Show "Close" button'}><Toggle checked={general.showClose} onChange={v=>patch("general","showClose",v)}/></Field><Field label="Click to close"><Toggle checked={general.clickToClose} onChange={v=>patch("general","clickToClose",v)}/></Field><Field label="Slide in"><Toggle checked={general.slideIn} onChange={v=>patch("general","slideIn",v)}/></Field><Field label="Message duration (sec.)"><input type="number" min="1" max="60" value={general.messageDuration??5} onChange={e=>patch("general","messageDuration",Number(e.target.value))}/></Field><Field label="Position"><select value={general.messagePosition||"Top"} onChange={e=>{patch("general","messagePosition",e.target.value);patch("general","notificationPosition",e.target.value)}}><option>Top</option><option>Bottom</option></select></Field></div>
    <h2>Business day</h2><div className="settings-grid"><Field label="Show cash in on application start"><Toggle checked={general.showCashIn} onChange={v=>patch("general","showCashIn",v)}/></Field><Field label="Select business day on application start"><Toggle checked={general.selectBusinessDay} onChange={v=>patch("general","selectBusinessDay",v)}/></Field></div><div className="settings-business"><b>Current business day:</b> {showDate(businessDay.date||localDate())} · {businessDay.open?"Open":"Closed"}<button onClick={toggleBusiness}>{businessDay.open?"Close business day":"Open business day"}</button></div>
    <h2>Button bar</h2><p className="settings-help">Select actions to appear in the POS button bar. This follows SP-Manager's visual-layout button-bar concept.</p><div className="settings-check-grid">{Object.entries(general.buttonBar||{}).map(([k,v])=><label key={k}><input type="checkbox" checked={!!v} onChange={e=>patchNested("general",k,e.target.checked)}/>{buttonLabels[k]||k}</label>)}</div>
   </>}
   {tab==="Order & payment"&&<>
    <h2>Basic operations</h2><div className="settings-grid"><Field label="Use floor plans"><Toggle checked={order.floorPlans} onChange={v=>patch("order","floorPlans",v)}/></Field><Field label="Sounds"><Toggle checked={order.sounds} onChange={v=>patch("order","sounds",v)}/></Field><Field label="Navigation sound (Visual layout only)"><Toggle checked={order.soundNavigation} onChange={v=>patch("order","soundNavigation",v)}/></Field><Field label="Item added sound"><Toggle checked={order.soundItemAdded} onChange={v=>patch("order","soundItemAdded",v)}/></Field><Field label="Item not found sound"><Toggle checked={order.soundItemNotFound} onChange={v=>patch("order","soundItemNotFound",v)}/></Field><Field label="Default product search"><select value={order.defaultSearch||"Name"} onChange={e=>patch("order","defaultSearch",e.target.value)}>{["All fields","Barcode","Code","Name"].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Show search options"><Toggle checked={order.showSearchOptions} onChange={v=>patch("order","showSearchOptions",v)}/></Field><Field label="Default quantity"><input type="number" min="1" step="1" value={order.defaultQuantity??1} onChange={e=>patch("order","defaultQuantity",Math.max(1,Number(e.target.value)))}/></Field><Field label="Default discount type"><select value={order.defaultDiscountType||"Percentage"} onChange={e=>patch("order","defaultDiscountType",e.target.value)}><option>Percentage</option><option>Fixed</option></select></Field><Field label="Separate row for each item"><Toggle checked={order.separateRow} onChange={v=>patch("order","separateRow",v)}/></Field><Field label="Prevent sale below cost price"><Toggle checked={order.preventSaleBelowCost} onChange={v=>patch("order","preventSaleBelowCost",v)}/></Field><Field label="Prevent negative inventory"><Toggle checked={order.preventNegativeInventory} onChange={v=>patch("order","preventNegativeInventory",v)}/></Field><Field label="Single user"><Toggle checked={order.singleUser} onChange={v=>patch("order","singleUser",v)}/></Field></div>
    <h2>Payment</h2><div className="settings-grid"><Field label="Show items on payment form"><Toggle checked={order.showItemsOnPayment} onChange={v=>patch("order","showItemsOnPayment",v)}/></Field><Field label="Display receipt print dialog"><Toggle checked={order.showReceiptDialog} onChange={v=>patch("order","showReceiptDialog",v)}/></Field><Field label="Default due date (days)"><input type="number" min="0" value={order.defaultDueDate??0} onChange={e=>patch("order","defaultDueDate",Math.max(0,Number(e.target.value)))}/></Field><Field label="Merge items on receipt"><Toggle checked={order.mergeItemsOnReceipt} onChange={v=>patch("order","mergeItemsOnReceipt",v)}/></Field><Field label="Single item discount allowed"><Toggle checked={order.singleItemDiscount} onChange={v=>patch("order","singleItemDiscount",v)}/></Field><Field label="Shortcut keys payment confirmation"><Toggle checked={order.shortcutPaymentConfirmation} onChange={v=>patch("order","shortcutPaymentConfirmation",v)}/></Field><Field label="Number of payment type rows"><input type="number" min="0" max="10" value={order.paymentRows??0} onChange={e=>patch("order","paymentRows",Math.max(0,Number(e.target.value)))}/></Field></div>
    <h2>Void items</h2><div className="settings-grid"><Field label="Require reason on void"><Toggle checked={order.requireVoidReason} onChange={v=>patch("order","requireVoidReason",v)}/></Field><Field label="Track unconfirmed voided items"><Toggle checked={order.trackUnconfirmedVoids} onChange={v=>patch("order","trackUnconfirmedVoids",v)}/></Field></div>
    <h2>Advanced</h2><div className="settings-grid"><Field label="Reset order number on day close"><Toggle checked={order.resetOrderNumberOnClose} onChange={v=>patch("order","resetOrderNumberOnClose",v)}/></Field><Field label="Show all occupied tables in floor plans"><Toggle checked={order.showAllOccupiedTables} onChange={v=>patch("order","showAllOccupiedTables",v)}/></Field></div>
   </>}
   {tab==="Products"&&<><h2>Products</h2><div className="settings-grid"><Field label="Display and print items with tax included"><Toggle checked={prod.taxInclusive} onChange={v=>patch("products","taxInclusive",v)}/></Field><Field label="Discount apply rule"><select value={prod.discountRule||"After tax"} onChange={e=>patch("products","discountRule",e.target.value)}><option>Before tax</option><option>After tax</option></select></Field><Field label="Sorting"><select value={prod.sorting||"Name"} onChange={e=>patch("products","sorting",e.target.value)}><option>Name</option><option>Code</option></select></Field><Field label="Allow negative price"><Toggle checked={prod.allowNegativePrice} onChange={v=>patch("products","allowNegativePrice",v)}/></Field><Field label="Default tax rate"><input type="number" min="0" step="0.01" value={taxRate} onChange={e=>{const v=Math.max(0,Number(e.target.value));setTaxRate(v);save("taxRate",v)}}/></Field><Field label="Cost price based markup"><Toggle checked={prod.costMarkup} onChange={v=>patch("products","costMarkup",v)}/></Field><Field label="Automatically update cost price on purchase"><Toggle checked={prod.autoUpdateCost} onChange={v=>patch("products","autoUpdateCost",v)}/></Field><Field label="Update sale price based on markup"><Toggle checked={prod.updateSalePriceMarkup} onChange={v=>patch("products","updateSalePriceMarkup",v)}/></Field><Field label="Enable moving average price"><Toggle checked={prod.movingAverage} onChange={v=>patch("products","movingAverage",v)}/></Field></div></>}
   {tab==="Documents"&&<><h2>Document number format</h2><div className="settings-grid single"><Field label="Default document number format"><input value={doc.numberFormat||"%YEAR%-%TYPE%-%COUNTER%"} onChange={e=>patch("documents","numberFormat",e.target.value)}/></Field></div><p className="settings-help">Default format is used when no document-specific override exists. Supported tokens: %YEAR%, %TYPE%, %COUNTER%.</p><div className="settings-business"><b>Sample:</b> {(doc.numberFormat||"%YEAR%-%TYPE%-%COUNTER%").replace(/%YEAR%/g,String(new Date().getFullYear())).replace(/%TYPE%/g,"INV").replace(/%COUNTER%/g,"000001")}</div><h3>Overrides</h3><button onClick={()=>{const type=prompt("Document type", "Invoice");if(!type)return;patch("documents","overrides",{...(doc.overrides||{}),[type]:doc.numberFormat||"%YEAR%-%TYPE%-%COUNTER%"})}}>＋ Add format override</button>{Object.entries(doc.overrides||{}).map(([k,v])=><div className="settings-row" key={k}><b>{k}</b><input value={v} onChange={e=>patch("documents","overrides",{...doc.overrides,[k]:e.target.value})}/><button className="danger-text" onClick={async()=>{const ok=await showActionConfirm("Confirm Document Format Remove",`Remove the document number format override for "${k}"?`,"Yes");if(!ok)return;const x={...(doc.overrides||{})};delete x[k];patch("documents","overrides",x);await showActionMessage("Document Format Removed",`The document number format override for "${k}" was removed successfully.`)}}>Remove</button></div>)}</>}
   {tab==="Weighing scale"&&<><h2>Weighing scales barcode</h2><div className="settings-grid"><Field label="Enable weighing scales barcode"><Toggle checked={w.enabled} onChange={v=>patch("weighing","enabled",v)}/></Field><Field label="First two digits / prefix"><input value={w.prefix||"20"} onChange={e=>patch("weighing","prefix",e.target.value.replace(/\D/g,""))}/></Field><Field label="Number of digits for product code"><input type="number" min="1" max="10" value={w.productCodeLength??5} onChange={e=>patch("weighing","productCodeLength",Math.max(1,Number(e.target.value)))}/></Field><Field label="Number of decimal places"><input type="number" min="0" max="6" value={w.decimalPlaces??3} onChange={e=>patch("weighing","decimalPlaces",Math.max(0,Number(e.target.value)))}/></Field><Field label="Remove zeros from product code (trim zeros)"><Toggle checked={w.trimZeros} onChange={v=>patch("weighing","trimZeros",v)}/></Field><Field label="Scale prints price instead of quantity"><Toggle checked={w.usePriceBarcode} onChange={v=>patch("weighing","usePriceBarcode",v)}/></Field></div></>}
   {tab==="Customer display"&&<><h2>Customer Display — Network</h2><p className="settings-help">Pair this POS with one Customer Display. The display reads only the transaction state for this terminal.</p><div className="settings-grid"><Field label="API Base URL" wide><input value={terminalDraft?.apiBase||""} onChange={e=>setTerminalDraft(v=>{const n={...v,apiBase:e.target.value};return n})} placeholder="https://your-hostinger-domain.com"/></Field><Field label="Terminal ID"><input value={terminalDraft?.terminalId||customerDisplayDefaults().terminalId} onChange={e=>setTerminalDraft(v=>{const n={...v,terminalId:e.target.value};return n})}/></Field><Field label="Terminal Name"><input value={terminalDraft?.terminalName||"POS PC 01"} onChange={e=>setTerminalDraft(v=>{const n={...v,terminalName:e.target.value};return n})}/></Field><Field label="Terminal Type"><select value={terminalDraft?.terminalType||"PC POS"} onChange={e=>setTerminalDraft(v=>{const n={...v,terminalType:e.target.value};return n})}><option>PC POS</option><option>Mobile POS</option></select></Field><Field label="Outlet"><input value={String(activeOutletId())} readOnly/></Field><Field label="Customer Display ID"><input value={terminalDraft?.displayId||customerDisplayDefaults().displayId} onChange={e=>setTerminalDraft(v=>{const n={...v,displayId:e.target.value};return n})}/></Field><Field label="Customer Display Name"><input value={terminalDraft?.displayName||"Customer Display 001"} onChange={e=>setTerminalDraft(v=>{const n={...v,displayName:e.target.value};return n})}/></Field><Field label="Enabled"><Toggle checked={terminalDraft?.enabled!==false} onChange={v=>setTerminalDraft(x=>{const n={...x,enabled:v};return n})}/></Field></div><div className="customer-display-settings-media"><div><b>Promotion / Idle Image</b><p className="settings-help">Upload a PNG, JPG or WebP image. It is stored in the Customer Display database record and shown on the left 50% of the TV.</p></div><label className="logo-add logo-add-ar">＋ Upload display image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadDisplayImage}/></label></div><div className="settings-database-actions"><button type="button" onClick={saveTerminalPairing}>✓ Save terminal pairing</button><button type="button" onClick={openNetworkDisplay}>Open Customer Display</button><button type="button" onClick={()=>setNotice("Customer Display URL: "+window.location.origin+(String(import.meta.env.BASE_URL||"/").replace(/\/$/,""))+"/customer-display/?display="+encodeURIComponent(terminalDraft?.displayId||"CD-001")+"&key="+encodeURIComponent(terminalDraft?.displayKey||""))}>Show URL</button></div><hr/><h2>Native Customer Display</h2><div className="settings-grid"><Field label="Enabled"><Toggle checked={cd.enabled} onChange={v=>patch("customerDisplay","enabled",v)}/></Field><Field label="Secondary monitor"><Toggle checked={cd.secondaryMonitor} onChange={v=>patch("customerDisplay","secondaryMonitor",v)}/></Field><Field label="Auto open after login"><input type="checkbox" checked={cd.autoOpenOnLogin===true} disabled={!cd.secondaryMonitor} title={cd.secondaryMonitor?"Open the Customer Display automatically after web app login":"Enable Secondary monitor first"} onChange={e=>patch("customerDisplay","autoOpenOnLogin",e.target.checked)}/></Field><p className="settings-help settings-row-note">Auto open needs Secondary monitor on, Local Agent 1.2.2 or newer, a paired display and Windows set to <b>Extend</b> displays.</p><Field label="COM port"><input value={cd.comPort||""} onChange={e=>patch("customerDisplay","comPort",e.target.value)} placeholder="COM3"/></Field><Field label="Baud rate"><input type="number" min="300" value={cd.baudRate??9600} onChange={e=>patch("customerDisplay","baudRate",Number(e.target.value))}/></Field><Field label="Data bits"><select value={cd.dataBits??8} onChange={e=>patch("customerDisplay","dataBits",Number(e.target.value))}><option value="7">7</option><option value="8">8</option></select></Field><Field label="Stop bits"><select value={cd.stopBits??1} onChange={e=>patch("customerDisplay","stopBits",Number(e.target.value))}><option value="1">1</option><option value="2">2</option></select></Field><Field label="Number of characters"><input type="number" min="8" max="80" value={cd.characters??20} onChange={e=>patch("customerDisplay","characters",Number(e.target.value))}/></Field><Field label="Welcome top line"><input value={cd.topLine||"WELCOME!"} onChange={e=>patch("customerDisplay","topLine",e.target.value)}/></Field><Field label="Welcome bottom line"><input value={cd.bottomLine||""} onChange={e=>patch("customerDisplay","bottomLine",e.target.value)}/></Field></div><div className="settings-database-actions"><button onClick={testDisplay}>▤ Test customer display</button><button type="button" onClick={closeDisplay}>✕ Close customer display</button></div><p className="settings-help">SP-Manager's native customer display is serial/COM based; a normal second monitor is not the same feature. SP-Manager keeps the secondary-monitor option separate so it does not falsely claim native SP-Manager parity.</p></>}
   {tab==="Email"&&<><h2>General</h2><div className="settings-grid"><Field label="Host"><input value={email.host||""} onChange={e=>patch("email","host",e.target.value)}/></Field><Field label="Port"><input type="number" value={email.port??465} onChange={e=>patch("email","port",Number(e.target.value))}/></Field><Field label="Email address"><input type="email" value={email.emailAddress||""} onChange={e=>patch("email","emailAddress",e.target.value)}/></Field><Field label="Display name"><input value={email.displayName||""} onChange={e=>patch("email","displayName",e.target.value)}/></Field><Field label="Username"><input value={email.username||""} onChange={e=>patch("email","username",e.target.value)}/></Field><Field label="Password"><input type="password" value={email.password||""} onChange={e=>patch("email","password",e.target.value)}/></Field><Field label="SSL enabled"><Toggle checked={email.ssl!==false} onChange={v=>patch("email","ssl",v)}/></Field><Field label="Bcc recipients"><input value={email.bcc||""} onChange={e=>patch("email","bcc",e.target.value)}/></Field><Field label="Subject" wide><input value={email.subject||""} onChange={e=>patch("email","subject",e.target.value)}/></Field><Field label="Message" wide><textarea rows="5" value={email.message||""} onChange={e=>patch("email","message",e.target.value)}/></Field></div><p className="settings-help">Leave subject/message blank to allow automatically generated receipt email text. Placeholders supported by SP-Manager: {'{receipt}'}, {'{date}'}, {'{total}'}.</p></>}
   {tab==="Print"&&<div className="print-settings-module">
    <div className="print-settings-tabs">{printTabs.map(x=><button key={x} type="button" className={printTab===x?"active":""} onClick={()=>setPrintTab(x)}>{x}</button>)}</div>
    {printTab==="Printer selection"&&<div className="print-settings-content">
      <div className="print-info-banner"><span>ⓘ</span><div>Enable a print operation and choose its Windows printer. The available printer list comes from the SP-Manager Local Agent.</div></div>
      <div className="print-operation-list">
       {printOperations.map(([key,labelName,printerKey])=><div className={"print-operation-row"+(printOperation===key?" selected":"")} key={key}>
        <div className="print-operation-main"><Toggle checked={prt[key==="receipt"?"printReceipt":key==="creditPayments"?"printCreditPayments":key==="lockedSale"?"printLockedSale":key==="kitchenTicket"?"printKitchenTicket":"printServiceMessages"]} onChange={v=>patch("print",key==="receipt"?"printReceipt":key==="creditPayments"?"printCreditPayments":key==="lockedSale"?"printLockedSale":key==="kitchenTicket"?"printKitchenTicket":"printServiceMessages",v)}/><b>{labelName}</b></div>
        <select value={printerForOperation(printerKey)} onChange={e=>patch("print",printerKey,e.target.value)}><option value="">Select printer</option>{!printers.length&&<option value="__no_print_printers__" disabled>No Windows printers found</option>}{printerForOperation(printerKey)&&!printers.some(x=>x.name===printerForOperation(printerKey))&&<option value={printerForOperation(printerKey)}>{printerForOperation(printerKey)} (saved)</option>}{printers.map(x=><option key={x.name} value={x.name}>{x.name}</option>)}</select>
        <button type="button" className="print-gear" title="Printer settings" aria-label={`Printer settings for ${labelName}`} onClick={()=>openPrintSettings(key)}>⚙</button>
       </div>)}
      </div>
      <div className="print-selected-card">
       <div><span className="eyebrow">PRINTER SETTINGS</span><h3>{printOperations.find(x=>x[0]===printOperation)?.[1]||"Print receipt"}</h3><p>Configure the selected printer type and common receipt output options without changing other application screens.</p></div>
       <div className="settings-grid">
        <Field label="Printer type"><select value={prt.printerType||"Windows printer"} onChange={e=>patch("print","printerType",e.target.value)}><option>Windows printer</option><option>Generic / Text only</option><option>Standard A4</option></select></Field>
        <Field label="Paper size"><select value={prt.paperSize||"80 mm"} onChange={e=>patch("print","paperSize",e.target.value)}><option>58 mm</option><option>80 mm</option><option>A4</option></select></Field>
        <Field label="Number of copies"><input type="number" min="1" value={prt.copies??1} onChange={e=>patch("print","copies",Math.max(1,Number(e.target.value)))}/></Field>
        <Field label="Characters per line"><input type="number" min="20" value={prt.charactersPerLine??42} onChange={e=>patch("print","charactersPerLine",Number(e.target.value))}/></Field>
        <Field label="Right to left"><Toggle checked={prt.rightToLeft} onChange={v=>patch("print","rightToLeft",v)}/></Field>
        <Field label="Feed lines"><input type="number" min="0" max="20" value={prt.feedLines??3} onChange={e=>patch("print","feedLines",Math.max(0,Number(e.target.value)))}/></Field>
        <Field label="Cut paper"><Toggle checked={prt.cutPaper} onChange={v=>patch("print","cutPaper",v)}/></Field>
        <Field label="Print bitmap / logo"><Toggle checked={prt.printBitmap} onChange={v=>patch("print","printBitmap",v)}/></Field>
        <Field label="Rich formatting"><Toggle checked={prt.richFormatting} onChange={v=>patch("print","richFormatting",v)}/></Field>
        <Field label="Print barcode"><Toggle checked={prt.printBarcode} onChange={v=>patch("print","printBarcode",v)}/></Field>
        <Field label="Print logo full width"><Toggle checked={prt.printLogoFullWidth} onChange={v=>patch("print","printLogoFullWidth",v)}/></Field>
        <Field label="Alignment"><select value={prt.alignment||"Left"} onChange={e=>patch("print","alignment",e.target.value)}><option>Left</option><option>Center</option><option>Right</option></select></Field>
        <Field label="Code page"><input value={prt.codePage||"437"} onChange={e=>patch("print","codePage",e.target.value)}/></Field>
        <Field label="Character set"><select value={prt.characterSet||"None"} onChange={e=>patch("print","characterSet",e.target.value)}>{["None","USA","France","Germany","UK","Denmark I","Sweden","Italy","Spain I","Japan","Norway","Denmark II","Spain II","Latin America","Korea","Slovenia / Croatia","China","Vietnam","Arabia"].map(x=><option key={x}>{x}</option>)}</select></Field>
       </div>
       <h2>Margins (millimeters)</h2><div className="settings-grid">
        <Field label="Top"><input type="number" value={prt.marginTop??0} onChange={e=>patch("print","marginTop",Number(e.target.value))}/></Field>
        <Field label="Right"><input type="number" value={prt.marginRight??0} onChange={e=>patch("print","marginRight",Number(e.target.value))}/></Field>
        <Field label="Bottom"><input type="number" value={prt.marginBottom??0} onChange={e=>patch("print","marginBottom",Number(e.target.value))}/></Field>
        <Field label="Left"><input type="number" value={prt.marginLeft??0} onChange={e=>patch("print","marginLeft",Number(e.target.value))}/></Field>
       </div>
       <div className="settings-database-actions"><button onClick={()=>{const printer=printerForOperation(printOperation);if(!printer){setNotice("Select a printer before printing the test page.");return}hardwareRequestLocal(hw.agentUrl,"/print",{printer,text:(prt.header?prt.header+"\n":"")+"SP-Manager\nPrinter test\n"+(prt.footer||"")+"\n",copies:Number(prt.copies||1)}).then(()=>setNotice("Printer test sent successfully.")).catch(e=>setNotice("Printer test failed: "+e.message))}}>▣ Print test page</button></div>
      </div>
    </div>}
    {printTab==="Customize receipt"&&<div className="print-settings-content">
      <div className="print-info-banner"><span>ⓘ</span><div>Receipt formatting and customer-detail options, following the SP-Manager reference Print Options structure.</div></div>
      <h2>Receipt</h2><div className="settings-grid">
       <Field label="Use system currency format"><Toggle checked={prt.useSystemCurrencyFormat} onChange={v=>patch("print","useSystemCurrencyFormat",v)}/></Field>
       <Field label="Print tax totals"><Toggle checked={prt.printTaxTotals} onChange={v=>patch("print","printTaxTotals",v)}/></Field>
       <Field label="Print tax name"><Toggle checked={prt.printTaxName} onChange={v=>patch("print","printTaxName",v)}/></Field>
       <Field label="Print items count"><Toggle checked={prt.printItemsCount} onChange={v=>patch("print","printItemsCount",v)}/></Field>
       <Field label="Print total quantity"><Toggle checked={prt.printTotalQuantity} onChange={v=>patch("print","printTotalQuantity",v)}/></Field>
       <Field label="Short receipt number"><Toggle checked={prt.shortReceiptNumber} onChange={v=>patch("print","shortReceiptNumber",v)}/></Field>
       <Field label="Print order number"><Toggle checked={prt.printOrderNumber} onChange={v=>patch("print","printOrderNumber",v)}/></Field>
       <Field label="Print outstanding balance"><Toggle checked={prt.printOutstandingBalance} onChange={v=>patch("print","printOutstandingBalance",v)}/></Field>
       <Field label="Decimal places"><input type="number" min="0" max="4" value={prt.decimalPlaces??2} onChange={e=>patch("print","decimalPlaces",Math.max(0,Math.min(4,Number(e.target.value))))}/></Field>
       <Field label="Receipt counter"><input type="number" min="0" value={prt.receiptCounter??0} onChange={e=>patch("print","receiptCounter",Math.max(0,Number(e.target.value)))}/></Field>
      </div>
      <h2>Customer details</h2><p className="settings-help">Choose which customer data is printed on receipts. Customer name remains available by default.</p><div className="settings-grid">
       <Field label="Name"><Toggle checked={prt.customerName!==false} onChange={v=>patch("print","customerName",v)}/></Field>
       <Field label="Code"><Toggle checked={prt.customerCode} onChange={v=>patch("print","customerCode",v)}/></Field>
       <Field label="Tax number"><Toggle checked={prt.customerTaxNumber} onChange={v=>patch("print","customerTaxNumber",v)}/></Field>
       <Field label="Address"><Toggle checked={prt.customerAddress} onChange={v=>patch("print","customerAddress",v)}/></Field>
       <Field label="Phone number"><Toggle checked={prt.customerPhone} onChange={v=>patch("print","customerPhone",v)}/></Field>
       <Field label="Email"><Toggle checked={prt.customerEmail} onChange={v=>patch("print","customerEmail",v)}/></Field>
      </div>
      <h2>Address format</h2><div className="settings-grid"><Field label="Address format" wide><textarea rows="4" value={prt.addressFormat||""} onChange={e=>patch("print","addressFormat",e.target.value)}/></Field></div>
      <p className="settings-help">%STREET_NAME% %BUILDING_NUMBER% %ADDITIONAL_STREET_NAME% %ADDITIONAL_BUILDING_NUMBER% %DISTRICT% %CITY% %POSTAL_CODE% %COUNTRY_SUBENTITY% %COUNTRY%</p>
    </div>}
    {printTab==="Localize receipt text"&&<div className="print-settings-content">
      <div className="print-info-banner"><span>ⓘ</span><div>Use this section to translate or modify labels printed on receipts. Customer-detail switches control whether each label is printed before the actual customer value.</div></div>
      <h2>Receipt labels</h2><div className="settings-localize-grid">
       {[
        ["companyTaxNumber","Company tax number"],["receiptNumber","Receipt number"],["refundNumber","Refund number"],["orderNumber","Order number"],["user","User"],["itemsCount","Items count"],["discount","Discount"],["subtotal","Subtotal"],["taxRate","Tax rate"],["total","Total"],["paidAmount","Paid amount"],["amountDue","Amount due"],["change","Change"],["totalSavings","Total savings"],["outstandingBalance","Outstanding balance"]
       ].map(([k,l])=><Field key={k} label={l}><input value={localize[k]??""} onChange={e=>updateLocalize(k,e.target.value)}/></Field>)}
      </div>
      <h2>Customer details</h2><div className="settings-localize-grid">
       {[["customer","Customer"],["address","Address"],["taxNumber","Tax number"],["code","Code"],["phone","Phone number"],["email","Email"]].map(([k,l])=><Field key={k} label={l}><div className="localize-label-control"><input value={localize[k]??""} onChange={e=>updateLocalize(k,e.target.value)}/><Toggle checked={prt["customerLabel"+k.charAt(0).toUpperCase()+k.slice(1)]!==false} onChange={v=>patch("print","customerLabel"+k.charAt(0).toUpperCase()+k.slice(1),v)}/></div></Field>)}
      </div>
    </div>}
    {printTab==="Print templates"&&<div className="print-settings-content">
      <div className="print-info-banner"><span>ⓘ</span><div>The selected font is used in A4 invoice and report templates. Invoice options below follow the SP-Manager reference Print templates structure.</div></div>
      <h2>Print templates</h2><div className="settings-grid">
       <Field label="Font"><select value={prt.fontFamily||"Arial"} onChange={e=>patch("print","fontFamily",e.target.value)}><option>Arial</option><option>Segoe UI</option><option>Calibri</option><option>Tahoma</option><option>Times New Roman</option><option>Courier New</option></select></Field>
      </div>
      <h2>Invoice settings</h2><div className="settings-grid">
       <Field label="Title"><input value={prt.invoiceTitle||""} onChange={e=>patch("print","invoiceTitle",e.target.value)} placeholder="Invoice"/></Field>
       <Field label="Document paper size"><span className="settings-help">A4 / A5 sizes are set in Settings → Hardware → Paper Size.</span></Field>
       <Field label="Tax column"><Toggle checked={prt.taxColumn} onChange={v=>patch("print","taxColumn",v)}/></Field>
       <Field label="Discount column"><Toggle checked={prt.discountColumn} onChange={v=>patch("print","discountColumn",v)}/></Field>
       <Field label="Tax number"><Toggle checked={prt.customerTaxNumber} onChange={v=>patch("print","customerTaxNumber",v)}/></Field>
       <Field label="Code"><Toggle checked={prt.customerCode} onChange={v=>patch("print","customerCode",v)}/></Field>
       <Field label="Phone number"><Toggle checked={prt.customerPhone} onChange={v=>patch("print","customerPhone",v)}/></Field>
       <Field label="Email"><Toggle checked={prt.customerEmail} onChange={v=>patch("print","customerEmail",v)}/></Field>
       <Field label="Payment methods"><Toggle checked={prt.paymentTypes} onChange={v=>patch("print","paymentTypes",v)}/></Field>
       <Field label="Outstanding balance"><Toggle checked={prt.outstandingBalance} onChange={v=>patch("print","outstandingBalance",v)}/></Field>
       <Field label="Footer invoice only"><Toggle checked={prt.footerInvoiceOnly} onChange={v=>patch("print","footerInvoiceOnly",v)}/></Field>
       <Field label="Font size (%)"><input type="number" min="50" max="200" value={prt.fontSize??100} onChange={e=>patch("print","fontSize",Number(e.target.value))}/></Field>
       <Field label="Footer" wide><textarea rows="4" value={prt.footer||""} onChange={e=>patch("print","footer",e.target.value)}/></Field>
      </div>
      <div className="settings-database-actions"><button onClick={testPrinter}>▣ Print test page</button></div>
    </div>}
   </div>}
   {printSettingsOpen&&<div className="print-printer-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)cancelPrintSettings()}}><div className="print-printer-modal" onMouseDown={e=>e.stopPropagation()}>
    <div className="print-printer-modal-head"><div><div className="eyebrow">PRINTER SETTINGS</div><h3>{printOperations.find(x=>x[0]===printOperation)?.[1]||"Print receipt"}</h3><p>Adjust printer settings for the selected print operation.</p></div><button type="button" onClick={cancelPrintSettings}>×</button></div>
    <div className="print-printer-modal-tabs"><button type="button" className={printDialogTab==="General"?"active":""} onClick={()=>setPrintDialogTab("General")}>General</button><button type="button" className={printDialogTab==="Cash drawer"?"active":""} onClick={()=>setPrintDialogTab("Cash drawer")}>Cash drawer</button><button type="button" className={printDialogTab==="Advanced"?"active":""} onClick={()=>setPrintDialogTab("Advanced")}>Advanced</button></div>
    <div className="print-printer-modal-body">
      {printDialogTab==="General"&&<><h4>General</h4><div className="settings-grid">
       <Field label="Printer type"><select value={prt.printerType||"Windows printer"} onChange={e=>patch("print","printerType",e.target.value)}><option>Windows printer</option><option>Generic / Text only</option><option>Standard A4</option></select></Field>
       <Field label="Paper size"><select value={prt.paperSize||"80 mm"} onChange={e=>patch("print","paperSize",e.target.value)}><option>58 mm</option><option>80 mm</option><option>A4</option></select></Field>
       <Field label="Number of copies"><input type="number" min="1" value={prt.copies??1} onChange={e=>patch("print","copies",Math.max(1,Number(e.target.value)))}/></Field>
       <Field label="Characters per line"><input type="number" min="20" value={prt.charactersPerLine??42} onChange={e=>patch("print","charactersPerLine",Number(e.target.value))}/></Field>
       <Field label="Right to left"><Toggle checked={prt.rightToLeft} onChange={v=>patch("print","rightToLeft",v)}/></Field>
       <Field label="Header" wide><textarea rows="3" value={prt.header||""} onChange={e=>patch("print","header",e.target.value)}/></Field>
       <Field label="Footer" wide><textarea rows="3" value={prt.footer||""} onChange={e=>patch("print","footer",e.target.value)}/></Field>
       <Field label="Feed lines"><input type="number" min="0" max="20" value={prt.feedLines??3} onChange={e=>patch("print","feedLines",Math.max(0,Number(e.target.value)))}/></Field>
       <Field label="Cut paper"><Toggle checked={prt.cutPaper} onChange={v=>patch("print","cutPaper",v)}/></Field>
       <Field label="Print bitmap"><Toggle checked={prt.printBitmap} onChange={v=>patch("print","printBitmap",v)}/></Field>
       <Field label="Rich formatting"><Toggle checked={prt.richFormatting} onChange={v=>patch("print","richFormatting",v)}/></Field>
       <Field label="Print barcode"><Toggle checked={prt.printBarcode} onChange={v=>patch("print","printBarcode",v)}/></Field>
       <Field label="Print logo full width"><Toggle checked={prt.printLogoFullWidth} onChange={v=>patch("print","printLogoFullWidth",v)}/></Field>
       <Field label="Alignment"><select value={prt.alignment||"Left"} onChange={e=>patch("print","alignment",e.target.value)}><option>Left</option><option>Center</option></select></Field>
      </div>
      <h4>Margins (in millimeters)</h4><div className="settings-grid"><Field label="Top"><input type="number" value={prt.marginTop??0} onChange={e=>patch("print","marginTop",Number(e.target.value))}/></Field><Field label="Right"><input type="number" value={prt.marginRight??0} onChange={e=>patch("print","marginRight",Number(e.target.value))}/></Field><Field label="Bottom"><input type="number" value={prt.marginBottom??0} onChange={e=>patch("print","marginBottom",Number(e.target.value))}/></Field><Field label="Left"><input type="number" value={prt.marginLeft??0} onChange={e=>patch("print","marginLeft",Number(e.target.value))}/></Field></div></>}
      {printDialogTab==="Cash drawer"&&<><h4>Cash drawer</h4><div className="settings-grid"><Field label="Open cash drawer"><Toggle checked={!!hw.cashDrawerEnabled} onChange={v=>patch("hardware","cashDrawerEnabled",v)}/></Field><Field label="Cash drawer printer"><select value={hw.cashDrawerPrinter||""} onChange={e=>patch("hardware","cashDrawerPrinter",e.target.value)}><option value="">Use receipt printer</option>{printers.map(x=><option key={"drawer"+x.name} value={x.name}>{x.name}</option>)}</select></Field><Field label="Cash drawer command" wide><input value={(hw.cashDrawerPulse||[27,112,0,25,250]).join(",")} onChange={e=>patch("hardware","cashDrawerPulse",e.target.value.split(",").map(x=>Number(x.trim())).filter(x=>Number.isFinite(x)))}/></Field></div><p className="settings-help">The cash drawer is opened through the selected receipt printer when enabled. The command is sent as raw printer bytes.</p></>}
      {printDialogTab==="Advanced"&&<><h4>Advanced</h4><div className="settings-grid">{prt.printerType==="Generic / Text only"?<><Field label="Code page"><input value={prt.codePage||"437"} onChange={e=>patch("print","codePage",e.target.value)}/></Field><Field label="Character set"><select value={prt.characterSet||"None"} onChange={e=>patch("print","characterSet",e.target.value)}>{["None","USA","France","Germany","UK","Denmark I","Sweden","Italy","Spain I","Japan","Norway","Denmark II","Spain II","Latin America","Korea","Slovenia / Croatia","China","Vietnam","Arabia"].map(x=><option key={x}>{x}</option>)}</select></Field></>:<div className="print-info-banner"><span>ⓘ</span><div>Additional options are not available for the selected printer type. Select Generic / Text only to configure code page and character set.</div></div>}</div></>}
      <div className="settings-database-actions"><button type="button" onClick={()=>{const printer=printerForOperation(printOperation);if(!printer){setNotice("Select a printer before printing the test page.");return}hardwareRequestLocal(hw.agentUrl,"/print",{printer,text:(prt.header?prt.header+"\n":"")+"SP-Manager\nPrinter test\n"+(prt.footer||"")+"\n",copies:Number(prt.copies||1)}).then(()=>setNotice("Printer test sent successfully.")).catch(e=>setNotice("Printer test failed: "+e.message))}}>▣ Print test page</button><button type="button" onClick={revertPrintSettings}>↶ Revert changes</button></div>
    </div>
    <div className="print-printer-modal-foot"><button type="button" className="settings-cancel" onClick={cancelPrintSettings}>Cancel</button><button type="button" className="settings-save" onClick={savePrintSettingsDialog}>✓ Save</button></div>
   </div></div>}
   {tab==="Hardware"&&<div className="print-settings-tabs hw-tabs" role="tablist" aria-label="Hardware">{hwTabs.map(x=><button key={x} type="button" role="tab" aria-selected={hwTab===x} className={hwTab===x?"active":""} onClick={()=>setHwTab(x)}>{x}</button>)}</div>}
   {tab==="Hardware"&&hwTab==="Printers"&&<><h2>Local hardware</h2><p className="settings-help">SP-Manager Local Agent connects the browser to Windows printers, cash drawers and serial customer displays.</p><div className="hardware-status-card"><div className="hardware-status-head"><div><b>SP-Manager Local Agent</b><span className="settings-help">Hardware bridge</span></div><div className="hardware-head-actions"><button type="button" onClick={()=>refreshHardware(true).catch(e=>setNotice(agentErrorText(e)))} disabled={hardwareRefreshing} aria-busy={hardwareRefreshing}>{hardwareRefreshing?<><span className="hardware-refresh-spinner" aria-hidden="true">↻</span> Refreshing...</>:<>↻ Refresh</>}</button><button type="button" className="hardware-install-button" onClick={installAutoStart} disabled={(!!hardwareStatus?.autoStartInstalled&&!agentUpdateAvailable)||autoStartInstalling} title={agentUpdateAvailable?"Download Local Agent v"+latestAgentVersion+" (this computer has v"+hardwareStatus.version+")":hardwareStatus?.autoStartInstalled?"Local Agent Auto-start is already installed.":"Install Local Agent Auto-start + Auto-restart"}>{agentUpdateAvailable?<>⬇ Download v{latestAgentVersion}</>:hardwareStatus?.autoStartInstalled?<>✓ Installed</>:autoStartInstalling?<>Installing...</>:<>Install</>}</button></div></div>{hardwareStatus?.connected?<div className="hardware-status-state ok"><span className="hardware-dot">●</span><div><strong>CONNECTED</strong><small>Agent is running on this POS computer · v{hardwareStatus.version||"1.1.10"}{agentUpdateAvailable?<> · <b className="hardware-update-note">New version v{latestAgentVersion} available</b></>:latestAgentVersion&&hardwareStatus.version?" · Latest version":""}</small></div></div>:<div className="hardware-status-state error"><span className="hardware-dot">●</span><div><strong>AGENT NOT DETECTED</strong><small>Local Agent is not reachable.</small></div></div>}<div className="hardware-status-hint">{hardwareStatus?.autoStartInstalled?"Auto-start + Auto-restart is installed. You do not need to restart the Local Agent manually after Windows login.":"Install the Local Agent once, then use Install to enable Windows Auto-start + Auto-restart."}</div></div><div className="settings-grid"><Field label="Local Agent enabled"><Toggle checked={!!hw.agentEnabled} onChange={v=>patch("hardware","agentEnabled",v)}/></Field><Field label="Pairing token (this computer)"><input type="password" defaultValue={localStorage.getItem("sp_agent_pairing_token")||""} onChange={e=>localStorage.setItem("sp_agent_pairing_token",e.target.value.trim())} autoComplete="off"/></Field><Field label="Local Agent URL"><input value={hw.agentUrl||"http://127.0.0.1:18765"} onChange={e=>patch("hardware","agentUrl",e.target.value)}/></Field><Field label="Windows receipt printer"><select value={hw.printer||""} onChange={e=>patch("hardware","printer",e.target.value)}><option value="">Select printer</option>{!printers.length&&<option value="__no_printers__" disabled>No Windows printers found</option>}{hw.printer&&!printers.some(x=>x.name===hw.printer)&&<option value={hw.printer}>{hw.printer} (saved)</option>}{printers.map(x=><option key={x.name} value={x.name}>{x.name}</option>)}</select></Field><Field label="Label printer (Price tags)"><select value={hw.labelPrinter||""} onChange={e=>patch("hardware","labelPrinter",e.target.value)}><option value="">Use receipt printer</option>{hw.labelPrinter&&!printers.some(x=>x.name===hw.labelPrinter)&&<option value={hw.labelPrinter}>{hw.labelPrinter} (saved)</option>}{printers.map(x=><option key={"label"+x.name} value={x.name}>{x.name}</option>)}</select></Field><Field label="Cash drawer enabled"><Toggle checked={!!hw.cashDrawerEnabled} onChange={v=>patch("hardware","cashDrawerEnabled",v)}/></Field><Field label="Cash drawer printer"><select value={hw.cashDrawerPrinter||""} onChange={e=>patch("hardware","cashDrawerPrinter",e.target.value)}><option value="">Use receipt printer</option>{!printers.length&&<option value="__no_cash_drawer_printers__" disabled>No Windows printers found</option>}{hw.cashDrawerPrinter&&!printers.some(x=>x.name===hw.cashDrawerPrinter)&&<option value={hw.cashDrawerPrinter}>{hw.cashDrawerPrinter} (saved)</option>}{printers.map(x=><option key={"d"+x.name} value={x.name}>{x.name}</option>)}</select></Field><Field label="Cash drawer command"><input value={(hw.cashDrawerPulse||[27,112,0,25,250]).join(",")} onChange={e=>patch("hardware","cashDrawerPulse",e.target.value.split(",").map(x=>Number(x.trim())).filter(x=>Number.isFinite(x)))}/></Field><Field label="Customer display enabled"><Toggle checked={!!hw.customerDisplayEnabled} onChange={v=>patch("hardware","customerDisplayEnabled",v)}/></Field></div><div className="settings-database-actions"><button onClick={testPrinter}>▣ Test printer</button><button onClick={testDrawer}>▤ Test cash drawer</button><button onClick={testDisplay}>▤ Test customer display</button><button type="button" onClick={closeDisplay}>✕ Close customer display</button></div>
   <h2>Printers on this PC</h2>
   <HardwarePrinterList agentUrl={hw.agentUrl||"http://127.0.0.1:18765"} connected={!!hardwareStatus?.connected} names={printers.map(x=>x.name)} receiptPrinter={pr.printerReceipt||hw.printer||""} labelPrinter={hw.labelPrinter||""} setNotice={setNotice}/></>}
   {tab==="Hardware"&&hwTab==="Paper Size"&&<section className="hardware-paper"><h2>Document printing (A4 / A5)</h2>
    <div className="settings-grid"><Field label="Supported paper sizes"><div className="hardware-paper-sizes">{DOCUMENT_PAPER_SIZES.map(p=>{const on=(pr.paperSizes||{})[p]!==false;return <label key={p} title={p==="A4"?"210 × 297 mm":"148 × 210 mm"} className={"hardware-paper-size"+(on?" on":"")}><input type="checkbox" checked={on} onChange={e=>{const next={...(pr.paperSizes||{A4:true,A5:true}),[p]:e.target.checked};if(!DOCUMENT_PAPER_SIZES.some(x=>next[x]!==false)){setNotice("At least one paper size must stay enabled.");return}patch("print","paperSizes",next);if(!e.target.checked&&defaultDocumentPaper(draft)===p)patch("print","printA5",p!=="A5")}}/><b>{p}</b></label>})}</div></Field>
    <Field label="Default paper size"><select value={defaultDocumentPaper(draft)} onChange={e=>patch("print","printA5",e.target.value==="A5")}>{enabledDocumentPapers(draft).map(p=><option key={p} value={p}>{p}</option>)}</select></Field></div>
    </section>}
   {tab==="Hardware"&&["Remote Print","Device Status","History"].includes(hwTab)&&<RemotePrintingPanel key={hwTab} view={hwTab==="Remote Print"?"remote":hwTab==="Device Status"?"status":"history"} setNotice={setNotice} draft={draft} patch={patch} agentUrl={hw.agentUrl||"http://127.0.0.1:18765"} localAgentConnected={!!hardwareStatus?.connected}/>}
   {tab==="Hardware"&&hwTab==="Remote PC"&&hwCan("accessRemotePc")&&<HardwareRemotePc setNotice={setNotice} agentUrl={hw.agentUrl||"http://127.0.0.1:18765"}/>}
   {tab==="Database"&&<><h2>Database</h2><div className="settings-database-actions"><button onClick={backup}>▣ Backup SQL database</button><button type="button" onClick={showRestoreGuidance}>↥ Restore instructions</button></div><h2>Automatic backups</h2><div className="settings-grid"><Field label="Enable automatic backups"><Toggle checked={db.autoBackup} onChange={v=>patch("database","autoBackup",v)}/></Field><Field label="Backup database on application start"><Toggle checked={db.backupOnStart} onChange={v=>patch("database","backupOnStart",v)}/></Field><Field label="Backup database on application close"><Toggle checked={db.backupOnClose} onChange={v=>patch("database","backupOnClose",v)}/></Field><Field label="Back up automatically every (hours)"><input type="number" min="1" value={db.backupEveryHours??24} onChange={e=>patch("database","backupEveryHours",Math.max(1,Number(e.target.value)))}/></Field><Field label="Delete old backups automatically"><Toggle checked={db.deleteOldBackups} onChange={v=>patch("database","deleteOldBackups",v)}/></Field><Field label="Delete backups older than (days)"><input type="number" min="1" value={db.deleteAfterDays??30} onChange={e=>patch("database","deleteAfterDays",Math.max(1,Number(e.target.value)))}/></Field></div><div className="settings-business"><b>Last backup:</b> {db.lastBackup?new Date(db.lastBackup).toLocaleString("en-MY"):"Never"}</div><h2>Maintenance</h2><button onClick={async()=>{try{await setSettings(draft);await centralDatabaseHealth(activeOutletId());setNotice("Database connection and required SQL tables verified successfully.")}catch(e){setNotice(String(e?.message||"Database verification could not be completed."))}}}>⚙ Verify / save database settings</button><p className="settings-help">This action saves the current settings to the SQL database and verifies the database connection.</p></>}
   {tab==="License"&&<><h2>License</h2><div className="settings-info-card"><b>SP-Manager</b><span>Business Management System</span><p>Local / Development mode.</p><div className="license-status">● Active local application</div></div></>}
   {tab==="About"&&<><h2>About SP-Manager</h2><div className="settings-info-card"><b>SP-Manager</b><span>Shining Pearl Tinted</span><p>Retail and service management system.</p><div className="settings-grid settings-about-version"><Field label="Version"><input value={draft.about?.version??""} onChange={e=>patch("about","version",e.target.value)} maxLength={30} placeholder="1.0.70"/></Field></div><p>Company: {company?.name||"Shining Pearl Tinted"}</p></div></>}
   <div className="settings-actions"><button type="button" className="settings-cancel" onClick={onCancel}>Cancel</button><button type="button" className="settings-save" onClick={save}>✓ Save</button></div>
  </div></div></section>
}

function Table({cols,rows}){const [listQ,setListQ]=useState("");return <div className="table"><div className="list-search-bar"><ListSearch value={listQ} onChange={setListQ}/></div><table><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{<PagedRows items={rows} query={listQ}>{(r,i)=><tr key={i}>{r.map((x,j)=><td key={j}>{x}</td>)}</tr>}</PagedRows>}</tbody></table></div>}
function Empty({text}){return <div className="empty">{text}</div>}
class AppErrorBoundary extends React.Component{constructor(props){super(props);this.state={error:null}}static getDerivedStateFromError(error){return{error}}componentDidCatch(error,info){console.error("SP-Manager render error",error,info)}render(){if(this.state.error)return <div style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:24,fontFamily:"Segoe UI,Arial,sans-serif",background:"#0f172a",color:"#f8fafc"}}><div style={{maxWidth:760,width:"100%",background:"#111827",border:"1px solid #334155",borderRadius:18,padding:24}}><h2 style={{marginTop:0}}>SP-Manager could not render</h2><p style={{color:"#cbd5e1"}}>The application stopped because of a JavaScript error. Reload after deploying the latest build.</p><pre style={{whiteSpace:"pre-wrap",background:"#020617",padding:14,borderRadius:10,overflow:"auto",color:"#fca5a5"}}>{String(this.state.error?.stack||this.state.error||"Unknown error")}</pre><button onClick={()=>location.reload()} style={{padding:"10px 16px",border:0,borderRadius:10,cursor:"pointer"}}>Reload</button></div></div>;return this.props.children}}

createRoot(document.getElementById("root")).render(<AppErrorBoundary><App/></AppErrorBoundary>);
