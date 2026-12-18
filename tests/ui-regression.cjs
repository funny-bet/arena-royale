const assert = require('node:assert/strict');
const { readFileSync, mkdirSync } = require('node:fs');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { chromium, devices } = require('playwright');

const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const serveMap = require('./map-assets.cjs');
const server = createServer((req, res) => {
  if(serveMap(req,res))return;
  const song=/^\/assets\/music\/([a-z]+\.mp3)$/.exec(req.url);
  if(song){
    res.writeHead(200,{'Content-Type':'audio/mpeg'});
    res.end(readFileSync(join(__dirname,'..','assets','music',song[1])));
    return;
  }
  if (req.url === '/' || req.url.startsWith('/?')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  } else { res.writeHead(404); res.end(); }
});
const layouts = [
  ['wide-desktop', { viewport: { width: 1600, height: 900 }, reducedMotion: 'no-preference' }],
  ['desktop', { viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' }],
  ['short-desktop', { viewport: { width: 1280, height: 650 }, reducedMotion: 'no-preference' }],
  ['mobile', { ...devices['iPhone 13'], reducedMotion: 'no-preference' }]
];

async function checkMaps(browser,url) {
  const page=await browser.newPage({...devices['iPhone 13']});
  const files=[], errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let offline=true;
  await page.route('**/*',r=>{
    const target=r.request().url();
    if(!target.startsWith(url))return r.abort();
    if(target.includes('/assets/maps/')){
      files.push(target.split('/').pop());
      if(offline && target.endsWith('ice.webp'))return r.abort();
    }
    return r.continue();
  });
  try {
    await page.addInitScript(()=>{
      const frame=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==='loop'?0:frame(fn);
    });
    await page.goto(url,{waitUntil:'load'});
    const draw=key=>page.evaluate(async key=>{
      if(key)selectMap(key);
      renderArena(simTime);
      const pair=[currentMapKey,'sky_'+currentMapKey].map(k=>materialCache.get(k));
      await Promise.allSettled(pair.map(i=>i.decode()));
      renderArena(simTime);
      if(!floorCache || !surroundCache || !canvas.toDataURL('image/jpeg').startsWith('data:image/jpeg'))
        throw Error('missing fallback or unexportable canvas');
      return pair.map(i=>i.naturalWidth>0);
    },key);
    assert.deepEqual(await draw(null),[true,true]);
    assert.deepEqual(files.slice().sort(),['neon.webp','sky_neon.webp']);
    assert.deepEqual(await draw('ice'),[false,false],'failed downloads use procedural rendering');
    assert.equal(files.length,4,'no retry loop');
    offline=false;
    assert.deepEqual(await draw('neon'),[true,true]);
    assert.equal(files.length,4,'cached on revisit');
    for(const key of await page.evaluate(()=>MAP_ORDER))assert.deepEqual(await draw(key),[true,true],key);
    assert.equal(files.length,18,'one pair per map plus one retry');
    const results=await page.evaluate(()=>{
      selectMap('lava');soundOn=false;
      $('participantsInput').value='민수*12';onNamesInput();startMatch();
      simTime=countdownUntil+50;
      resizeArena();renderArena(simTime);
      let writes=0;
      const style=stageArea.style,set=style.setProperty.bind(style);
      style.setProperty=(key,...args)=>{if(key==='--arena-toast-bottom')writes++;set(key,...args);};
      for(let i=0;i<6;i++)renderArena(simTime);
      const labels=[], draw=ctx.fillText.bind(ctx), icon=drawDrop, crownDraw=drawCrown;
      const leader=fighters[0], offsets=new Map();
      crown.id=leader.id;
      let crowns=0, icons=0;
      drawCrown=(x,y,...args)=>{
        if(y>=fighterScreenY(leader,simTime)-leader.r-28/Math.max(worldScale,0.45))throw Error('crown below name');
        crowns++;
        crownDraw(x,y,...args);
      };
      drawDrop=(it,x,y,now)=>{
        if(x!==it.x || y!==it.y)throw Error('floating icon');
        icons++;
        icon(it,x,y,now);
      };
      ctx.fillText=(s,x,y,...args)=>{
        if(ITEM_TYPES.some(it=>it.label===s)){
          const it=fieldItems[labels.length], dy=y-it.y;
          if(x!==it.x || dy<=25 || (offsets.has(it) && offsets.get(it)!==dy))throw Error('moving item caption');
          offsets.set(it,dy);
          labels.push(s);
        }
        draw(s,x,y,...args);
      };
      fieldItems=['shield','phoenix','fuse','meteor'].map((type,i)=>({
        ...itemById[type],x:i*58-87,y:0,supply:i!==1,r:14,born:simTime,readyAt:simTime+1300
      }));
      for(const age of [0,700,1800,4800,5000]){
        labels.length=icons=crowns=0;
        leader.x=0;
        leader.y=age===0 ? -WORLD_R+leader.r : age===700 ? 32 : -12;
        fighters[1].x=leader.x;
        fighters[1].y=leader.y-leader.r*2;
        if(age===5000)fieldItems.shift();
        renderArena(simTime+age);
        if(labels.join()!==fieldItems.map(it=>it.label).join() || icons!==fieldItems.length)throw Error('missing item label at '+age);
        if(crowns!==1 || watchTargets.length!==12 || watchTargets.some(t=>t.ty>=t.y-t.r))throw Error('fighter label flipped at '+age);
      }
      const pair=fighters.slice(0,2);
      pair.forEach((f,i)=>{f.x=i*5;f.y=0;f.name=['민수','지우'][i];});
      ctx.save();
      ctx.setTransform(dpr*worldScale,0,0,dpr*worldScale,dpr*viewW/2,dpr*arenaCenterY);
      planNameLabels(pair,simTime);
      ctx.restore();
      if(Math.abs(pair[1]._nameX-pair[0]._nameX)<(pair[0]._lw+pair[1]._lw)/2)throw Error('duel label overlap');
      for(let i=0;i<100;i++){
        leader.hop=9;
        updateHop(leader,simTime+i*STEP,-WORLD_R);
        if(!Number.isFinite(leader.z)||leader.z>59)throw Error('stacked hop');
      }
      return [fighters.length,writes,labels];
    });
    assert.deepEqual(results,[12,0,['불사조','시한폭탄','유성우']],'stable toast and persistent item labels');
    assert.deepEqual(errors,[]);
    console.log('PASS map loading, fallback, export and mobile labels');
  } finally {await page.close();}
}

async function checkSpectate(browser,url) {
  for(const mobile of [false,true]){
    const page=await browser.newPage(mobile ? {...devices['iPhone 13']} : {viewport:{width:1440,height:900}});
    await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
    try {
      // Draw one stable frame for hit testing without a racing simulation.
      await page.addInitScript(()=>{
        const frame=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=fn=>fn.name==='loop'?0:frame(fn);
      });
      await page.goto(url,{waitUntil:'load'});
      await page.evaluate(()=>{soundOn=false;});
      await page.fill('#participantsInput','민수*2, 지우, 하늘');
      await page.click('#btnStart');
      const pos=await page.evaluate(()=>{
        simTime=countdownUntil+20;
        renderArena(simTime);
        const hit=watchTargets.find(t=>t.f.origIdx===0), b=canvas.getBoundingClientRect();
        return [b.left+hit.x*b.width/viewW,b.top+hit.y*b.height/viewH];
      });
      const tap=()=>mobile?page.touchscreen.tap(...pos):page.mouse.click(...pos);
      await tap();
      assert.equal(await page.evaluate(()=>{renderArena(simTime);return watched?.origIdx;}),0,'select by character');
      await tap();
      assert.equal(await page.evaluate(()=>watched),null,'deselect by character');
      if(!mobile){
        const chip=page.locator('#participantChips [data-contestant="1"]');
        await chip.click({timeout:3000});
        assert.equal(await chip.getAttribute('aria-pressed'),'true');
        assert.equal(await page.evaluate(()=>watched?.origIdx),1,'second duplicate name');
        await chip.press('Enter');
        assert.equal(await chip.getAttribute('aria-pressed'),'false');
        await chip.press('Space');
      } else await tap();
      const checks=await page.evaluate(()=>{
        kick=null;
        vfxContact(fighters[0],fighters[1],'#fff',simTime,false,12,9);
        const ordinary=kick===null;
        vfxKick(0,0,0,simTime,1.2);
        const first=kick;
        vfxKick(0,0,0,simTime+100,1.2);
        const limited=!!first && first===kick;
        vfxKick(0,0,0,simTime+150,1.5,true);
        const finish=kick?.final===true;
        eliminateFighter(watched,'테스트','#fff',null,simTime);
        return [ordinary,limited,finish,watched===null];
      });
      assert.deepEqual(checks,[true,true,true,true],'camera, finish and automatic deselection');
    } finally {await page.close();}
  }
  console.log('PASS spectator controls and camera');
}

async function checkMusic(browser,url) {
  const page=await browser.newPage();
  const files=[], errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
    const target=r.request().url();
    if(!target.startsWith(url))return r.abort();
    if(target.includes('/assets/music/'))files.push(target.split('/').pop());
    return r.continue();
  });
  try {
    await page.addInitScript(()=>{
      const frame=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==='loop'?0:frame(fn);
    });
    await page.goto(url,{waitUntil:'load'});
    assert.deepEqual(files,[],'no lobby downloads');
    const audio=await page.evaluate(async()=>{
      const ac=audioCtx=new OfflineAudioContext(2,44100*5,44100);
      const mix=getSoundMix();
      mix.ready=true;
      running=true;fighters=[{},{},{},{}];simTime=countdownUntil=0;
      fxVolume=0;
      headlessMode=true;startMusic();
      if(score || musicCache.size)throw Error('simulation loaded music');
      headlessMode=false;startMusic();
      await Promise.all(musicCache.values());
      if(!score.cues || score.parts.size!==3)throw Error('missing music');
      const stages=[score.stage];
      const changes=[[.6,2,4],[1,2,3],[1.3,3,2]];
      const actions=changes.map(([time,phase,count])=>ac.suspend(time).then(()=>{
        currentPhase=phase;fighters.length=count;updateMusic();
        stages.push(score.stage);return ac.resume();
      }));
      actions.push(ac.suspend(1.7).then(()=>{finishMusic();return ac.resume();}));
      actions.push(ac.suspend(3.7).then(()=>{silenceSound();return ac.resume();}));
      const out=await ac.startRendering();await Promise.all(actions);
      const ch=out.getChannelData(0);
      const power=(a,b)=>ch.subarray(44100*a,44100*b).reduce((s,x)=>s+x*x,0);
      return [stages,power(.1,1.6)>1,power(2,2.18)<.001,power(2.35,3.4)>1,power(4,5)<1e-6,!score];
    });
    assert.deepEqual(audio,[[0,1,2,3],true,true,true,true,true],'layer mix, final break, victory and mute');
    assert.deepEqual(files.sort(),['cues.mp3','neon.mp3','pulse.mp3','rush.mp3']);
    await page.reload({waitUntil:'load'});
    await page.click('#btnSound');
    assert.equal(await page.evaluate(()=>soundOn),false);
    await page.click('#btnSound');
    assert.equal(await page.locator('#btnMix').count(),0);
    await page.click('#btnSound',{button:'right'});
    await page.fill('#musicVolume','0');
    await page.fill('#fxVolume','54');
    await page.click('#muteAll');
    await page.reload({waitUntil:'load'});
    assert.deepEqual(await page.evaluate(()=>[soundOn,musicVolume,fxVolume]),[false,0,54]);
    assert.equal(files.length,4,'muted settings must not load music');
    assert.deepEqual(errors,[]);
    console.log('PASS music');
  } finally {await page.close();}
}

async function checkSound(browser,url) {
  const page=await browser.newPage();
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  try {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const meters=await page.evaluate(async()=>{
      const check=(value,reason)=>{if(!value)throw Error(reason);};
      soundOn=false;sfx('hit');check(!audioCtx,'muted at startup');
      soundOn=true;headlessMode=true;sfx('win');check(!audioCtx,'simulation must stay silent');
      headlessMode=false;
      audioCtx=new OfflineAudioContext(2,48000*2,48000);
      const m=getSoundMix();
      for (const key of [...Object.keys(cueLevels),'jab','slam',...ITEM_TYPES.map(it=>it.type).filter(k=>k!=='mystery')]){
        const sample=loadCue(m,key);
        check(sample && sample===loadCue(m,key),'missing audio '+key);
        const values=sample.getChannelData(0);
        check(values.every(v=>Number.isFinite(v)&&Math.abs(v)<=1) && values.some(v=>Math.abs(v)>0.1),key);
      }
      sfx('hit',-WORLD_R);sfx('hit',-WORLD_R);
      check(m.voices.size===1,'simultaneous collisions');
      const burst=audioCtx.suspend(0.35).then(()=>{
        for(const it of ITEM_TYPES)if(it.type!=='mystery')sfx(it.type);
        sfx('finish');sfx('win');
        check(m.voices.size<=12 && [...m.voices].filter(v=>v.priority===3).length===2,'finale priority');
        return audioCtx.resume();
      });
      const mute=audioCtx.suspend(0.88).then(()=>{
        toggleSound();sfx('hit');check(!m.voices.size,'mute must cancel pending sounds');
        return audioCtx.resume();
      });
      const result=await audioCtx.startRendering();
      await Promise.all([burst,mute]);
      const power=a=>a.reduce((s,v)=>s+v*v,0);
      const left=result.getChannelData(0),right=result.getChannelData(1);
      return [power(left.subarray(0,12000))>power(right.subarray(0,12000))*2,
        power(left.subarray(18000,40000))>1, power(left.subarray(65000))<1e-6,
        [left,right].every(a=>a.every(v=>Math.abs(v)<0.95))];
    });
    assert.deepEqual(meters,[true,true,true,true]);
    console.log('PASS sound');
  } finally { await page.close(); }
}

async function checkLayout(browser, url, label, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.ArenaTest);
    // A fresh visit starts in champion mode with the roster open and the start button ready.
    assert.equal(await page.evaluate(() => gameMode), 'champion', label + ': champion by default');
    assert.equal(await page.locator('#modeChampion').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#foldHeadMode').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#foldHeadRoster').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#foldHeadMap').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#btnStart').isEnabled(), true);
    assert.match(await page.locator('#startBrief').textContent(), /^샘플 4명 · 챔피언 · .+$/);
    assert.equal(await page.locator('.hud .zone-pill').isVisible(), false, 'safe-zone figure hidden before the first match');
    if (label === 'mobile') {
      assert.ok(await page.locator('#sheetMute').isVisible());
      assert.ok(await page.evaluate(() => {
        const scroller=document.querySelector('.sidebar-main'), start=$('btnStart');
        const before=start.getBoundingClientRect();
        scroller.scrollTop=scroller.scrollHeight;
        const after=start.getBoundingClientRect();
        scroller.scrollTop=0;
        return before.top>0 && before.bottom<=innerHeight && Math.abs(after.top-before.top)<1;
      }),'start stays in view on the mobile sheet');
    }
    if (label === 'mobile') assert.equal(await page.evaluate(() => document.activeElement === $('btnCloseMobileSettings')), false, 'no focus ring on the automatic sheet');
    const hud = await page.evaluate(() => {
      const timer = document.querySelector('.hud-time'), group = document.querySelector('.hud-controls'), map = document.querySelector('.hud .map-pill');
      const t = timer.getBoundingClientRect(), g = group.getBoundingClientRect(), m = map.getBoundingClientRect(), cs = getComputedStyle(group), ms = getComputedStyle(map);
      return { parent: timer.parentElement.className, next: timer.nextElementSibling?.className, gap: g.left - t.right, sameRow: Math.abs((t.top + t.height / 2) - (g.top + g.height / 2)) <= 1,
        heightDelta: Math.abs(g.height - m.height), radius: cs.borderTopLeftRadius, bg: cs.backgroundColor === ms.backgroundColor, border: cs.borderTopColor === ms.borderTopColor };
    });
    // Timer sits immediately before the control pill on every layout; the pill matches the arena-name pill.
    assert.ok(hud.parent.includes('hud-actions') && hud.next === 'hud-controls' && hud.gap >= 0 && hud.gap <= 12 && hud.sameRow, 'timer before controls: ' + JSON.stringify(hud));
    assert.ok(hud.heightDelta <= 1 && hud.radius === '999px' && hud.bg && hud.border, 'control pill matches map pill: ' + JSON.stringify(hud));
    assert.equal(await page.evaluate(() => [[390,760,80],[320,480,100],[844,340,80],[390,650,130]].every(([w,h,b])=>(()=>{const g=mobileArenaGeometry(w,h,b);return g.center===h/2&&g.radius>=Math.min(w,h)*.33&&g.radius*1.2<Math.min(w,h)/2;})())),true,'arena size preserved');
    mkdirSync(join(__dirname,'..','test-results'),{recursive:true});
    const capture = name => page.screenshot({path:join(__dirname,'..','test-results',label+'-'+name+'.png'),animations:'disabled'});
    await capture('initial');

    assert.equal(await page.locator('#foldNextRoster').count(), 0);
    assert.equal(await page.locator('#participantOpenChips .name-chip').count(), 4);
    assert.equal(await page.locator('#rosterOpenCards').isVisible(), true);
    const notice = page.locator('#noticeMsg');
    assert.equal(await notice.textContent(), '');
    assert.equal(await notice.evaluate(el => getComputedStyle(el, '::before').content), 'none');
    const input = page.locator('#participantsInput');
    await input.focus();
    assert.equal(await page.locator('#rosterOpenCards').isVisible(), false);
    await input.evaluate(e => e.blur());
    assert.equal(await page.locator('#rosterOpenCards').isVisible(), true);

    const full = Array.from({ length: 30 }, (_, i) => '참가자' + (i + 1)).join(',');
    await input.fill(full);
    await input.evaluate(e => e.setSelectionRange(e.value.length, e.value.length));
    await page.keyboard.insertText(',');
    await page.keyboard.insertText(',추가');
    assert.equal(await input.inputValue(), full);
    assert.equal(await page.locator('#countMeta').textContent(), '총 30명');
    assert.equal(await page.locator('#noticeMsg').textContent(), '30명까지만 참가 가능합니다.');
    // A pasted list past 30 keeps the first 30 entries and says how many were left out.
    await input.fill('가,나');
    await input.evaluate(e => {
      e.setSelectionRange(e.value.length, e.value.length);
      const dt = new DataTransfer(); dt.setData('text/plain', ',' + Array.from({ length: 35 }, (_, i) => 'p' + (i + 1)).join('\n'));
      e.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: dt, cancelable: true, bubbles: true }));
    });
    assert.equal(await page.locator('#countMeta').textContent(), '총 30명');
    assert.equal(await page.evaluate(() => parsePlayers().slice(-1)[0]), 'p28');
    assert.equal(await page.locator('#noticeMsg').textContent(), '30명까지만 참가할 수 있어 7명은 제외했어요.');
    const roster = await page.evaluate(()=>{
      const pasted=truncateRoster(Array.from({length:31},(_,i)=>'김 민수'+i).join('\n'));
      return [parsePlayers(pasted.text).length,pasted.dropped,parsePlayers('민수*30').length,
        new Set(displayNames(['민수','민수','민수①'])).size,cleanRosterPaste('* 지우\n1. 민수*2')];
    });
    assert.deepEqual(roster,[30,1,30,3,'지우\n민수*2']);
    await input.fill('민수*0,지우,준호');
    assert.equal(await page.locator('#btnStart').isDisabled(),true);
    // Names separated only by spaces count separately; one name says how many more are needed.
    await input.fill('철수 영희 민지');
    assert.equal(await page.locator('#countMeta').textContent(), '총 3명');
    await input.fill('김 철수, 이영희');
    assert.equal(await page.locator('#countMeta').textContent(), '총 2명');
    await input.fill('철수');
    assert.equal(await page.locator('#btnStart').isDisabled(), true);
    assert.equal(await page.locator('#startBrief').textContent(), '1명 더 입력하면 시작할 수 있어요');
    await input.fill('민수,지우,아영,찬민');
    assert.equal(await page.locator('#participantOpenChips .name-chip').count(), 4);

    await page.locator('#foldHeadMode').click();
    await page.locator('#modeTeam').click();
    assert.equal(await page.locator('#rosterOpenCards').isVisible(), false);
    assert.equal(await page.locator('#rosterSummaryCards').isVisible(), false);
    const columns = id => page.locator(id).evaluate(e => getComputedStyle(e).gridTemplateColumns.split(/\s+/).length);
    assert.equal(await columns('#teamSummaryA'), 4);
    assert.equal(await columns('#teamSummaryB'), 4);
    await page.locator('#foldHeadExtra').click();
    assert.equal(await columns('#teamANames'), 4);
    assert.equal(await columns('#teamBNames'), 4);
    await capture('team-settings');
    assert.deepEqual(await page.evaluate(()=>{
      const save=teamPreview, mode=teamPickMode;
      try {
        teamPickMode='manual';
        teamPreview={key:namesKey(['민수','지우','아영','찬민']),map:new Map([[0,'A'],[1,'A'],[2,'B'],[3,'B']])};
        const next=ensureTeamPreview(['지우','아영','찬민']);
        return [next.get(0),next.get(1),next.get(2)];
      } finally {teamPreview=save;teamPickMode=mode;}
    }),['A','B','B']);

    // Use the real simulation, not a mock result or hard-coded winner.
    for (const mode of ['champion', 'team', 'rank']) {
      const result = await page.evaluate(mode => {
        resetMatch();
        ArenaTest.start({ mode, names: parsePlayers(), map: 'neon', headless: true, ranks: [1] });
        for (let i = 0; i < 10800 && (running || pendingResult); i++) {
          simTime += STEP;
          updateSimulation(simTime);
        }
        if (!lastResult || running || pendingResult) throw Error('match did not finish');
        headlessMode = false;
        openResultModal(lastResult);
        return lastResult.rankingFighters.length;
      }, mode);
      assert.equal(result, 4);
      const card = page.locator('#resultCard');
      await card.waitFor({ state: 'visible' });
      assert.equal(await card.locator('.result-rank').count(), 4);
      if (await page.evaluate(() => mapChoice !== 'random')) {
        assert.match(await card.locator('.result-remap').textContent(), /같은 참가자/);
      }
      assert.equal(await card.locator('.result-damage-note').count(), 0);
      if (mode === 'champion') {
        assert.equal(await card.locator('.hero-info .hero-sub').count(), 0);
        const symbol = await card.locator('.hero-symbol').boundingBox();
        const info = await card.locator('.hero-info').boundingBox();
        assert.ok(symbol && info && info.x >= symbol.x + symbol.width - 1, 'champion header columns');
      }
      if (mode === 'team') {
        const identity = await card.locator('.rank-identity').first().boundingBox();
        const note = await card.locator('.rank-note').first().boundingBox();
        assert.ok(identity && note && note.x >= identity.x + identity.width - 1, 'team rank columns');
      }
      const toggle = card.locator('.result-detail-toggle');
      const arrow = () => toggle.locator('.detail-arrow').evaluate(e => { const m = new DOMMatrixReadOnly(getComputedStyle(e).transform); return { a: m.a, b: m.b }; });
      // Details open beside the ranks only on wide pointer screens (arrow right/left); otherwise below them (arrow down/up).
      const sideBySide = await page.evaluate(() => matchMedia('(min-width: 861px) and (pointer: fine)').matches && !$('stageArea').matches('.narrow-hud,.mobile-toolbar'));
      if (sideBySide) assert.ok((await arrow()).b < -0.9, 'right chevron'); else assert.ok((await arrow()).a > 0.9, 'down chevron');
      await toggle.click();
      if (sideBySide) assert.ok((await arrow()).b > 0.9, 'left chevron'); else assert.ok((await arrow()).a < -0.9, 'up chevron');
      assert.equal(await card.locator('.result-award').count(), 6);
      const coffee = card.locator('.result-support');
      assert.equal(await coffee.locator('svg').evaluate(e => getComputedStyle(e).animationName), 'coffee-wiggle');
      assert.equal(await coffee.locator('span').evaluate(e => getComputedStyle(e).animationName), 'coffee-text-shimmer');
      assert.equal(await coffee.locator('span').evaluate(e => getComputedStyle(e).animationDuration), '2s');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await coffee.locator('svg').evaluate(e => getComputedStyle(e).animationName), 'none');
      assert.equal(await coffee.locator('span').evaluate(e => getComputedStyle(e).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(500);
      if (!label.includes('mobile')) {
        const frame = await page.locator('#resultModal').boundingBox();
        const footer = await coffee.boundingBox();
        assert.ok(frame && footer && footer.y + footer.height <= frame.y + frame.height + 2, 'desktop footer fits');
      }
      await coffee.scrollIntoViewIfNeeded();
      const reachable = await coffee.evaluate(e => {
        const r = e.getBoundingClientRect();
        const m = document.getElementById('resultModal').getBoundingClientRect();
        return r.top >= m.top - 2 && r.bottom <= m.bottom + 2;
      });
      assert.ok(reachable, 'footer reachable');
      await capture(mode+'-result');
      await card.locator('.r-close').evaluate(e => e.click());
      await page.evaluate(mode => {
        if(mode==='champion')setGameMode('team');
        else if(mode==='team')reshuffleTeamsPreview();
        else selectMap('ice');
      },mode);
      assert.equal(await page.evaluate(() => lastResult===null&&fighters.filter(f=>f.alive).length===4),true,'changed setup resets completed match');
      assert.equal(await page.locator('#btnReopen').isVisible(),false,'stale result hidden');
    }
    assert.deepEqual(errors, []);
    console.log('PASS ' + label);
  } catch (err) {
    mkdirSync(join(__dirname, '..', 'test-results'), { recursive: true });
    await page.screenshot({ path: join(__dirname, '..', 'test-results', label + '.png') }).catch(() => {});
    throw err;
  } finally { await context.close(); }
}

async function checkGuide(browser,url) {
  for(const options of [{viewport:{width:1440,height:900}},devices['iPhone 13']]){
    const page=await browser.newPage({...options,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
    try{
      await page.goto(url);
      await page.click('#foldHeadMap');
      await page.click('#btnMapPicker');
      assert.equal(await page.locator('#mapTiles .map-exclusive canvas').count(),8);
      assert.ok(await page.evaluate(()=>MAP_ORDER.every(key=>{
        const badge=document.querySelector('#mapTiles [data-map="'+key+'"] .map-exclusive');
        return badge?.textContent.includes(mapDrops[key].label) && badge.scrollWidth<=badge.clientWidth+1;
      })));
      await page.click('#mapTiles [data-map="lava"]');
      await page.click('.guide-links button:first-child');
      await page.click('.about-facts .catalog-link');
      await page.waitForFunction(()=>document.activeElement.id==='itemsTitle');
      const search=page.locator('#itemSearch');
      await search.fill('용암');
      await page.waitForSelector('[data-item="phoenix"] canvas');
      assert.equal(await page.locator('.catalog-entry:visible').count(),1);
      assert.match(await page.locator('.catalog-entry:visible').textContent(),/불사조.*용암 분화구.*불길/);
      await search.fill('체력회복없는검색');
      assert.ok(await page.locator('#itemNotice').isVisible());
      await search.fill('광 폭 화');
      assert.match(await page.locator('.catalog-entry:visible').textContent(),/4\.2초.*1\.5배/);
      await search.fill('회복');
      assert.equal(await page.locator('.catalog-entry:visible').count(),6);
      await search.fill('');
      assert.equal(await page.locator('#itemGroups details[open]').count(),1);
      for(let i=1;i<5;i++)await page.locator('#itemGroups summary').nth(i).click();
      await page.waitForFunction(()=>document.querySelectorAll('.catalog-entry canvas').length===ITEM_TYPES.length);
      const guide=await page.evaluate(()=>{
        const rows=[...document.querySelectorAll('.catalog-entry')];
        return [
          [...document.querySelectorAll('.catalog-grid')].map(group=>group.children.length),
          ITEM_TYPES.every(it=>{
            const card=rows.find(row=>row.dataset.item===it.type);
            const icon=card?.querySelector('canvas');
            return card?.textContent.includes(it.label) && (!it.map||card.textContent.includes(MAP_CONFIGS[it.map].name))
              && card.querySelector('.catalog-effect').textContent.length>0 && card.scrollWidth<=card.clientWidth+1
              && icon?.getContext('2d').getImageData(0,0,128,128).data.some(x=>x!==0);
          }),
          mapChoice, running
        ];
      });
      assert.deepEqual(guide,[[5,7,5,2,8],true,'lava',false]);
      await page.locator('.about-faq details').filter({has:page.locator('.catalog-link')}).locator('summary').click();
      await page.click('.about-faq .catalog-link');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'itemsTitle');
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  console.log('PASS item guide and map exclusives');
}

async function checkQuickPrize(browser,url) {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  try {
    await page.addInitScript(()=>{
      const frame=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==='loop'?0:frame(fn);
    });
    await page.goto(url+'#n=A,B,C,D&m=rank');
    const share=await page.evaluate(()=>{
      const ta=$('participantsInput');
      ta.setSelectionRange(0,ta.value.length);
      ta.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertFromPaste',bubbles:true,cancelable:true,
        data:'1. 김민수\n2) 이지우\n- 007\n• 1조\n⑤ 홍 길동'}));
      pickRankPreset('last');
      return {names:effectiveNames(),ranks:selectedRanks,link:buildShareUrl()};
    });
    assert.deepEqual(share.names,['김민수','이지우','007','1조','홍 길동']);
    assert.deepEqual(share.ranks,[5]);
    await page.goto('about:blank');
    await page.goto(share.link);
    const picks=await page.evaluate(()=>{
      const resize=n=>{ $('participantsInput').value='A,B,C,D,E,F,G,H'.slice(0,2*n-1);onNamesInput();return [...selectedRanks]; };
      const up=resize(7),down=resize(6);
      toggleWinningRank(4);
      const fixed=resize(8);
      winCount=2;pickRankPreset('last');
      return [up,down,fixed,resize(5)];
    });
    assert.deepEqual(picks,[[7],[6],[4],[4,5]]);
    const outcome=await page.evaluate(()=>{
      soundOn=false;
      ArenaTest.start({names:['A','B','C','D','E'],mode:'rank',ranks:[4,5]});
      simTime=countdownUntil+200;
      const out=i=>{eliminateFighter(fighters[i],'장외','#fff',null,simTime);return $('quickPrize').classList.contains('show');};
      const expected=fighters[1].name+' · '+fighters[0].name;
      const first=out(0),second=out(1);
      showPrizes();
      const visible=$('prizeDialog').open,names=$('prizeNames').textContent;
      $('prizeDialog').close();
      openSoundDialog();
      return [first,second,visible,names===expected,prizeLabel([5],5),paused,running,!!lastResult];
    });
    assert.deepEqual(outcome,[false,true,true,true,'꼴찌(5등) 당첨',true,true,false]);
    await page.evaluate(()=>$('soundDialog').close());
    await page.waitForFunction(()=>!paused);
    assert.deepEqual(errors,[]);
    const finish=await page.evaluate(()=>{
      for(let i=0;i<5000 && running;i++){simTime+=STEP;updateSimulation(simTime);}
      const rows=Array.from(document.querySelectorAll('.result-rank'));
      return [lastResult.ranking.slice(-2).join(),[fighters[1].name,fighters[0].name].join(),
        rows.slice(-2).every(r=>r.classList.contains('same-tick')),
        document.querySelector('.result-list-head').textContent.includes('처리 순서')];
    });
    assert.equal(finish[0],finish[1]);
    assert.deepEqual(finish.slice(2),[true,true]);
    const effects=await page.evaluate(()=>{
      ArenaTest.start({names:['A','B','C','D'],mode:'champion',map:'compress'});
      simTime=countdownUntil+50;
      const f=fighters[0];f.hp=40;
      pickupItem(f,itemById.shield,fighters,simTime);
      const state=[f.hp,Math.round(f.shieldUntil-simTime)];
      envDamage(f,6,simTime+1100,'압축벽','#fff');
      state.push(f.hp);
      pickupItem(f,itemById.steel,fighters,simTime+1300);
      return [...state,f.hp,Math.round(f.steelUntil-simTime-1300)];
    });
    assert.deepEqual(effects,[43,1200,43,50,6000]);
    assert.deepEqual(errors,[]);
    console.log('PASS simultaneous eliminations, shield and steel');
    console.log('PASS paste, shared last place, fixed ranks, quick prize and audio pause');
  } finally { await page.close(); }
}

async function checkRules(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  try {
    // A shared roster link fills the list once, then the address is cleaned so a reload starts from the sample again.
    await page.goto(url + '#n=' + encodeURIComponent('가,나,다') + '&m=champion', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.ArenaTest);
    assert.equal(await page.evaluate(() => $('participantsInput').value), '가, 나, 다', 'shared roster loaded');
    assert.equal(await page.evaluate(() => location.hash), '', 'share fragment cleared');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.ArenaTest);
    assert.equal(await page.evaluate(() => $('participantsInput').value), '', 'reload starts from the sample');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.ArenaTest);
    // Editing the winner count then clicking a rank chip must register on the first click.
    await page.evaluate(() => { $('participantsInput').value = 'a,b,c,d,e,f'; onNamesInput(); });
    await page.locator('#foldHeadMode').click();
    await page.locator('#modeRank').click();
    await page.locator('#foldHeadExtra').click().catch(() => {});
    await page.locator('#winCountInput').fill('2');
    await page.locator('#rankPicks button', { hasText: '4등' }).click();
    assert.deepEqual(await page.evaluate(() => [...selectedRanks].sort((a, b) => a - b)), [1, 4], 'rank chip first click after count edit');
    // With one winner a tap moves the pick; the quick button picks last place.
    await page.locator('#winCountInput').fill('1');
    await page.locator('#winCountInput').evaluate(e => e.blur());
    await page.locator('#rankPicks button', { hasText: '3등' }).click();
    assert.deepEqual(await page.evaluate(() => selectedRanks), [3], 'single pick moves');
    await page.locator('#btnRankLast').click();
    assert.deepEqual(await page.evaluate(() => selectedRanks), [6], 'last place preset');
    assert.match(await page.locator('#startBrief').textContent(), /꼴찌\(첫 탈락\) 1명 당첨/);
    // Repeated names are told apart on screen while the roster text stays plain.
    await page.evaluate(() => { $('participantsInput').value = '민수*2, 지우'; onNamesInput(); });
    assert.deepEqual(await page.evaluate(() => fighters.map(f => f.name)), ['민수①', '민수②', '지우']);
    assert.equal(await page.evaluate(() => namesForShare()), '민수*2,지우');
    const sim = await page.evaluate(() => {
      const out = { killedInFinish: 0, twoPlayerScale: [] };
      for (const map of MAP_ORDER) for (const mode of ['champion', 'team', 'rank']) {
        if (mode === 'rank') { winCount = 2; selectedRanks = [2, 5]; }
        ArenaTest.start({ names: ['P0','P1','P2','P3','P4','P5'], mode, map, headless: true });
        let k = 0, keep = null;
        while ((running || pendingResult) && k++ < 400000) {
          simTime += STEP; updateSimulation(simTime);
          // Replay the real 1.7s finish in headless mode: the decided result must not change.
          if (pendingResult && !keep) { finishAtSim = simTime + 1700; keep = fighters.filter(f => f.alive); }
        }
        if (keep && keep.some(f => !f.alive)) out.killedInFinish++;
      }
      for (const map of MAP_ORDER) {
        ArenaTest.start({ names: ['A', 'B'], mode: 'champion', map, headless: true });
        for (let i = 0; i < 400; i++) { simTime += STEP; updateSimulation(simTime); }
        out.twoPlayerScale.push(duelScale);
      }
      return out;
    });
    assert.equal(sim.killedInFinish, 0, 'survivors stay alive during the finish replay');
    assert.ok(sim.twoPlayerScale.every(v => v === 1), 'two-player matches keep normal damage: ' + sim.twoPlayerScale);
    assert.deepEqual(errors, []);

    const items = await page.evaluate(() => {
      const start = map => ArenaTest.start({ names:['A','B','C','D'], map, mode:'champion', headless:true });
      const counts = [0,0,0,0];
      for (const key of MAP_ORDER) {
        start(key);
        if (mapDrops[key]?.map !== key) throw Error('missing map drop ' + key);
        for (let i=0; i<400; i++) {
          const item = itemRoll(matchStartSim + 5000);
          if (item.map && item.map !== key) throw Error('wrong map ' + item.type);
          counts[item.tier]++;
        }
      }
      for (const item of ITEM_TYPES) {
        start(item.map || 'neon');
        if (!itemGlyph(item)) throw Error('missing icon ' + item.type);
        const f = fighters[0];
        if (item.type === 'rewind') f.history.push({x:0,y:0,hp:100,vx:0,vy:0,at:simTime-3000});
        pickupItem(f,{...item,x:f.x,y:f.y},fighters,simTime);
        if (f.itemsCollected !== 1 || fighters.length !== 4) throw Error('pickup ' + item.type);
        for (let k=0;k<12;k++) { simTime+=STEP; updateSimulation(simTime); }
        if (!fighters.every(o=>Number.isFinite(o.hp+o.x+o.y))) throw Error('invalid state ' + item.type);
      }
      start('neon');
      return [ITEM_TYPES.length,new Set(ITEM_TYPES.map(it=>it.type)).size,
        ITEM_TYPES.filter(it=>it.map).length,counts.every(n=>n>0),!fuse&&!fields.length&&!echoes.length];
    });
    assert.deepEqual(items,[27,27,8,true,true]);
    console.log('PASS items');
    await page.evaluate(() => {
      resetMatch();
      ArenaTest.start({mode:'champion',names:['A','B','C','D'],map:'collapse',headless:true,ranks:[1]});
      headlessMode=false;
      const [f,o]=fighters, now=countdownUntil+500;
      simTime=now;currentPhase=1;zoneR=WORLD_R;
      f.x=-122; f.y=-28;
      hz.tiles=[{...tileOf(f.x,f.y),state:'fallen',warnAt:now-2300,fallAt:now-1100,restoreAt:now+3100}];
      const hp=f.hp, otherHp=o.hp;
      f.hoverUntil=now+1000;
      updateHazards(now,[f],1/60);
      if(f.hp!==hp || environmentFade(f,now)) throw Error('false collapse damage during hover');
      f.hoverUntil=0;
      updateHazards(now,[f],1/60);
      if(!(f.hp<hp) || f.envHit?.label!=='붕괴' || !environmentFade(f,now)) throw Error('missing collapse cue');
      o.shieldUntil=now+500;
      const tick=t=>envDamage(o,13/60,t,'자기장','#fb7185');
      tick(now);
      if(o.hp!==otherHp || o.envHit) throw Error('false zone damage through shield');
      o.shieldUntil=0; tick(now);
      const mark=o.envHit;
      if(!(o.hp<otherHp) || mark?.label!=='자기장' || !environmentFade(o,now)) throw Error('missing zone cue');
      tick(now+40);
      if(o.envHit!==mark || mark.at!==now+40 || environmentFade(o,now+320)) throw Error('zone cue lifetime');
      renderArena(now+40);
      resetMatch();
    });
    console.log('PASS environmental damage');
    console.log('PASS rules');
  } finally { await context.close(); }
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [label, options] of layouts) await checkLayout(browser, url, label, options);
    await checkGuide(browser,url);
    await checkQuickPrize(browser,url);
    await checkRules(browser, url);
    await checkSound(browser,url);
    await checkMusic(browser,url);
    await checkSpectate(browser,url);
    await checkMaps(browser,url);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
