import {chromium} from 'playwright';
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
const html=readFileSync('index.html','utf8');
const puzzles=JSON.parse(html.match(/const embedded=(\[.*?\]);let data=/s)[1]);
mkdirSync('previews',{recursive:true});
const browser=await chromium.launch({headless:true});
let attempts=0, success=0; const limit=Number(process.env.BATCH_SIZE||100); const failed=new Set(existsSync('preview-failed.json')?JSON.parse(readFileSync('preview-failed.json','utf8')):[]);
try {
for(const p of puzzles){
 if(attempts>=limit)break;
 if(!/^[a-zA-Z0-9_-]+$/.test(p.id)||p.url!==`https://sudokupad.app/${p.id}`||p.types.some(t=>/fog|hidden|unknown|neclasificat/i.test(t)))continue;
 const file=`previews/${p.id}.png`; if(existsSync(file)||failed.has(p.id))continue;
 attempts++;
 const context=await browser.newContext({viewport:{width:1100,height:1000},deviceScaleFactor:1});
 try {
 const page=await context.newPage();
 await page.goto(p.url,{waitUntil:'domcontentloaded',timeout:45000});
 const start=page.getByRole('button',{name:/start puzzle/i});
 await start.waitFor({state:'visible',timeout:30000});
 await start.click({timeout:15000});
 await start.waitFor({state:'hidden',timeout:15000});
 const svg=page.locator('#svgrenderer'); await svg.waitFor({state:'visible',timeout:30000});
 await page.waitForTimeout(2500);
 if(await svg.locator('*').count()<30)throw Error('Grid not ready');
 if(await start.isVisible())throw Error('Rules popup still visible');
 await svg.screenshot({path:file,timeout:15000,animations:'disabled'});
 success++; console.log('OK',p.id,p.title);
 }catch(e){failed.add(p.id); console.warn('FAIL',p.id,e.message);}finally{await context.close();}
 await new Promise(r=>setTimeout(r,2000));
}
}finally{await browser.close();}
writeFileSync('preview-failed.json',JSON.stringify([...failed],null,2)); console.log({attempts,success});
