const assert = require('node:assert/strict');
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { chromium, devices } = require('playwright');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');

const root = join(__dirname, '..');
const out = join(root, 'test-results', 'visual');
const reference = JSON.parse(readFileSync(join(__dirname,'visual-reference.json'),'utf8'));
assert.match(reference.commit, /^[a-f0-9]{40}$/);
const html = {
  reference: execFileSync('git',['show',reference.commit+':index.html'],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024}),
  current: readFileSync(join(root,'index.html'),'utf8')
};
const serveMap = require('./map-assets.cjs');
const server = createServer((req,res) => {
  if(serveMap(req,res))return;
  const key = req.url.split('/')[1];
  if (Object.hasOwn(html,key)) {
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
    res.end(html[key]);
  } else { res.writeHead(404); res.end(); }
});
const layouts = [
  ['wide-desktop',{viewport:{width:1600,height:900}}],
  ['desktop',{viewport:{width:1440,height:900}}],
  ['short-desktop',{viewport:{width:1280,height:650}}],
  ['mobile',{...devices['iPhone 13']}]
];

// Only the moving canvas is excluded from comparison. All DOM UI, SVG icons,
// text, colors, spacing, controls and modal scrollbars remain visible.
const screenshotStyle = '#arenaCanvas { visibility:hidden !important; }';
async function capture(browser,base,version,label,options,theme) {
  const context = await browser.newContext({...options,colorScheme:theme,reducedMotion:'reduce'});
  await context.addInitScript(() => {
    let state=123456789;
    function random32(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state;}
    Math.random=()=>random32()/4294967296;
    Object.defineProperty(crypto,'getRandomValues',{value:array=>{for(let i=0;i<array.length;i++)array[i]=random32();return array;}});
  });
  const page = await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const files=[];
  try {
    await page.goto(base+'/'+version+'/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!window.ArenaTest);
    await page.evaluate(t=>{if(typeof applyTheme==='function')applyTheme(t);},theme); // reference commits before the dark-only UI still have applyTheme
    await page.evaluate(()=>document.fonts.ready);
    async function shot(name) {
      const file=label+'-'+theme+'-'+name+'.png';
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.screenshot({path:join(out,version,file),animations:'disabled',caret:'hide',style:screenshotStyle});
      files.push(file);
    }
    await shot('initial');
    await page.evaluate(()=>{
      setGameMode('champion',true);
      $('participantsInput').value='민수,지우,아영,찬민,준호,서연,윤재,찬영,병화,석진,현우,수진';
      onNamesInput();
      setOpenSettingCards(['Roster']);
      document.activeElement?.blur();
    });
    await shot('roster');
    await page.evaluate(()=>{
      setGameMode('team',true);
      teamPickMode='manual';
      const names=effectiveNames();
      teamPreview={key:namesKey(names),map:new Map(names.map((_,i)=>[i,i%2?'B':'A']))};
      setTeamPick('manual');layoutPreviewFighters();setOpenSettingCards(['Extra']);
    });
    await shot('team-settings');
    await page.evaluate(()=>{setGameMode('rank',true);winCount=2;selectedRanks=[1,3];layoutPreviewFighters();setOpenSettingCards(['Extra']);});
    await shot('rank-settings');
    await page.evaluate(()=>{setOpenSettingCards(['Map']);});
    await shot('map-settings');
    for(const [mode,n] of [['champion',4],['team',17],['rank',12],['team',30]]) {
      await page.evaluate(({mode,n})=>{
        resetMatch();
        setGameMode(mode);
        applyMap('neon');
        const names=Array.from({length:n},(_,i)=>['아영','찬민','민수','지우','준호','서연','윤재','찬영','병화','석진','현우','수진'][i%12]+(i>=12?String(i+1):''));
        const list=names.map((name,i)=>{
          const f=createFighterObj(name,i,i,n,mode==='team'?(i<3?'A':'B'):null,1);
          Object.assign(f,{alive:mode==='team'?i<3:i===0,kills:i===0?3:i===1?2:0,dmgDealt:Math.max(0,194-i*7),itemsCollected:i%4,minHp:i===0?12:25,lowHpMs:i===1?3200:0,outAt:Math.max(2000,32000-i*700)});
          return f;
        });
        const res={mode,rankingFighters:list,ranking:names,ranks:[1,3],winners:mode==='rank'?[names[0],names[2]]:[names[0]],duration:32.7,startSim:0,mapKey:'neon'};
        if(mode==='team')res.teams={winner:'A',A:names.slice(0,3),B:names.slice(3)};
        lastResult=res;openResultModal(res);
      },{mode,n});
      await shot(mode+'-'+n+'-closed');
      await page.locator('.result-detail-toggle').evaluate(e=>e.click());
      await shot(mode+'-'+n+'-details');
      if(label==='mobile'){
        await page.locator('.result-support').scrollIntoViewIfNeeded();
        await shot(mode+'-'+n+'-footer');
      }
      await page.locator('.r-close').evaluate(e=>e.click());
    }
    assert.deepEqual(errors,[]);
    return files;
  } finally {await context.close();}
}

(async()=>{
  for(const key of ['reference','current','diff'])mkdirSync(join(out,key),{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  let browser;
  const report=[];
  try {
    browser=await chromium.launch({headless:true});
    for(const [label,options] of layouts)for(const theme of ['dark']){
      const names=await capture(browser,base,'reference',label,options,theme);
      assert.deepEqual(await capture(browser,base,'current',label,options,theme),names);
      for(const name of names){
        const a=PNG.sync.read(readFileSync(join(out,'reference',name)));
        const b=PNG.sync.read(readFileSync(join(out,'current',name)));
        assert.equal(a.width,b.width,name+' width');assert.equal(a.height,b.height,name+' height');
        const diff=new PNG({width:a.width,height:a.height});
        const pixels=pixelmatch(a.data,b.data,diff.data,a.width,a.height,{threshold:0.1,includeAA:false});
        const ratio=pixels/(a.width*a.height);
        report.push({name,pixels,ratio,pass:ratio<=reference.maxChangedRatio});
        if(pixels)writeFileSync(join(out,'diff',name),PNG.sync.write(diff));
      }
      console.log('VISUAL '+label+' '+theme+' '+names.length+' captures');
    }
    writeFileSync(join(out,'report.json'),JSON.stringify({reference:reference.commit,threshold:reference.maxChangedRatio,results:report},null,2));
    const failures=report.filter(x=>!x.pass);
    console.log('VISUAL SUMMARY '+report.length+' comparisons; '+failures.length+' failures');
    assert.equal(failures.length,0,JSON.stringify(failures));
  } finally {if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
