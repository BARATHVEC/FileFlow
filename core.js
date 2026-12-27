/* Shared browser helpers. No CDN or third-party dependency. */
(function(root){
'use strict';
const types={
 Documents:['txt','pdf','doc','docx','ppt','pptx','xls','xlsx','csv','rtf','odt','ods','md'],
 Images:['jpg','jpeg','png','gif','webp','svg','bmp','ico','avif','heic'],
 'Code Files':['html','htm','css','js','jsx','ts','tsx','py','java','c','cpp','h','hpp','cs','json','sql','xml','yaml','yml','sh','bat','ps1','go','rs','php','kt'],
 Videos:['mp4','mkv','avi','mov','webm','m4v'],
 Audio:['mp3','wav','aac','flac','ogg','m4a','opus'],
 Archives:['zip','rar','7z','tar','gz','bz2','xz']
};
const colors={Documents:'#7399ff',Images:'#ae86ff','Code Files':'#3ad3b5',Videos:'#f7bb68',Audio:'#f080b2',Archives:'#59d7ef',Others:'#8292b6'};
function ext(name){let i=name.lastIndexOf('.');return i>0&&i<name.length-1?name.slice(i+1).toLowerCase():''}
function category(name){let e=ext(name);return Object.keys(types).find(k=>types[k].includes(e))||'Others'}
function formatSize(n){if(!Number.isFinite(n)||n<=0)return '0 B';let u=Math.max(0,Math.min(4,Math.floor(Math.log(n)/Math.log(1024))));return (n/1024**u).toFixed(u?2:n%1?2:0)+' '+['B','KB','MB','GB','TB'][u]}
function safePart(s){s=String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'');if(!s||s==='.'||s==='..')s='file';if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))s='_'+s;return s}
function planFiles(files,rule){const used=new Set();return files.map(f=>{let group;switch(rule){case 'extension':group=(ext(f.name)||'No extension').toUpperCase();break;case 'date':{let d=new Date(f.modified);group=Number.isFinite(d.getTime())?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'):'Unknown date';break}case 'size':group=f.size<1048576?'Small (under 1 MB)':f.size<104857600?'Medium (1-100 MB)':'Large (100 MB+)';break;default:group=category(f.name)}
group=safePart(group);let original=safePart(f.name), name=original,n=2;let k=()=> (group+'/'+name).toLowerCase();while(used.has(k())){let i=original.lastIndexOf('.');name=i>0?original.slice(0,i)+' ('+n+++')'+original.slice(i):original+' ('+n+++')'}used.add(k());return {entry:f,group,name,path:group+'/'+name}})}
function fromBrowser(file,index){return {id:String(index),name:file.name,path:file.webkitRelativePath||file.name,size:file.size,modified:file.lastModified,type:file.type,category:category(file.name),file}}
async function sha256(blob){const buf=await blob.arrayBuffer();const hash=await crypto.subtle.digest('SHA-256',buf);return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')}
const table=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;table[i]=c>>>0}
async function crc32(blob){let c=0xffffffff;let reader=blob.stream().getReader();while(true){let {value,done}=await reader.read();if(done)break;for(let i=0;i<value.length;i++)c=table[(c^value[i])&255]^(c>>>8)}return (c^0xffffffff)>>>0}
function hdr(n){let a=new Uint8Array(n);return [a,new DataView(a.buffer)]}
function dateFields(ms){let d=new Date(ms||Date.now());let y=Math.min(2107,Math.max(1980,d.getFullYear()));return [(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),((y-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()]}
/* Standard uncompressed ZIP32, UTF-8 file paths, CRC32, no overwrite. */
async function makeZip(plan,getBlob,onProgress=()=>{}){
 if(plan.length>65535)throw Error('ZIP supports up to 65,535 files per export.');
 const files=[],central=[];let offset=0,cdSize=0;const enc=new TextEncoder();
 for(let i=0;i<plan.length;i++){
   let item=plan[i],blob=await getBlob(item.entry),name=enc.encode('FileFlow_Organised/'+item.path);
   if(blob.size>0xffffffff||offset+blob.size+name.length+30>0xffffffff||name.length>65535)throw Error('ZIP32 size limit exceeded. Choose a smaller folder.');
   let crc=await crc32(blob),[time,date]=dateFields(item.entry.modified);
   let [lh,l]=hdr(30);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(10,time,true);l.setUint16(12,date,true);l.setUint32(14,crc,true);l.setUint32(18,blob.size,true);l.setUint32(22,blob.size,true);l.setUint16(26,name.length,true);
   let [ch,c]=hdr(46);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(12,time,true);c.setUint16(14,date,true);c.setUint32(16,crc,true);c.setUint32(20,blob.size,true);c.setUint32(24,blob.size,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
   files.push(lh,name,blob);central.push(ch,name);cdSize+=46+name.length;offset+=30+name.length+blob.size;onProgress(Math.round((i+1)/Math.max(1,plan.length)*100));
 }
 if(offset+cdSize+22>0xffffffff)throw Error('ZIP32 size limit exceeded.');
 let [end,e]=hdr(22);e.setUint32(0,0x06054b50,true);e.setUint16(8,plan.length,true);e.setUint16(10,plan.length,true);e.setUint32(12,cdSize,true);e.setUint32(16,offset,true);
 return new Blob([...files,...central,end],{type:'application/zip'});
}
root.FileFlowCore={types,colors,ext,category,formatSize,safePart,planFiles,fromBrowser,sha256,crc32,makeZip};
})(globalThis);
