(()=>{
const $=id=>document.getElementById(id),input=$("fileInput"),drop=$("dropzone"),queue=$("queue"),list=$("fileList"),notice=$("notice");
const CHUNK=18*1024*1024, MAX_TOTAL=2*1024*1024*1024, PARALLEL=2;
let selected=[],busy=false;
const size=n=>n<1048576?(n/1024).toFixed(0)+" KB":(n/1048576).toFixed(2)+" MB";
const digits=s=>s.replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d));
function msg(t,c=""){notice.textContent=t;notice.className="notice "+c}
function add(fs){for(const f of Array.from(fs||[])){if(f.size>MAX_TOTAL){msg("حجم فایل «"+f.name+"» بیشتر از ۲ گیگابایت است.","error");continue}if(f.size===0){msg("فایل «"+f.name+"» خالی است.","error");continue}if(!selected.some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified))selected.push(f)}render()}
function render(){queue.hidden=!selected.length;list.innerHTML="";selected.forEach((f,i)=>{const r=document.createElement("div");r.className="file-row";r.innerHTML='<div class="file-type">▤</div><div class="file-meta"><b></b><small></small><div class="progress-wrap"><div class="progress-bar"></div></div></div><span class="percent">آماده</span>';r.querySelector("b").textContent=f.name;const parts=Math.ceil(f.size/CHUNK);r.querySelector("small").textContent=size(f.size)+(parts>1?" · "+parts+" بخش":"");r.dataset.index=i;list.appendChild(r)})}
async function sha256(buf){try{const d=await crypto.subtle.digest("SHA-256",buf);return Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,"0")).join("")}catch(e){return""}}
const uuid=()=>crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c=="x"?r:(r&3|8)).toString(16)});
function setRow(row,done,total,label){const p=total?Math.min(100,Math.round(done/total*100)):0;row.querySelector(".progress-bar").style.width=p+"%";row.querySelector(".percent").textContent=label||p+"%"}
async function sendChunk(c,uploadId,idx,total,f,meta,sha,chunk){
for(let attempt=1;attempt<=3;attempt++){
try{
const fd=new FormData();
fd.append("upload_id",uploadId);fd.append("index",String(idx));fd.append("total",String(total));
fd.append("full_name",meta.name);fd.append("phone",meta.phone);fd.append("file_name",f.name);
fd.append("file_size",String(f.size));fd.append("mime",f.type||"application/octet-stream");fd.append("sha256",sha);
fd.append("chunk",new Blob([chunk]),"part.bin");
const r=await fetch(c.SUPABASE_URL+"/functions/v1/kafinet-upload",{method:"POST",body:fd});
let j={};try{j=await r.json()}catch{}
if(!r.ok||!j.ok)throw Error(j.error||("خطای سرور "+r.status));
return j;
}catch(e){
if(attempt===3)throw e;
await new Promise(r=>setTimeout(r,1200*attempt));
}
}
}
async function send(f,row){
const c=window.APP_CONFIG||{};
if(!c.SUPABASE_URL)throw Error("تنظیمات اتصال سایت کامل نیست.");
const meta={name:$("customerName").value.trim(),phone:digits($("customerPhone").value.trim()).replace(/[\s-]/g,"")};
const total=Math.ceil(f.size/CHUNK)||1, uploadId=uuid();
const doneBytes={};
const progress=()=>{const s=Object.values(doneBytes).reduce((a,b)=>a+b,0);setRow(row,s,f.size,s>=f.size?100+"%":undefined)};
const work=async(idx)=>{
const start=idx*CHUNK,end=Math.min(f.size,start+CHUNK);
const buf=await f.slice(start,end).arrayBuffer();
const sha=await sha256(buf);
await sendChunk(c,uploadId,idx,total,f,meta,sha,buf);
doneBytes[idx]=end-start;progress();
};
const todo=[];for(let i=0;i<total;i++)todo.push(i);
const worker=async()=>{while(todo.length){const idx=todo.shift();await work(idx)}};
setRow(row,0,f.size,"در حال ارسال...");
await Promise.all(Array.from({length:Math.min(PARALLEL,total)},()=>worker()));
row.querySelector(".percent").textContent="ارسال شد";return uploadId;
}
$("chooseBtn").onclick=()=>input.click();
input.onchange=()=>{add(input.files);input.value=""};
$("clearBtn").onclick=()=>{if(busy)return;selected=[];render();msg("فهرست فایل‌ها پاک شد.")};
["dragenter","dragover"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add("dragover")}));
["dragleave","drop"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove("dragover")}));
drop.addEventListener("drop",e=>{if(!busy)add(e.dataTransfer.files)});
$("uploadBtn").onclick=async()=>{
if(!selected.length||busy)return;
const name=$("customerName").value.trim(),phone=digits($("customerPhone").value.trim()).replace(/[\s-]/g,"");
if(name.length<2){msg("لطفاً نام و نام خانوادگی را وارد کن.","error");$("customerName").focus();return}
if(!/^0?\d{10,12}$/.test(phone)){msg("لطفاً شماره تماس معتبر وارد کن.","error");$("customerPhone").focus();return}
const b=$("uploadBtn"),fs=[...selected],rs=[...list.querySelectorAll(".file-row")];
busy=true;b.disabled=true;b.textContent="در حال بارگذاری...";
msg("در حال ارسال فایل‌ها، صفحه را نبند.");
let done=0,failed=0;
for(let i=0;i<fs.length;i++){try{await send(fs[i],rs[i]);done++}catch(e){failed++;rs[i].querySelector(".percent").textContent="ناموفق";rs[i].querySelector(".progress-bar").style.background="#e05263";msg(fs[i].name+": "+e.message,"error")}}
busy=false;b.disabled=false;b.textContent="شروع بارگذاری ←";
if(failed===0){msg(done+" فایل با موفقیت ارسال و ثبت شد. ممنون از اعتمادت!","success");selected=[];render()}
else msg(done+" فایل از "+fs.length+" فایل ثبت شد؛ "+failed+" مورد ناموفق بود. لطفاً دوباره بررسی کن.","error")
}
})();
