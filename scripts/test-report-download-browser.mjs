import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { strFromU8, unzipSync } from "fflate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))]
  .find(file => file && existsSync(file));
assert.ok(chrome, "Chrome diperlukan untuk uji unduhan laporan.");
const bundle = await build({
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from "react"; import { createRoot } from "react-dom/client";
    import { FinanceReceivableAging } from "./src/components/FinanceReceivableAging";
    import { FinanceCollectionReport } from "./src/components/FinanceCollectionReport";
    import { FinanceStudentStatement } from "./src/components/FinanceStudentStatement";
    import { StaffAttendanceRecap } from "./src/components/StaffAttendanceRecap";
    import { TahfidzRankingExport } from "./src/components/TahfidzRankingExport";
    import { academicClassReportCards, academicReportCardTable, academicReportCardPreviewTable, withAcademicReportLetterhead } from "./src/lib/academicReportExport";
    import { AcademicReportCardPreview } from "./src/components/AcademicReportCardPreview";
    import { SupabaseAcademicPortal } from "./src/pages/SupabaseAcademicPortal";
    import { SupabaseAcademicReportPanel } from "./src/pages/SupabaseAcademicReportPanel";
    import { AuthContext } from "./src/contexts/AuthContext";
    import { HeaderNotifications } from "./src/components/HeaderNotifications";
    import { supabase } from "./src/utils/supabase";
    import { boardingAttendanceReport } from "./src/lib/boardingAttendanceReport";
    import { downloadAccountingPdf, downloadAccountingPdfBatch, downloadAccountingWorkbook } from "./src/utils/accountingReportExport";
    import { printReport, printReports } from "./src/utils/printReport";
    import { ReportDownloads } from "./src/components/ReportDownloads";
    import { FinanceCashier } from "./src/components/FinanceCashier";
    import { PpdbApplicationPrint } from "./src/components/PpdbApplicationPrint";
    import { DashboardWidgetLayout } from "./src/components/DashboardWidgetLayout";
    import { SupabaseDashboardOverview } from "./src/pages/SupabaseDashboardOverview";
    import { systemSettingsService } from "./src/services/systemSettingsService";
    import { dashboardReportTable } from "./src/utils/dashboardReportExport";
    import { financialReportVisuals, financialVisualNotice } from "./src/utils/accountingReportVisuals";
    import { FinancialReportVisuals } from "./src/components/FinancialReportVisuals";
    import { documentLetterTable, unitReportLetterhead } from "./src/lib/documentLetter";
    import { LetterPrintPreview } from "./src/components/LetterPrintPreview";
    import { reportLetterhead, entityReportLetterhead } from "./src/utils/reportLetterhead";
    import { PrintableCardFace, PrintableCardsDialog, cardStyles, printCardGrid } from "./src/components/PrintableCardsDialog";
    const originalFetch = window.fetch.bind(window);
    supabase.auth.getSession = async () => ({data:{session:{access_token:"fixture",user:{id:"guardian"}}},error:null});
    window.fetch = async (url, options) => {
      if (url === "/api/academic/report-cards") {
        return Response.json({term:{id:"term",name:"Semester Uji"},threshold:75,
          homerooms:[{classId:"a",className:"VII A",teacherName:"Ustadz A"},{classId:"b",className:"VII B",teacherName:"Ustadz B"}],
          students:[{studentId:"s1",studentName:"Santri Terbit",nis:"123",classId:"a",className:"VII A",status:"published",comment:"Baik",
            lines:[{subject:"Fikih",assessmentType:"Ujian",category:"Summative",score:90,remedialStatus:"None"}]},
            {studentId:"s2",studentName:"Santri Draf",nis:"456",classId:"b",className:"VII B",status:"draft",comment:""}]});
      }
      if (typeof url === "string" && url.startsWith("/api/academic/class-report-export?")) {
        const classId=new URL(url,location.origin).searchParams.get("classId");
        if (classId !== "a") return Response.json({error:"Kelas belum terbit"},{status:409});
        return Response.json({term:{name:"Semester Uji"},className:"VII A",students:[{
          studentName:"Santri Terbit",nis:"123",className:"VII A",status:"published",comment:"Baik",
          lines:[{subject:"Fikih",assessmentType:"Ujian",category:"Summative",score:90,remedialStatus:"None"}]}]});
      }
      if (typeof url === "string" && url.startsWith("/api/dashboard/snapshot?")) {
        return Response.json({periodStart:"2026-12-01",periodEnd:"2026-12-31",ppdb:{enabled:true,total:5,accepted:3,pending:2,stages:[]},
          masterData:{enabled:true,activeStudents:10,maleStudents:4,femaleStudents:6},finance:{enabled:false}});
      }
      if (url === "/api/boarding/counseling/consent-requests") {
        return Response.json({requests:[{id:"consent-uji",studentName:"Santri Rahasia",topicCode:"family",status:"pending",
          studentDecision:"pending",guardianDecision:"approved",sessionOn:"2026-12-27"}]});
      }
      if (url === "/api/dashboard/layout") {
        const layouts=window.fixtureDashboardLayouts ||= {};
        if (options?.method === "PUT") { const body=JSON.parse(options.body); layouts[body.userId]=body.layout; return Response.json({layout:body.layout}); }
        if (window.fixtureDashboardLayoutMissing === true) return Response.json({layout:null,customizable:false});
        return Response.json({layout:layouts[window.fixtureDashboardAccount || "user-a"] || null});
      }
      if (typeof url === "string" && url.startsWith("/api/academic/portal")) {
        const selected = new URL(url, location.origin).searchParams.get("studentId") || "student-a";
        return Response.json({ students:[{id:"student-a",name:"Nama Kini",nis:"123",className:"Kelas Kini"},
          {id:"student-b",name:"Santri Kedua",nis:"456",className:"Kelas B"}], selectedStudentId:selected,
          assessments:[],hasMore:false,reportCards:selected === "student-a" ? [{
            id:"report-a",termName:"Semester Kini",startsOn:"2026-01-01",endsOn:"2026-06-30",threshold:75,
            comment:"Catatan terbit",publishedAt:"2026-07-01",lines:[{subject:"Fikih",assessmentType:"Ujian",
              category:"Pengetahuan",score:85,remedialStatus:"None"}],
            publicationIdentity:{version:2,studentName:"Nama Terbit",nis:"123",className:"Kelas Terbit",
              termName:"Semester Terbit",letterhead:{name:"Kop Terbit"},template:{title:"Rapor Resmi",footer:"Disahkan",showFollowUp:true}}
          }] : [] });
      }
      if (typeof url !== "string" || !url.startsWith("/api/printable-cards/")) return originalFetch(url, options);
      const parsed=new URL(url,location.origin), designs=window.fixtureDesigns ||= [];
      if (parsed.pathname.endsWith("/designs") && options?.method === "POST") {
        const meta=JSON.parse(decodeURIComponent(options.headers["X-Card-Design-Metadata"]));
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await options.body.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");
        const saved={id:crypto.randomUUID(),name:meta.name,layout:meta.layout,artwork_hash:digest,content_type:options.body.type,
          version:designs.filter(d=>d.name===meta.name).length+1, file:options.body};
        designs.unshift(saved); return Response.json(saved);
      }
      if (parsed.pathname.endsWith("/designs")) return Response.json({designs:designs.filter(d=>!parsed.searchParams.has("hash") || d.artwork_hash===parsed.searchParams.get("hash"))});
      if (parsed.pathname.endsWith("/artwork")) {
        const saved=designs.find(d=>parsed.pathname.includes(d.id));
        return saved ? new Response(saved.file,{headers:{"Content-Type":saved.content_type}}) : new Response(null,{status:404});
      }
      const originalId="a1700000-0000-4000-8000-000000000041";
      const originalCard={kind:"student",sourceId:"a1700000-0000-4000-8000-000000000031",name:"Santri Historis",number:"NIS 123",hasPhoto:false};
      if (url.endsWith("/history")) return Response.json({batches:[{id:originalId,created_at:"2026-12-18T00:00:00Z",
        template_version:1,design:"blue",cards:[originalCard]}]});
      const request = JSON.parse(options.body);
      if (url.endsWith("/reprints")) {
        window.lastReprintRequest=request;
        return Response.json({reprintOf:originalId,version:1,design:"blue",institution:"Pesantren Historis",cards:[originalCard]});
      }
      window.lastCardRequest = request;
      return Response.json({version:request.designId ? designs.find(d=>d.id===request.designId).version : 1, design:request.design,
        ...(request.design === "custom" ? {layout:request.layout,artworkHash:request.artworkHash} : {}), institution:"Pesantren Uji",
        cards:request.sources.map((sourceId,index)=>({kind:parsed.pathname.includes("/wallet/") ? "wallet" : "student",sourceId,
          ...(parsed.pathname.includes("/wallet/") ? {walletId:sourceId} : {}),name:index ? "Santri Kedua" : "Santri Uji",
          number:index ? "NIS 456" : "NIS 123",hasPhoto:request.photos[index]}))});
    };
    import { Pph21MonthlyEstimator, Pph21AnnualEstimator } from "./src/components/Pph21MonthlyEstimator";
    import { Pph23Estimator } from "./src/components/Pph23Estimator";
    import { PphFinalRentEstimator } from "./src/components/PphFinalRentEstimator";
    import { PpnEstimator } from "./src/components/PpnEstimator";
    import { ZakatFitrahEstimator } from "./src/components/ZakatFitrahEstimator";
    import { DonationReceiptReport } from "./src/components/DonationReceiptReport";
    const logo="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const financialSource={rows:[{}],profile:"sak_emkm",assets:"100",liabilities:"30",netAssetsIncludingResult:"70",
      periodIncome:"40",periodExpense:"50",cashFlows:[{category:"investing",receipt:"0",payment:"12"}],cashReconciled:false};
    const financial={title:"Laporan keuangan",subtitle:"Uji",headers:["Akun"],rows:[[{text:"Kas"}]],
      visuals:financialReportVisuals(financialSource),visualNotice:financialVisualNotice(financialSource)};
    const getSettings=systemSettingsService.getSettings.bind(systemSettingsService);
    systemSettingsService.getSettings=()=>({...getSettings(),orgInfo:{schoolName:"Lembaga Kasir Uji",address:"Jalan Kasir Uji",logoUrl:logo}});
    systemSettingsService.isSettingsReady=()=>true;
    systemSettingsService.setTenantId=()=>{};
    const branded=reportLetterhead({schoolName:"Pesantren Uji",logoUrl:logo});
    const dashboard=dashboardReportTable({periodStart:"2026-12-01",periodEnd:"2026-12-31",
      ppdb:{enabled:true,total:12,accepted:4,stages:[{stage:"Accepted",count:4}]},
      masterData:{enabled:false,activeStudents:987654},
      finance:{enabled:true,periodIncome:1200,periodWalletDeposits:300,periodExpense:500,
        monthlyTrend:[{month:"2026-12",income:1200,expense:500,walletDeposits:300}]}},branded);
    if (entityReportLetterhead("Badan Lain",{schoolName:"Pesantren Uji",logoUrl:logo}).logoUrl) throw Error("Logo lintas badan hukum");
    const unitHead=unitReportLetterhead({id:"unit",name:"Unit Uji",location:"Alamat Unit"});
    if (unitHead.logoUrl || unitHead.name !== "Unit Uji" || unitHead.address !== "Alamat Unit") throw Error("Kop unit tidak sesuai");
    const bill={id:"b",santriName:"Santri Uji",type:"SPP",period:"Desember",amount:100,paidAmount:20,status:"unpaid",dueDate:"2026-12-01"};
    const ranking={rankingMode:"lifetime_hafalan",periodStart:null,businessDate:"2026-12-18",hasMore:true,
      students:[{rank:1,name:"Santri Uji",grade:"VII",halaqah:"A",hafalanAyahs:100,ziyadahAyahs:null,ziyadahRecords:2,ziyadahActiveDays:2}]};
    const card=academicReportCardTable({studentName:"Santri Uji",nis:"123",className:"VII",status:"published",comment:"Baik",
      publicationIdentity:{version:3,studentName:"Santri Terbit",nis:"123",className:"VII",termName:"Semester Terbit",letterhead:{name:"Kop Terbit"}},
      lines:[{subject:"Fikih",assessmentType:"Ujian",category:"Pengetahuan",score:85,remedialStatus:"None"}]},"Semester 1");
    const draft={studentName:"Santri Uji",nis:"123",className:"VII",status:"draft",comment:"Baik",
      lines:[{subject:"Fikih",assessmentType:"Ujian",category:"Pengetahuan",score:85,remedialStatus:"None"}]};
    const frozen=academicReportCardTable({...draft,status:"published",publicationIdentity:{version:1,
      studentName:"Nama Terbit",nis:"123",className:"VII A",termName:"Semester Lama",letterhead:{name:"Lembaga Terbit"}}},"Semester Baru");
    const printed=withAcademicReportLetterhead(frozen,branded);
    if (printed.letterhead.name !== "Lembaga Terbit" || !printed.subtitle.includes("Nama Terbit")
      || !printed.identity.some(item=>item.label==="Versi templat" && item.value==="1")) throw Error("Identitas rapor terbit berubah");
    const redacted=academicReportCardTable({...draft,nis:"",status:"published",publicationIdentity:{version:1,
      studentName:"Nama Terbit",nis:"123",className:"VII A",termName:"Semester Lama",letterhead:{name:"Lembaga Terbit"}}},"Semester Baru");
    if (JSON.stringify(redacted).includes("123")) throw Error("NIS rapor terbatas bocor");
    if (withAcademicReportLetterhead(academicReportCardPreviewTable(draft,"Semester 1"),branded).letterhead !== branded)
      throw Error("Pratinjau draf kehilangan kop saat ini");
    const custom={version:2,title:"Rapor Semester",footer:"Disahkan wali kelas",showFollowUp:false};
    const draftFormat=academicReportCardPreviewTable(draft,"Semester 1",custom);
    if (draftFormat.title !== "Pratinjau Rapor Semester" || draftFormat.headers.includes("Tindak lanjut")
      || !draftFormat.notes.includes("Disahkan wali kelas")) throw Error("Pratinjau templat tidak sesuai");
    const customPublished=academicReportCardTable({...draft,status:"published",publicationIdentity:{
      version:2,studentName:"Nama Terbit",nis:"123",className:"VII A",termName:"Semester Lama",
      letterhead:{name:"Lembaga Terbit"},template:custom}},"Semester Baru");
    if (customPublished.title !== "Rapor Semester" || customPublished.headers.length !== 4
      || !customPublished.identity.some(item=>item.label==="Versi templat" && item.value==="2"))
      throw Error("Templat terbit tidak dipertahankan");
    let rejectedDraft=false;
    try { academicReportCardTable(draft,"Semester 1"); } catch { rejectedDraft=true; }
    if (!rejectedDraft) throw Error("Draf tidak boleh diekspor sebagai rapor terbit");
    function AcademicPreviewFixture() {
      const [open,setOpen]=React.useState(false);
      return <div id="academic-preview-fixture"><button onClick={()=>setOpen(true)}>Pratinjau</button>
        {open && <AcademicReportCardPreview table={{...academicReportCardPreviewTable(draft,"Semester 1"),letterhead:branded}}
          published={false} onClose={()=>setOpen(false)} />}</div>;
    }
    const cards=academicClassReportCards(["Santri Uji","Santri Kedua"].map(studentName=>({
      studentName,nis:"123",className:"VII",status:"published",comment:"Baik",
      lines:[{subject:"Fikih",assessmentType:"Ujian",category:"Pengetahuan",score:85,remedialStatus:"None"}]
    })),"Semester 1","VII").map(c=>({...c,letterhead:{name:"Pesantren Uji"}}));
    const boarding=boardingAttendanceReport([{studentId:"s",studentName:"Santri Uji",nis:"123",roomId:"r",room:"Kamar Uji",status:"Hadir",markedAt:null}],"2026-12-18");
    const letter=documentLetterTable({documentId:"uji",number:"001/UJI",subject:"Undangan Uji",date:"2026-12-21",
      sender:"Pimpinan",recipient:"Wali",status:"approved",version:1,template:"invitation",
      approval:{name:"Admin Persetujuan",at:"2026-12-21T00:00:00Z"},
      body:"Dengan hormat,\\n\\nHadir pada hari Senin."},{name:"Pesantren Uji"});
    function PhotoDialogFixture() {
      const [open, setOpen] = React.useState("");
      return <div id="photo-dialog-fixture"><button onClick={()=>setOpen("student")}>Buka kartu</button><button onClick={()=>setOpen("wallet")}>Buka kartu dompet</button>
        {open && <AuthContext.Provider value={{role:"Admin",user:{uid:"admin",tenantId:"tenant"},isAuthenticated:true,isLoading:false}}><PrintableCardsDialog cards={open === "wallet"
          ? [{kind:"wallet",sourceId:"a1700000-0000-4000-8000-000000000031",walletId:"a1700000-0000-4000-8000-000000000031",name:"Santri Uji",number:"NIS 123"}]
          : [{kind:"student",sourceId:"a1700000-0000-4000-8000-000000000031",name:"Santri Uji",number:"NIS 123"},
          {kind:"student",sourceId:"a1700000-0000-4000-8000-000000000032",name:"Santri Kedua",number:"NIS 456"}]} onClose={()=>setOpen("")} /></AuthContext.Provider>}</div>;
    }
    function DashboardLayoutFixture() {
      const [account,setAccount]=React.useState("user-a");
      const [limited,setLimited]=React.useState(false);
      return <div id="dashboard-layout-fixture"><button onClick={()=>{const next=account==="user-a" ? "user-b" : "user-a"; window.fixtureDashboardAccount=next; setAccount(next);}}>Ganti akun</button>
        <button onClick={()=>setLimited(value=>!value)}>Ubah akses</button>
        <DashboardWidgetLayout key={account} tenantId="tenant-uji" userId={account}
          widgets={limited ? {admissions:<div>Widget pendaftar</div>} : {admissions:<div>Widget pendaftar</div>,students:<div>Widget santri</div>}} /></div>;
    }
    function HeaderNotificationFixture() {
      const [destination,setDestination]=React.useState("");
      return <div id="header-notification-fixture"><AuthContext.Provider value={{role:"Santri",
        user:{uid:"student-consent",tenantId:"tenant-uji",modulePermissions:{boarding:true,
          "boarding.tab.counseling-consent":true,"boarding.action.respond-counseling-consent":true}},isAuthenticated:true,isLoading:false}}>
        <HeaderNotifications onOpenCommunication={()=>setDestination("communication")}
          onOpenCounselingConsent={()=>setDestination("boarding-consent")} />
      </AuthContext.Provider>{destination && <p id="header-notification-destination">{destination}</p>}</div>;
    }
    createRoot(document.getElementById("root")).render(<>
      <HeaderNotificationFixture />
      <DashboardLayoutFixture />
      <div id="dashboard-report-fixture"><AuthContext.Provider value={{role:"Admin",user:{uid:"report-user",tenantId:"tenant-uji"},isAuthenticated:true,isLoading:false}}>
        <SupabaseDashboardOverview /></AuthContext.Provider></div>
      <div id="ppdb-application-fixture"><PpdbApplicationPrint candidate={{registrationId:"PPDB-UJI-01",name:"Calon Uji",gender:"P",grade:"SMP",previousSchool:"Sekolah Uji",phone:"081234",email:"uji@example.invalid",dateApplied:"2026-12-20"}} contact={false} selectionStatus={true} stageLabel="Terdaftar" /></div>
      <div id="dashboard-export-fixture"><ReportDownloads table={dashboard} filename="ringkasan-dashboard" printable /></div>
      <div id="financial-source-fixture"><FinancialReportVisuals formatAmount={v=>v}
        report={{profile:"sak_ep",assets:"100",liabilities:"30",netAssetsIncludingResult:"70",periodIncome:"40",periodExpense:"10",
          rows:[{accountId:"a",code:"1",label:"Kas",section:"asset",closing:"100",movement:"20"},
            {accountId:"l",code:"2",label:"Utang",section:"liability",closing:"30",movement:"0"},
            {accountId:"i",code:"4",label:"Pendapatan",section:"income",closing:"40",movement:"40"},
            {accountId:"e",code:"5",label:"Beban",section:"expense",closing:"10",movement:"10"}]}}
        onAccount={entry=>{window.selectedFinancialAccount=entry.account}} /></div>
      <PhotoDialogFixture />
      <div id="cashier-receipt-fixture"><FinanceCashier institution="Lembaga Kasir Uji" timeZone="Asia/Jakarta" locked={false}
        bills={[{id:"bill",subjectKey:"student:1",santriName:"Santri Kasir Uji",type:"SPP",period:"Desember",amount:100,paidAmount:100,status:"paid"}]}
        settle={async()=>({total:0,tendered:0,change:0,receipts:[]})} record={async()=>({receiptNo:"",remaining:0})}
        history={async()=>({rows:[{receiptNo:"KWT-KASIR-UJI",amount:100,method:"Tunai",date:"2026-12-20T10:00:00Z"}]})} /></div>
      <AcademicPreviewFixture />
      <div id="academic-report-workspace-fixture"><AuthContext.Provider value={{role:"Admin",user:{tenantId:"tenant"},
        isAuthenticated:true,isLoading:false}}><SupabaseAcademicReportPanel isAdmin={false} canExportClass /></AuthContext.Provider></div>
      <div id="academic-portal-fixture"><AuthContext.Provider value={{role:"Walisantri",user:{tenantId:"tenant"},
        isAuthenticated:true,isLoading:false}}><SupabaseAcademicPortal /></AuthContext.Provider></div>
      <div id="letter-preview"><LetterPrintPreview letterhead={branded} title="Pratinjau Uji" number="001/UJI"
        recipient="Wali Uji" body={"Isi <b>surat</b>"} approvedBy="Admin Persetujuan" /></div>
      <div id="unit-preview"><LetterPrintPreview letterhead={unitHead} title="Surat Unit" body="Isi unit" /></div>
      <div id="monthly"><Pph21MonthlyEstimator /></div><div id="annual"><Pph21AnnualEstimator /></div>
      <div id="pph23"><Pph23Estimator /></div><div id="ppn"><PpnEstimator /></div>
      <div id="pph-final-rent"><PphFinalRentEstimator /></div>
      <div id="fitrah"><ZakatFitrahEstimator /></div>
      <div id="donation-report"><DonationReceiptReport timeZone="Asia/Jakarta"
        receipts={[{status:"confirmed",fund_type:"zakat",received_at:new Date().toISOString(),amountExact:"100.25"}]} /></div>
      <div id="aging"><FinanceReceivableAging bills={[bill]} date="2026-12-18" unit="Semua unit" /></div>
      <div id="collection"><FinanceCollectionReport bills={[bill]} date="2026-12-18" timeZone="Asia/Jakarta" unit="Semua unit"
        ledger={[{id:"l",type:"income",sourceType:"bill",sourceId:"b",amount:20,date:"2026-12-18T01:00:00Z"}]} /></div>
      <div id="student-statement"><FinanceStudentStatement bills={[{...bill,subjectKey:"student:a",date:"2026-12-01",paidAmount:100,status:"paid"}]}
        date="2026-12-18" timeZone="Asia/Jakarta" unit="Semua unit"
        ledger={[{id:"l",type:"income",sourceType:"bill",sourceId:"b",amount:100,date:"2026-12-18T01:00:00Z",receiptNo:"R-1"}]} /></div>
      <div id="attendance"><StaffAttendanceRecap employees={[{id:"e",employeeNumber:"1",fullName:"Pegawai Uji",organizationUnitId:null}]}
        records={[{employeeId:"e",workDate:"2026-12-18",status:"present"}]} units={[]} today="2026-12-18" /></div>
      <div id="ranking"><TahfidzRankingExport ranking={ranking} loadRanking={async () => ({ ...ranking, hasMore:false,
        students:[...ranking.students,{...ranking.students[0],rank:2,name:"Santri Kedua"}] })} /></div>
      <div id="boarding"><button onClick={()=>void downloadAccountingPdf(boarding,"rekap-kehadiran-asrama-2026-12-18.pdf")}>PDF</button>
        <button onClick={()=>downloadAccountingWorkbook(boarding,"rekap-kehadiran-asrama-2026-12-18.xlsx")}>Excel</button></div>
      <div id="academic"><button onClick={()=>void downloadAccountingPdf(card,"rapor-akademik-test.pdf")}>PDF</button>
        <button onClick={()=>downloadAccountingWorkbook(card,"rapor-akademik-test.xlsx")}>Excel</button></div>
      <div id="financial-visual"><button onClick={()=>{printReport(financial);document.querySelector('iframe[title="Pratinjau cetak"]').contentWindow.print=()=>{};}}>Cetak</button>
        <button onClick={()=>void downloadAccountingPdf(financial,"visual-keuangan-uji.pdf")}>PDF</button></div>
      <div id="class-cards"><button onClick={()=>{printReports(cards);document.querySelector('iframe[title="Pratinjau cetak"]').contentWindow.print=()=>{};}}>Cetak</button>
        <button onClick={()=>void downloadAccountingPdfBatch(cards,"rapor-kelas-uji.pdf")}>PDF</button></div>
      <div id="letterhead"><button onClick={()=>{
        printReport({...card,letterhead:{name:"Pesantren Uji",address:"Jalan Uji",email:"uji@example.invalid"}});
        const frame=document.querySelector('iframe[title="Pratinjau cetak"]');
        frame.contentWindow.print=()=>{};
      }}>Cetak berkepala</button><button onClick={()=>void downloadAccountingPdf(
        {...card,letterhead:{name:"Pesantren Uji",address:"Jalan Uji"}}, "laporan-berkop-uji.pdf"
      )}>PDF berkepala</button></div>
      <div id="logo-test"><button onClick={()=>{
        printReport({...card,letterhead:branded});
        document.querySelector('iframe[title="Pratinjau cetak"]').contentWindow.print=()=>{};
      }}>Cetak logo</button><button onClick={()=>void downloadAccountingPdf({...card,letterhead:branded},"laporan-logo-uji.pdf")}>PDF logo</button></div>
      <div id="letter"><button onClick={()=>{printReport(letter);document.querySelector('iframe[title="Pratinjau cetak"]').contentWindow.print=()=>{};}}>Cetak</button>
        <button onClick={()=>void downloadAccountingPdf(letter,"surat-uji.pdf")}>PDF</button></div>
      <div id="cards"><style>{cardStyles}</style><div className="erp-card-grid">
        <PrintableCardFace institution="Pesantren Uji" design="green" card={{kind:"student",name:"Santri Uji",number:"NIS 123"}} />
        <PrintableCardFace institution="Pesantren Uji" design="blue" card={{kind:"alumni",name:"Alumni Uji",number:"NIS 456",detail:"Angkatan 2026"}} />
        <PrintableCardFace institution="Pesantren Uji" design="green" card={{kind:"wallet",name:"Santri Uji",number:"NIS 123",walletId:"a1700000-0000-4000-8000-000000000031"}} />
      </div><button onClick={()=>{printCardGrid(document.querySelector("#cards .erp-card-grid"));document.querySelector('iframe[title="Cetak kartu"]').contentWindow.print=()=>{};}}>Cetak kartu</button>
        <PrintableCardFace institution="Pesantren Uji" logo={logo} design="green" card={{kind:"student",name:"Santri Logo",number:"123"}} /></div>
    </>);
  ` },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "report-font-url", setup(builder) {
    builder.onResolve({ filter: /useReportLetterhead$/ }, args => args.importer.endsWith("PrintableCardsDialog.tsx")
      ? { path: "card-letterhead", namespace: "card-fixture" } : undefined);
    builder.onResolve({ filter: /authSession$/ }, args => args.importer.endsWith("PrintableCardsDialog.tsx")
      ? { path: "card-auth", namespace: "card-fixture" } : undefined);
    builder.onLoad({ filter: /.*/, namespace: "card-fixture" }, args => ({ contents: args.path === "card-auth"
      ? 'export async function getAccessToken() { return "fixture-token"; }'
      : 'export function useReportLetterhead() { return { name: "Pesantren Uji" }; }', loader: "js" }));
    builder.onResolve({ filter: /Amiri-Regular\.ttf\?url$/ }, () => ({ path: "font", namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: 'export default "/font.ttf"', loader: "js" }));
  } }],
});
const font = readFileSync(path.join(root, "src/assets/fonts/Amiri-Regular.ttf"));
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") res.writeHead(200, { "content-type": "application/javascript" }).end(bundle.outputFiles[0].contents);
  else if (req.url === "/font.ttf") res.writeHead(200, { "content-type": "font/ttf" }).end(font);
  else if (req.url === "/") res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><div id="root"></div><script src="/fixture.js"></script>');
  else res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profileRoot = path.join(root, "node_modules");
const profile = mkdtempSync(path.join(profileRoot, "erp4-report-browser-"));
const args = ["--headless=new", "--disable-background-networking", "--disable-extensions", "--disable-sync", "--no-first-run",
  "--no-default-browser-check", "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
const browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
let socket;
let testFailure;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function stopBrowser(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = stopped => {
      if (settled) return;
      settled = true; clearTimeout(timer); resolve(stopped);
    };
    const timer = setTimeout(() => finish(false), 10000);
    child.once("exit", () => finish(true));
    if (process.platform === "win32") {
      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      killer.once("error", () => child.kill());
      killer.once("exit", code => { if (code !== 0) child.kill(); });
    } else child.kill();
  });
}
async function wait(check, label) {
  for (let i = 0; i < 300; i++) { try { if (await check()) return; } catch { /* still loading */ } await delay(200); }
  throw new Error("Timeout: " + label);
}
try {
  const active = path.join(profile, "DevToolsActivePort");
  await wait(() => existsSync(active), "Chrome");
  const port = readFileSync(active, "utf8").split(/\r?\n/)[0];
  const tab = await (await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let seq = 0; const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data), item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error("Evaluasi halaman gagal: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    return result.result.value;
  };
  await command("Page.enable"); await command("Runtime.enable");
  await command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: profile });
  await command("Page.navigate", { url: "http://127.0.0.1:" + server.address().port + "/" });
  await wait(() => evaluate('Boolean(document.querySelector("#ranking button"))'), "tampilan laporan");
  await evaluate('document.querySelector(\'#header-notification-fixture button[aria-label="Notifikasi"]\').click()');
  await wait(() => evaluate('document.querySelector("#header-notification-fixture").textContent.includes("Tinjau persetujuan")'), "Notifikasi persetujuan konseling");
  const consentNotice = await evaluate('document.querySelector("#header-notification-fixture").textContent');
  assert.match(consentNotice, /menunggu tanggapan Anda/);
  assert.doesNotMatch(consentNotice, /Belum ada notifikasi/);
  assert.doesNotMatch(consentNotice, /Santri Rahasia|Keluarga|2026-12-27/);
  await evaluate('document.querySelector(\'#header-notification-fixture button:not([aria-label="Notifikasi"])\').click()');
  await wait(() => evaluate('document.querySelector("#header-notification-destination")?.textContent === "boarding-consent"'), "Tautan portal persetujuan");
  await evaluate('document.querySelector(\'#dashboard-export-fixture button:nth-child(3)\').click(); document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentWindow.print=()=>{}');
  const dashboardPrint = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent');
  assert.match(dashboardPrint, /Pesantren Uji/); assert.match(dashboardPrint, /Diterima/);
  assert.match(dashboardPrint, /Tren arus kas/); assert.doesNotMatch(dashboardPrint, /987654/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove(); document.querySelector(\'#dashboard-export-fixture button:nth-child(2)\').click()');
  const dashboardExcel = path.join(profile, "ringkasan-dashboard.xlsx");
  await wait(() => existsSync(dashboardExcel) && readFileSync(dashboardExcel).length > 100, "Excel dashboard");
  const dashboardSheet = strFromU8(unzipSync(readFileSync(dashboardExcel))["xl/worksheets/sheet1.xml"]);
  assert.match(dashboardSheet, /Pesantren Uji/); assert.match(dashboardSheet, /Diterima/); assert.doesNotMatch(dashboardSheet, /987654/);
  await evaluate('document.querySelector(\'#dashboard-export-fixture button:first-child\').click()');
  const dashboardPdf = path.join(profile, "ringkasan-dashboard.pdf");
  await wait(() => existsSync(dashboardPdf) && readFileSync(dashboardPdf).length > 100, "PDF dashboard");
  assert.equal(readFileSync(dashboardPdf).subarray(0, 4).toString(), "%PDF");
  await wait(() => evaluate('Boolean(document.querySelector("#academic-portal-fixture article button")?.textContent.includes("Lihat rapor"))'), "Rapor portal wali");
  await evaluate('document.querySelector("#academic-portal-fixture article button").click()');
  await wait(() => evaluate('Boolean(document.querySelector("dialog[open]"))'), "Pratinjau rapor wali");
  const portalPreview = await evaluate('document.querySelector("dialog[open]").textContent');
  assert.match(portalPreview, /Nama Terbit/); assert.match(portalPreview, /Kop Terbit/); assert.match(portalPreview, /Rapor Resmi/);
  await evaluate('[...document.querySelector("dialog[open]").querySelectorAll("button")].find(b=>b.textContent==="Unduh Excel").click()');
  const portalExcel = path.join(profile, "rapor-akademik-report-a.xlsx");
  await wait(() => existsSync(portalExcel) && readFileSync(portalExcel).length > 100, "Excel rapor wali");
  const portalSheet = strFromU8(unzipSync(readFileSync(portalExcel))["xl/worksheets/sheet1.xml"]);
  assert.match(portalSheet, /Nama Terbit/); assert.match(portalSheet, /Kop Terbit/);
  await evaluate('[...document.querySelector("dialog[open]").querySelectorAll("button")].find(b=>b.textContent==="Unduh PDF").click()');
  const portalPdf = path.join(profile, "rapor-akademik-report-a.pdf");
  await wait(() => existsSync(portalPdf) && readFileSync(portalPdf).length > 100, "PDF rapor wali");
  assert.equal(readFileSync(portalPdf).subarray(0, 4).toString(), "%PDF");
  await evaluate('[...document.querySelector("dialog[open]").querySelectorAll("button")].find(b=>b.textContent==="Cetak").click(); document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentWindow.print=()=>{}');
  assert.match(await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent'), /Nama Terbit/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove(); document.querySelector("dialog[open] button").click()');
  await evaluate('(() => {const s=document.querySelector("#academic-portal-student"); s.value="student-b"; s.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await wait(() => evaluate('document.querySelector("#academic-portal-fixture").textContent.includes("Belum ada rapor yang diterbitkan")'), "Pergantian santri portal");
  assert.equal(await evaluate('Boolean(document.querySelector("#academic-portal-fixture article button"))'), false);
  await evaluate('document.querySelector(\'#financial-source-fixture [aria-label="Lihat rincian Laba / rugi"]\').click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"]\'))'), "Rincian grafik keuangan");
  assert.match(await evaluate('document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"]\').textContent'), /Pendapatan.*Beban/);
  await evaluate('document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"] li button\').click()');
  await wait(() => evaluate('window.selectedFinancialAccount === "i"'), "Jurnal akun sumber");
  assert.equal(await evaluate('window.selectedFinancialAccount'), "i");
  await evaluate('document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"] header button\').click()');
  await wait(() => evaluate('!document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"]\')'), "Tutup rincian");
  assert.equal(await evaluate('Boolean(document.querySelector(\'#financial-source-fixture [aria-label="Rincian sumber ringkasan"]\'))'), false);
  await evaluate('document.querySelector("#academic-preview-fixture button").click()');
  await wait(() => evaluate('Boolean(document.querySelector("#academic-preview-fixture dialog[open]"))'), "Pratinjau rapor");
  const academicPreview = await evaluate('document.querySelector("#academic-preview-fixture dialog").textContent');
  assert.match(academicPreview, /Draf pratinjau/); assert.match(academicPreview, /Fikih/); assert.match(academicPreview, /85/);
  assert.match(academicPreview, /Rata-rata penilaian per mata pelajaran/);
  assert.equal(await evaluate('Boolean(document.querySelector(\'#academic-preview-fixture [style*="85%"]\'))'), true);
  await evaluate('document.querySelector("#academic-preview-fixture dialog button").click()');
  await wait(() => evaluate('Boolean(document.querySelector("#academic-report-workspace-fixture select"))'), "Daftar rapor kelas");
  const selectReportOption = async (index, value) => evaluate(`(() => {
    const select=document.querySelectorAll("#academic-report-workspace-fixture select")[${index}];
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,${JSON.stringify(value)});
    select.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await selectReportOption(1, "b");
  await wait(() => evaluate('document.querySelector("#academic-report-workspace-fixture").textContent.includes("Santri Draf")'), "Filter kelas rapor");
  assert.doesNotMatch(await evaluate('document.querySelector("#academic-report-workspace-fixture").textContent'), /Santri Terbit/);
  await selectReportOption(2, "published");
  await wait(() => evaluate('document.querySelector("#academic-report-workspace-fixture").textContent.includes("Tidak ada rapor yang sesuai")'), "Filter status rapor");
  await selectReportOption(0, "a");
  await evaluate('(() => {const root=document.querySelector("#academic-report-workspace-fixture"); [...root.querySelectorAll("button")].find(b=>b.textContent.includes("Pratinjau rekap kelas")).click();})()');
  await wait(() => evaluate('Boolean(document.querySelector("#academic-report-workspace-fixture dialog[open]"))'), "Pratinjau rekap kelas");
  const classPreview = await evaluate('document.querySelector("#academic-report-workspace-fixture dialog").textContent');
  assert.match(classPreview, /Rekap Rapor Akademik Kelas/); assert.match(classPreview, /Rata-rata penilaian kelas/);
  assert.equal(await evaluate('Boolean(document.querySelector(\'#academic-report-workspace-fixture dialog [style*="90%"]\'))'), true);
  await evaluate('document.querySelector("#academic-report-workspace-fixture dialog button").click()');
  await selectReportOption(0, "b");
  await evaluate('(() => {const root=document.querySelector("#academic-report-workspace-fixture"); [...root.querySelectorAll("button")].find(b=>b.textContent.includes("Pratinjau rekap kelas")).click();})()');
  await wait(() => evaluate('Boolean(document.querySelector("#academic-report-workspace-fixture [role=alert]"))'), "Rekap belum terbit ditolak");
  assert.equal(await evaluate('Boolean(document.querySelector("#academic-report-workspace-fixture dialog[open]"))'), false);
  await wait(() => evaluate('Boolean(document.querySelector("#letter-preview img")?.src.startsWith("data:image/png"))'), "Logo pratinjau surat");
  const previewText = await evaluate('document.querySelector("#letter-preview").textContent');
  assert.match(previewText, /Pratinjau Uji/); assert.match(previewText, /001\/UJI/);
  assert.match(previewText, /Isi <b>surat<\/b>/); assert.match(previewText, /Admin Persetujuan/);
  const unitPreview = await evaluate('document.querySelector("#unit-preview").textContent');
  assert.match(unitPreview, /Unit Uji/); assert.match(unitPreview, /Alamat Unit/);
  assert.equal(await evaluate('document.querySelectorAll("#unit-preview img").length'), 0);
  await evaluate('document.querySelector("#financial-visual button").click()');
  const financialPrint = await evaluate(`(() => { const d=document.querySelector('iframe[title="Pratinjau cetak"]').contentDocument;
    return {text:d.body.textContent,tracks:d.querySelectorAll(".visual-track").length,negative:d.querySelectorAll(".visual-negative").length}; })()`);
  assert.match(financialPrint.text, /Arus kas neto per aktivitas/); assert.match(financialPrint.text, /Rp -12/);
  assert.match(financialPrint.text, /Ringkasan belum lengkap/); assert.equal(financialPrint.tracks, 9);
  assert.ok(financialPrint.negative >= 2);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelectorAll("#financial-visual button")[1].click()');
  const visualPdf = path.join(profile, "visual-keuangan-uji.pdf");
  await wait(() => existsSync(visualPdf) && readFileSync(visualPdf).length > 100, "PDF visual keuangan");
  assert.equal(readFileSync(visualPdf).subarray(0, 4).toString(), "%PDF");
  const visualPdfSource = readFileSync(visualPdf).toString("latin1"), visualGlyphs = new Map();
  for (const section of visualPdfSource.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of section[1].matchAll(/<([0-9a-f]{4})><([0-9a-f]{4})>/gi))
      visualGlyphs.set(pair[1].toLowerCase(), String.fromCharCode(parseInt(pair[2], 16)));
  }
  const visualPdfText = [...visualPdfSource.matchAll(/<([0-9a-f]+)> Tj/gi)].map(match =>
    (match[1].match(/.{4}/g) || []).map(code => visualGlyphs.get(code.toLowerCase()) || "").join("")).join("\n");
  assert.match(visualPdfText, /Arus kas neto per aktivitas/); assert.match(visualPdfText, /Ringkasan belum lengkap/);
  await wait(() => evaluate('[...document.querySelectorAll("#dashboard-layout-fixture button")].some(b=>b.textContent.includes("Atur dashboard") && !b.disabled)'), "Dashboard siap");
  await evaluate('[...document.querySelectorAll("#dashboard-layout-fixture button")].find(b=>b.textContent.includes("Atur dashboard")).click()');
  await wait(() => evaluate('!!document.querySelector("#dashboard-layout-fixture [aria-label=\\"Naikkan students\\"]")'), "Pengaturan widget");
  await evaluate(`(() => { const root=document.querySelector("#dashboard-layout-fixture");
    root.querySelector('[aria-label="Naikkan students"]').click(); })()`);
  await evaluate(`(() => { const root=document.querySelector("#dashboard-layout-fixture");
    const label=[...root.querySelectorAll("label")].find(l=>l.textContent.includes("Total pendaftar PPDB")); label.querySelector("input").click();
    const size=root.querySelector('[aria-label="Ukuran Santri aktif"]'); size.value="4"; size.dispatchEvent(new Event("change",{bubbles:true}));
    [...root.querySelectorAll("button")].find(b=>b.textContent==="Simpan").click(); })()`);
  await wait(() => evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Tampilan dashboard berhasil disimpan")'), "Dashboard tersimpan");
  assert.equal(await evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar")'), false);
  assert.equal(await evaluate('window.fixtureDashboardLayouts["user-a"][0].id'), "students");
  await evaluate('document.querySelector("#dashboard-layout-fixture > button").click()');
  await wait(() => evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar")'), "Preferensi akun terpisah");
  await evaluate('document.querySelector("#dashboard-layout-fixture > button").click()');
  await wait(() => evaluate('!document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar") && !document.querySelector("#dashboard-layout-fixture section button").disabled'), "Preferensi tersimpan");
  await evaluate('document.querySelectorAll("#dashboard-layout-fixture > button")[1].click()');
  await wait(() => evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar") && !document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget santri")'), "Dashboard menyesuaikan akses");
  assert.equal(await evaluate('window.fixtureDashboardLayouts["user-a"].find(w=>w.id==="admissions").visible'), false);
  await evaluate('document.querySelectorAll("#dashboard-layout-fixture > button")[1].click()');
  await wait(() => evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget santri") && !document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar")'), "Preferensi asli dipertahankan");
  await evaluate('window.fixtureDashboardLayoutMissing=true; document.querySelector("#dashboard-layout-fixture > button").click()');
  await wait(() => evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Pengaturan dashboard pribadi belum tersedia")'), "Fallback preferensi dashboard");
  assert.equal(await evaluate('[...document.querySelectorAll("#dashboard-layout-fixture button")].some(b=>b.textContent.includes("Atur dashboard"))'), false);
  assert.equal(await evaluate('document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget pendaftar") && document.querySelector("#dashboard-layout-fixture").textContent.includes("Widget santri")'), true);
  await evaluate('window.fixtureDashboardLayoutMissing=false; document.querySelector("#dashboard-layout-fixture > button").click()');
  await wait(() => evaluate('[...document.querySelectorAll("#dashboard-layout-fixture button")].some(b=>b.textContent.includes("Atur dashboard") && !b.disabled)'), "Preferensi dashboard tersedia kembali");
  await evaluate(`(() => { const saved=window.fixtureDashboardLayouts["user-a"];
    window.fixtureDashboardLayouts["report-user"]=saved.map(w=>({...w,visible:w.id==="students"}));
    window.fixtureDashboardAccount="report-user";
    const root=document.querySelector("#dashboard-report-fixture"), select=root.querySelectorAll("select")[1];
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,"layout"); select.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await evaluate('[...document.querySelectorAll("#dashboard-report-fixture button")].find(b=>b.textContent.includes("Siapkan laporan")).click()');
  await wait(() => evaluate('!!document.querySelector("#dashboard-report-fixture [aria-label=\\"Unduh laporan dashboard\\"]")'), "Laporan sesuai tampilan");
  await evaluate('[...document.querySelectorAll("#dashboard-report-fixture button")].find(b=>b.textContent==="Cetak").click()');
  const savedDashboardPrint = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent');
  assert.match(savedDashboardPrint, /Santri aktif/); assert.doesNotMatch(savedDashboardPrint, /Total pendaftar/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate(`(() => { const select=document.querySelectorAll("#dashboard-report-fixture select")[1];
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,"all"); select.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await evaluate('[...document.querySelectorAll("#dashboard-report-fixture button")].find(b=>b.textContent.includes("Siapkan laporan")).click()');
  await wait(() => evaluate('!!document.querySelector("#dashboard-report-fixture [aria-label=\\"Unduh laporan dashboard\\"]")'), "Laporan lengkap");
  await evaluate('[...document.querySelectorAll("#dashboard-report-fixture button")].find(b=>b.textContent==="Cetak").click()');
  const fullDashboardPrint = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent');
  assert.match(fullDashboardPrint, /Total pendaftar/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelector("#ppdb-application-fixture button").click()');
  const ppdbPrint = await evaluate(`(() => { const f=document.querySelector('iframe[title="Pratinjau cetak"]');
    const text=f.contentDocument.body.textContent; f.contentWindow.print=()=>{}; return text; })()`);
  assert.match(ppdbPrint, /Lembaga Kasir Uji/); assert.match(ppdbPrint, /Jalan Kasir Uji/);
  assert.match(ppdbPrint, /PPDB-UJI-01/); assert.match(ppdbPrint, /Terdaftar/); assert.doesNotMatch(ppdbPrint, /uji@example.invalid/);
  await evaluate(`document.querySelector('iframe[title="Pratinjau cetak"]').remove(); document.querySelectorAll("#ppdb-application-fixture button")[1].click()`);
  const ppdbPdf = path.join(profile, "formulir-pendaftaran-ppdb.pdf");
  await wait(() => existsSync(ppdbPdf) && readFileSync(ppdbPdf).length > 100, "PDF formulir PPDB");
  assert.equal(readFileSync(ppdbPdf).subarray(0, 4).toString(), "%PDF");
  await evaluate('document.querySelector("#cashier-receipt-fixture button").click()');
  await wait(() => evaluate('!!document.querySelector("#cashier-receipt-fixture select")'), "Loket terbuka");
  await evaluate(`(() => { const s=document.querySelector("#cashier-receipt-fixture select");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,"student:1");
    s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('[...document.querySelectorAll("#cashier-receipt-fixture button")].some(b=>b.textContent==="Riwayat")'), "Riwayat kasir");
  await evaluate('[...document.querySelectorAll("#cashier-receipt-fixture button")].find(b=>b.textContent==="Riwayat").click()');
  await wait(() => evaluate('[...document.querySelectorAll("#cashier-receipt-fixture button")].some(b=>b.textContent==="Cetak kuitansi")'), "Cetak kuitansi tersedia");
  await evaluate('[...document.querySelectorAll("#cashier-receipt-fixture button")].find(b=>b.textContent==="Cetak kuitansi").click()');
  const cashierPrint = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent');
  assert.match(cashierPrint, /Lembaga Kasir Uji/); assert.match(cashierPrint, /Jalan Kasir Uji/);
  assert.match(cashierPrint, /KWT-KASIR-UJI/); assert.match(cashierPrint, /Santri Kasir Uji/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentWindow.print=()=>{}; document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelector("#letterhead button").click()');
  const printedHead = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.querySelector("header").textContent');
  assert.match(printedHead, /Pesantren Uji/); assert.match(printedHead, /Jalan Uji/); assert.match(printedHead, /uji@example.invalid/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelectorAll("#letterhead button")[1].click()');
  const letterheadPdf = path.join(profile, "laporan-berkop-uji.pdf");
  await wait(() => existsSync(letterheadPdf) && readFileSync(letterheadPdf).length > 100, "PDF berkepala");
  assert.match(readFileSync(letterheadPdf).toString("latin1"), /Pesantren Uji/);
  await evaluate('document.querySelector("#logo-test button").click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'iframe[title="Pratinjau cetak"]\')?.contentDocument.querySelector(".letterhead-logo")?.src.startsWith("data:image/png"))'), "Logo cetak");
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelectorAll("#logo-test button")[1].click()');
  const logoPdf = path.join(profile, "laporan-logo-uji.pdf");
  await wait(() => existsSync(logoPdf) && readFileSync(logoPdf).length > 100, "PDF logo");
  assert.match(readFileSync(logoPdf).toString("latin1"), /\/Subtype \/Image/);
  assert.equal(await evaluate('document.querySelectorAll("#cards .erp-card-logo").length'), 1);
  await evaluate('document.querySelector("#letter button").click()');
  const printedLetter = await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').contentDocument.body.textContent');
  assert.match(printedLetter, /Undangan Uji/); assert.match(printedLetter, /Hadir pada hari Senin/);
  assert.match(printedLetter, /Disetujui oleh: Admin Persetujuan/);
  await evaluate('document.querySelectorAll("#letter button")[1].click()');
  const letterPdf = path.join(profile, "surat-uji.pdf");
  await wait(() => existsSync(letterPdf) && readFileSync(letterPdf).length > 100, "PDF surat");
  assert.match(readFileSync(letterPdf).toString("latin1"), /Pesantren Uji/);
  const letterPdfSource = readFileSync(letterPdf).toString("latin1");
  const glyphs = new Map();
  for (const section of letterPdfSource.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of section[1].matchAll(/<([0-9a-f]{4})><([0-9a-f]{4})>/gi)) {
      glyphs.set(pair[1].toLowerCase(), String.fromCharCode(parseInt(pair[2], 16)));
    }
  }
  const pdfText = [...letterPdfSource.matchAll(/<([0-9a-f]+)> Tj/gi)].map(match =>
    (match[1].match(/.{4}/g) || []).map(code => glyphs.get(code.toLowerCase()) || "").join("")).join("\n");
  assert.ok(pdfText.includes("Admin Persetujuan"), "Nama pemberi persetujuan tercetak di PDF");
  assert.ok(pdfText.includes("2026-12-21T00:00:00Z"), "Waktu persetujuan tercetak di PDF");
  await evaluate('document.querySelectorAll(\'iframe[title="Pratinjau cetak"]\').forEach(frame => frame.remove())');
  await evaluate('document.querySelector("#class-cards button").click()');
  const batchPrint = await evaluate(`(() => {
    const d = document.querySelector('iframe[title="Pratinjau cetak"]').contentDocument;
    return { pages: d.querySelectorAll(".print-page").length, text: d.body.textContent, css: d.head.textContent };
  })()`);
  assert.equal(batchPrint.pages, 2); assert.match(batchPrint.text, /Santri Uji/); assert.match(batchPrint.text, /Santri Kedua/);
  assert.match(batchPrint.css, /break-before: page/);
  await evaluate('document.querySelector(\'iframe[title="Pratinjau cetak"]\').remove()');
  await evaluate('document.querySelectorAll("#class-cards button")[1].click()');
  const batchPdf = path.join(profile, "rapor-kelas-uji.pdf");
  await wait(() => existsSync(batchPdf) && readFileSync(batchPdf).length > 100, "PDF rapor kelas");
  const batchBytes = readFileSync(batchPdf).toString("latin1");
  assert.match(batchBytes, /^%PDF/);
  assert.ok((batchBytes.match(/\/Type \/Page\b/g) || []).length >= 2, "Setiap rapor harus dimulai pada halaman baru.");
  await evaluate('document.querySelector("#cards button").click()');
  const cardPrint = await evaluate('(() => {const d=document.querySelector(\'iframe[title="Cetak kartu"]\').contentDocument;return {text:d.body.textContent,cards:d.querySelectorAll(".erp-card").length,qr:d.querySelectorAll("svg").length,css:d.head.textContent}})()');
  assert.match(cardPrint.text, /Kartu Santri/); assert.match(cardPrint.text, /Kartu Alumni/);
  assert.match(cardPrint.text, /Kartu Dompet Santri/); assert.equal(cardPrint.cards, 3); assert.equal(cardPrint.qr, 1);
  assert.match(cardPrint.css, /85.6mm/);
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\')?.remove()');
  await evaluate('document.querySelector("#photo-dialog-fixture button").click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] input[type="file"]\'))'), "Dialog foto kartu");
  await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] button[aria-expanded]\').click()');
  await wait(() => evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"]\').textContent.includes("Santri Historis")'), "Riwayat kartu");
  await evaluate(`(async () => {
    const canvas = document.createElement("canvas"); canvas.width=80; canvas.height=100;
    canvas.getContext("2d").fillRect(0,0,80,100);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    const files=new DataTransfer(); files.items.add(new File([blob],"foto-uji.png",{type:"image/png"}));
    const input=document.querySelector('[aria-label="Pratinjau kartu"] input[type="file"]');
    input.files=files.files; input.dispatchEvent(new Event("change",{bubbles:true}));
  })()`);
  await wait(() => evaluate('Boolean(document.querySelector(\'.erp-card-photo[src^="data:image/jpeg"]\'))'), "Foto diproses lokal");
  assert.equal(await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] > button\').disabled'), true);
  await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] input[type="checkbox"]\').click()');
  await wait(() => evaluate('!document.querySelector(\'[aria-label="Pratinjau kartu"] > button\').disabled'), "Izin foto");
  await evaluate(`(() => {
    const select=document.querySelector('[aria-label="Pratinjau kartu"] fieldset select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,"1");
    select.dispatchEvent(new Event("change",{bubbles:true}));
  })()`);
  await evaluate(`(() => {
    const input=document.querySelector('[aria-label="Pratinjau kartu"] input[type="file"]');
    const files=new DataTransfer(); files.items.add(new File(["invalid"],"bad.png",{type:"image/png"}));
    input.files=files.files; input.dispatchEvent(new Event("change",{bubbles:true}));
  })()`);
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] [role="alert"]\'))'), "Foto tidak valid ditolak");
  assert.equal(await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] > button\').disabled'), true);
  await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] [role="alert"] button\').click()');
  await wait(() => evaluate('!document.querySelector(\'[aria-label="Pratinjau kartu"] > button\').disabled'), "Cetak tanpa foto kedua");
  await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] > button\').click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'iframe[title="Cetak kartu"]\'))'), "Pratinjau cetak tersiapkan");
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').contentWindow.print=()=>{}');
  assert.deepEqual(await evaluate('window.lastCardRequest.photos'), [true,false]);
  assert.equal(await evaluate('JSON.stringify(window.lastCardRequest).includes("data:image")'), false);
  assert.equal(await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').contentDocument.querySelectorAll(".erp-card-photo").length'), 1);
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').remove(); document.querySelector(\'[aria-label="Pratinjau kartu"] button[aria-expanded]\').click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] details button\'))'), "Cetak ulang tersedia");
  await evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] details button\').click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'iframe[title="Cetak kartu"]\'))'), "Cetak ulang tersiapkan");
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').contentWindow.print=()=>{}');
  const reprint = await evaluate('(() => {const d=document.querySelector(\'iframe[title="Cetak kartu"]\').contentDocument;return {text:d.body.textContent,images:d.querySelectorAll("img").length,blue:!!d.querySelector(".erp-card-alt")}})()');
  assert.match(reprint.text, /Santri Historis/); assert.match(reprint.text, /Pesantren Historis/);
  assert.equal(reprint.images, 0); assert.equal(reprint.blue, true);
  assert.equal(await evaluate('window.lastReprintRequest.originalId'), "a1700000-0000-4000-8000-000000000041");
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').remove(); document.querySelector(\'[aria-label="Pratinjau kartu"] button\').click()');
  await evaluate('document.querySelector("#photo-dialog-fixture button").click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] select\'))'), "Dialog desain kartu");
  await evaluate(`(() => { const s=document.querySelector('[aria-label="Pratinjau kartu"] select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,"custom"); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] input[type="file"]\'))'), "Unggah desain");
  await evaluate(`(async () => { const canvas=document.createElement("canvas"); canvas.width=160; canvas.height=100;
    canvas.getContext("2d").fillRect(0,0,160,100); const blob=await new Promise(r=>canvas.toBlob(r,"image/png"));
    const files=new DataTransfer(); files.items.add(new File([blob],"desain.png",{type:"image/png"}));
    const input=document.querySelector('[aria-label="Pratinjau kartu"] input[type="file"]'); input.files=files.files; input.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('Boolean(document.querySelector(".erp-card-artwork"))'), "Pratinjau desain");
  await evaluate(`(() => { const input=[...document.querySelectorAll('[aria-label="Pratinjau kartu"] label input')].find(i=>i.parentElement.textContent.includes("Nama desain"));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Desain Uji"); input.dispatchEvent(new Event("input",{bubbles:true})); })()`);
  await wait(() => evaluate('Boolean([...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] button\')].find(b=>b.textContent==="Simpan desain" && !b.disabled))'), "Simpan desain aktif");
  await evaluate('[...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] button\')].find(b=>b.textContent==="Simpan desain").click()');
  await wait(() => evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"]\').textContent.includes("versi 1 tersimpan")'), "Versi desain pertama");
  await evaluate(`(() => {const input=document.querySelector('[aria-label="Pratinjau kartu"] input[type="number"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"7"); input.dispatchEvent(new Event("input",{bubbles:true})); })()`);
  await evaluate('[...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] button\')].find(b=>b.textContent==="Simpan desain").click()');
  await wait(() => evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"]\').textContent.includes("versi 2 tersimpan")'), "Versi desain kedua");
  await evaluate(`(() => { const s=document.querySelector('[aria-label="Pratinjau kartu"] select');
    const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set;
    set.call(s,"blue"); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await evaluate(`(() => { const s=document.querySelector('[aria-label="Pratinjau kartu"] select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,"custom"); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('[...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] select\')].some(e=>e.textContent.includes("versi 2"))'), "Daftar desain tersimpan");
  await evaluate(`(() => { const s=[...document.querySelectorAll('[aria-label="Pratinjau kartu"] select')].find(e=>e.textContent.includes("versi 2"));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,window.fixtureDesigns[0].id); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('document.querySelector(\'[aria-label="Pratinjau kartu"] input[type="number"]\')?.value==="7"'), "Posisi desain tersimpan dipulihkan");
  await evaluate('[...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] button\')].find(b=>b.textContent.startsWith("Cetak 2 kartu")).click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'iframe[title="Cetak kartu"]\'))'), "Cetak desain tersimpan");
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').contentWindow.print=()=>{}');
  assert.ok(await evaluate('Boolean(window.lastCardRequest.designId)'));
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').remove(); document.querySelector(\'[aria-label="Pratinjau kartu"] button\').click()');
  await evaluate('document.querySelectorAll("#photo-dialog-fixture button")[1].click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] select\'))'), "Dialog kartu dompet");
  await evaluate(`(() => { const s=document.querySelector('[aria-label="Pratinjau kartu"] select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,"custom"); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] input[type="file"]\'))'), "Desain kartu dompet");
  assert.ok(await evaluate(`(() => { const label=[...document.querySelectorAll('[aria-label="Pratinjau kartu"] label')].find(l=>l.textContent.trim()==="QR");
    return !!label?.querySelector('input:checked:disabled'); })()`));
  await evaluate(`(async () => {const canvas=document.createElement("canvas");canvas.width=160;canvas.height=100;
    const blob=await new Promise(r=>canvas.toBlob(r,"image/png")); const files=new DataTransfer(); files.items.add(new File([blob],"dompet.png",{type:"image/png"}));
    const input=document.querySelector('[aria-label="Pratinjau kartu"] input[type="file"]');input.files=files.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()`);
  await wait(() => evaluate('Boolean(document.querySelector(\'[aria-label="Pratinjau kartu"] .erp-card-custom svg\'))'), "QR kartu dompet");
  assert.equal(await evaluate('document.querySelectorAll(\'[aria-label="Pratinjau kartu"] .erp-card-custom svg\').length'), 1);
  await evaluate('[...document.querySelectorAll(\'[aria-label="Pratinjau kartu"] button\')].find(b=>b.textContent.startsWith("Cetak 1 kartu")).click()');
  await wait(() => evaluate('Boolean(document.querySelector(\'iframe[title="Cetak kartu"]\'))'), "Cetak kartu dompet");
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').contentWindow.print=()=>{}');
  assert.ok(await evaluate('window.lastCardRequest.design==="custom" && window.lastCardRequest.layout.qr.visible'));
  await evaluate('document.querySelector(\'iframe[title="Cetak kartu"]\').remove(); document.querySelector(\'[aria-label="Pratinjau kartu"] button\').click()');
  // Exercise controlled tax forms in an isolated browser, without calling an API.
  async function exerciseTaxForm(config) {
    const root = document.querySelector("#" + config.id);
    const details = root.querySelector("details");
    if (details) details.open = true;
    const inputs = [...root.querySelectorAll('input:not([type="checkbox"])')];
    const selects = [...root.querySelectorAll("select")];
    const pause = () => new Promise(resolve => setTimeout(resolve, 30));
    const setValue = async (element, value) => {
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
      element.dispatchEvent(new Event(element instanceof HTMLInputElement ? "input" : "change", { bubbles: true }));
      await pause();
    };
    for (let i = 0; i < inputs.length; i++) await setValue(inputs[i], config.inputs[i]);
    for (let i = 0; i < selects.length; i++) await setValue(selects[i], config.selects[i]);
    root.querySelector('input[type="checkbox"]')?.click();
    await pause();
    root.querySelector('button[type="submit"]').click();
    await pause();
    const result = root.querySelector('[role="status"]')?.textContent ?? "";
    await setValue(inputs[0], "1");
    return { result, cleared: !root.querySelector('[role="status"]') };
  }
  for (const config of [
    { id: "monthly", inputs: ["6000000"], selects: ["TK/0", "regular"], expected: "45.000" },
    { id: "annual", inputs: ["100000000", "0"], selects: ["TK/0"], expected: "2.300.000" },
    { id: "pph23", inputs: ["1000000"], selects: ["service"], expected: "20.000" },
    { id: "pph-final-rent", inputs: ["215000000"], selects: [], expected: "21.500.000" },
    { id: "ppn", inputs: ["1000000"], selects: ["other11of12"], expected: "110.000" },
    { id: "fitrah", inputs: ["4", "50000"], selects: [], expected: "200.000" },
  ]) {
    const result = await evaluate("(" + exerciseTaxForm.toString() + ")(" + JSON.stringify(config) + ")");
    assert.ok(result.result.includes(config.expected), config.id + ": " + result.result);
    assert.ok(result.cleared, config.id + " menampilkan hasil lama setelah input berubah");
  }
  for (const format of ["pdf", "xlsx"]) {
    await evaluate(`(() => { const root=document.querySelector("#donation-report"); root.querySelector("details").open=true;
      [...root.querySelectorAll("button")].find(b=>b.textContent.includes("${format === "pdf" ? "PDF" : "Excel"}")).click(); })()`);
    const findFile = () => readdirSync(profile).find(name => name.startsWith("penerimaan-donasi-") && name.endsWith("." + format));
    await wait(() => Boolean(findFile()), "laporan donasi " + format);
    const bytes = readFileSync(path.join(profile, findFile()));
    if (format === "pdf") assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    else {
      const sheet = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]);
      assert.match(sheet, /Zakat/); assert.match(sheet, /100.25/);
    }
  }
  await evaluate(`(() => { const root=document.querySelector("#student-statement"); root.querySelector("details").open=true;
    const select=root.querySelector("select"); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,"student:a");
    select.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(() => evaluate('Boolean(document.querySelector("#student-statement button"))'), "mutasi tagihan");
  for (const format of ["pdf", "xlsx"]) {
    const label = format === "pdf" ? "PDF" : "Excel";
    await evaluate(`(() => { const root=document.querySelector("#student-statement");
      [...root.querySelectorAll("button")].find(b=>b.textContent.includes("${label}")).click(); })()`);
    const file = path.join(profile, "mutasi-tagihan-2026-12-18." + format);
    await wait(() => existsSync(file) && readFileSync(file).length > 100, "mutasi tagihan " + format);
    const bytes = readFileSync(file);
    if (format === "pdf") assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    else { const sheet = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]); assert.match(sheet, /R-1/); assert.match(sheet, /Saldo akhir/); }
  }
  for (const [section, stem] of [["aging", "umur-piutang-"], ["collection", "penerimaan-tagihan-"],
    ["attendance", "rekap-kehadiran-pegawai-"], ["ranking", "peringkat-tahfidz-"], ["academic", "rapor-akademik-test"], ["boarding", "rekap-kehadiran-asrama-"], ["followup", "tindak-lanjut-tagihan-"]]) {
    for (const format of ["pdf", "xlsx"]) {
      const label = format === "pdf" ? "PDF" : "Excel";
      await evaluate(`(() => {const root=document.querySelector("#${section === "followup" ? "aging" : section}"); const detail=root.querySelector("details"); if(detail) detail.open=true;
        const button=[...root.querySelectorAll("button")].find(b=>b.textContent.includes("${label}") && ${section === "followup" ? 'b.textContent.includes("tindak lanjut")' : 'true'}); if(!button) throw Error("Tombol hilang"); button.click();})()`);
      const filename = section === "academic" ? stem + "." + format : section === "attendance"
        ? stem + "2026-12-01-2026-12-18." + format : stem + "2026-12-18." + format;
      const file = path.join(profile, filename);
      await wait(() => existsSync(file) && readFileSync(file).length > 100, filename);
      const bytes = readFileSync(file);
      if (format === "pdf") assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      else {
        assert.equal(bytes.subarray(0, 2).toString(), "PK");
        const sheet = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]);
        assert.match(sheet, section === "boarding" ? /Kamar Uji/ : section === "academic" ? /Santri Terbit/ : /Santri Uji|Pegawai Uji/);
        if (section === "academic") {
          assert.match(sheet, /Santri Terbit/); assert.match(sheet, /Kop Terbit/);
          assert.match(sheet, /Versi templat/); assert.match(sheet, /Terbit/);
          const parts = unzipSync(bytes);
          for (const name of ["xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/_rels/workbook.xml.rels"]) {
            const xml = strFromU8(parts[name]);
            assert.equal(await evaluate(`!new DOMParser().parseFromString(${JSON.stringify(xml)}, "application/xml").querySelector("parsererror")`), true, name);
          }
          assert.match(sheet, /<autoFilter ref="A\d+:E\d+"\/>/);
        }
      }
    }
  }
  console.log("Notifikasi persetujuan, formulir simulasi pajak, dan unduhan PDF/Excel sintetis lulus.");
} catch (error) {
  testFailure = error;
  throw error;
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    const socketClosed = new Promise(resolve => {
      if (socket.readyState === WebSocket.CLOSED) resolve();
      else socket.addEventListener("close", resolve, { once: true });
    });
    try { socket.send(JSON.stringify({ id: 999999, method: "Browser.close" })); } catch {}
    await Promise.race([socketClosed, delay(3000)]);
  }
  socket?.close();
  const browserStopped = await stopBrowser(browser);
  const serverClosed = new Promise(resolve => server.close(resolve));
  server.closeAllConnections?.();
  await Promise.race([serverClosed, delay(1000)]);
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(profileRoot));
  assert.ok(path.basename(resolved).startsWith("erp4-report-browser-"));
  if (!browserStopped) {
    const message = "Browser process did not exit; temporary profile left intact for cleanup.";
    if (testFailure) console.error(message); else throw new Error(message);
  } else {
    let cleanupError;
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        cleanupError = undefined;
        break;
      } catch (error) {
        cleanupError = error;
        if (!['EBUSY', 'ENOTEMPTY', 'EPERM'].includes(error?.code)) break;
        await delay(250);
      }
    }
    if (cleanupError) {
      const error = cleanupError;
      if (testFailure) console.error("Temporary browser profile cleanup failed after the test error.");
      else if (process.platform === "win32" && error?.code === "EPERM")
        console.warn("Browser assertions passed; Windows sandbox retained the temporary profile under ignored node_modules.");
      else throw error;
    }
  }
}
