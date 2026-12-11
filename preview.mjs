import {chromium} from 'playwright';
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
const html=readFileSync('index.html','utf8');
const puzzles=JSON.parse(html.match(/const embedded=(\[.*?\]);let data=/s)[1]);
mkdirSync('previews',{recursive:true});
const metaFile='puzzle-metadata.json';
const metadata=existsSync(metaFile)?JSON.parse(readFileSync(metaFile,'utf8')):{};
const extractMetadata=page=>page.evaluate(()=>{
 const app=window.Framework?.app;
 const candidates=[app?.puzzle?.metadata,app?.puzzle?.currentPuzzle?.metadata,app?.currentPuzzle?.metadata,app?.puzzle?.puzzleData?.metadata,app?.puzzle?.puzzle?.metadata,app?.puzzle?.data?.metadata];
 const clean=v=>typeof v==='string'&&v.trim()&&v.length<500?v.trim():null;
 for(const m of candidates){const title=clean(m?.title);if(title)return {title,author:clean(m.author)||clean(m.setter)||null};}
 return null;
});
const valid=p=>{try{return new URL(p.url).origin==='https://sudokupad.app'&&typeof p.id==='string'&&p.id.length>0;}catch{return false;}};
const eligible=valid;
const filename=id=>/^[a-zA-Z0-9_-]+$/.test(id)?id:'~'+Buffer.from(id,'utf8').toString('hex');
const file=p=>`previews/${filename(p.id)}.png`;
const retryFile='preview-retries.json';
const retries=existsSync(retryFile)?JSON.parse(readFileSync(retryFile,'utf8')):{};
const metaRetryFile='metadata-retries.json';
const metaRetries=existsSync(metaRetryFile)?JSON.parse(readFileSync(metaRetryFile,'utf8')):{};
const ordered=puzzles.filter(valid).sort((a,b)=>(a.score??a.difficulty*2)-(b.score??b.difficulty*2)||a.title.localeCompare(b.title));
const images=ordered.filter(p=>eligible(p)&&!existsSync(file(p))).sort((a,b)=>(retries[a.id]||0)-(retries[b.id]||0)).slice(0,Number(process.env.BATCH_SIZE||300));
const selected=new Set(images.map(p=>p.id));
const metaOnly=ordered.filter(p=>!selected.has(p.id)&&!metadata[p.id]?.title).sort((a,b)=>(metaRetries[a.id]||0)-(metaRetries[b.id]||0)).slice(0,Number(process.env.META_BATCH_SIZE||50));
const existing=puzzles.filter(p=>eligible(p)&&existsSync(file(p))).length;
let newPreviews=0, metadataUpdated=0, failures=0;
const browser=images.length||metaOnly.length?await chromium.launch({headless:true}):null;
try {
for(const p of [...images,...metaOnly]){
 const needImage=selected.has(p.id), needMeta=!metadata[p.id]?.title;
 let context;
 try {
 context=await browser.newContext({viewport:{width:1100,height:1000},deviceScaleFactor:1});
 const page=await context.newPage();
 await page.goto(p.url,{waitUntil:'domcontentloaded',timeout:45000});
 const start=page.getByRole('button',{name:/start puzzle/i});
 await Promise.race([start.waitFor({state:'visible',timeout:30000}),page.locator('#svgrenderer').waitFor({state:'visible',timeout:30000})]);
 await page.waitForTimeout(1500);
 if(needMeta){const m=await extractMetadata(page);if(m){metadata[p.id]=m;delete metaRetries[p.id];metadataUpdated++;}else{metaRetries[p.id]=(metaRetries[p.id]||0)+1;}}
 if(needImage){
 if(await start.isVisible())await start.click({timeout:15000});
 await start.waitFor({state:'hidden',timeout:15000});
 const svg=page.locator('#svgrenderer'); await svg.waitFor({state:'visible',timeout:30000});
 await page.waitForTimeout(2500);
 if(await svg.locator('*').count()<30)throw Error('Grid not ready');
 if(await start.isVisible())throw Error('Rules popup still visible');
 await svg.screenshot({path:file(p),timeout:15000,animations:'disabled'});
 delete retries[p.id];newPreviews++;console.log('IMAGE',p.id,p.title);
 }
 }catch(e){if(needImage){retries[p.id]=(retries[p.id]||0)+1;failures++;}if(needMeta&&!metadata[p.id])metaRetries[p.id]=(metaRetries[p.id]||0)+1;console.warn('FAIL',p.id,e.message);}finally{if(context)await context.close();await new Promise(r=>setTimeout(r,2000));}
}
}finally{if(browser)await browser.close();}
const ids=puzzles.filter(p=>eligible(p)&&existsSync(file(p))).map(p=>p.id);
for(const [path,value] of [[metaFile,metadata],[retryFile,retries],[metaRetryFile,metaRetries],['preview-index.json',ids]])writeFileSync(path,JSON.stringify(value,null,2));
console.log({total:puzzles.length,eligible:puzzles.filter(eligible).length,existing,newPreviews,metadataUpdated,failures,totalPreviews:ids.length,remaining:puzzles.filter(p=>eligible(p)&&!existsSync(file(p))).length});
