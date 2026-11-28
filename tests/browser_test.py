"""Real browser acceptance test; local test DB only, no production data.
Requires Python 3, Playwright, and a Chromium executable. HTTP-only transport
mode intentionally exercises browser DOM + real HTTP session/API handling.
"""
import json, os, shutil, sqlite3, subprocess, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
PORT=int(os.environ.get('MAFIA_BROWSER_TEST_PORT','33213'))
BASE=f'http://127.0.0.1:{PORT}'
URL=BASE+'/mafia/'
CHROMIUM=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium') or shutil.which('chromium-browser') or shutil.which('google-chrome')

def run():
 with tempfile.TemporaryDirectory(prefix='mafia-browser-') as d:
  db=Path(d)/'test.sqlite'
  proc=subprocess.Popen(['node',str(ROOT/'transport/server.mjs')],env={**os.environ,'PORT':str(PORT),'PUBLIC_ORIGIN':BASE,'DB_PATH':str(db),'HTTP_ONLY_TEST':'1'},stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  try:
   for _ in range(100):
    if proc.poll() is not None: raise RuntimeError(proc.stderr.read().decode())
    try:
     with urllib.request.urlopen(URL,timeout=1) as resp:
      html=resp.read().decode(); assert 'MAFIA v0.9.0' in html; assert 'ui.' in html; assert 'no-store' in resp.headers['Cache-Control'];break
    except OSError:time.sleep(.1)
   else:raise RuntimeError('Server did not start')
   with sync_playwright() as p:
    browser=p.chromium.launch(**({'executable_path':CHROMIUM} if CHROMIUM else {}),headless=True,args=['--no-sandbox'])
    contexts=[browser.new_context(viewport={'width':390,'height':844}) for _ in range(6)]
    def post(ctx,route,data):
     resp=ctx.request.post(URL+'api/'+route,data=data,headers={'Origin':BASE,'Content-Type':'application/json'})
     assert resp.ok,(route,resp.status,resp.text());return resp.json()['state']
    def state(ctx):return ctx.request.get(URL+'api/state').json()['state']
    def cmd(ctx,command,**kw):return post(ctx,'command',{'command':command,'phaseVersion':state(ctx)['phaseVersion'],**kw})
    h=post(contexts[0],'create',{'name':'Host Observer'});code=h['code'];ids=[h['game']['me']['id']]
    for i,c in enumerate(contexts[1:],1):ids.append(post(c,'join',{'name':f'Player {i}','code':code})['game']['me']['id'])
    cmd(contexts[0],'configure',useDefaults=True,seats=5)
    for id in ids[1:]:cmd(contexts[0],'nominate',target=id)
    cmd(contexts[0],'start')
    def edit(mutator):
     with sqlite3.connect(db,timeout=5) as con:
      con.execute('BEGIN IMMEDIATE');s=json.loads(con.execute('SELECT state FROM rooms WHERE code=?',(code,)).fetchone()[0]);mutator(s);con.execute('UPDATE rooms SET state=?,rev=rev+1,phase_version=phase_version+1 WHERE code=?',(json.dumps(s),code))
    def briefing(s):
     # Arrive 15 seconds after assignment, beyond the old five-second window.
     s['deadline']=int(time.time()*1000)+45000
     for id,role in zip(ids[1:],['cop','townie','townie','doctor','mafia_goon']):
      pl=next(p for p in s['players'] if p['id']==id);pl['role']=role;pl.pop('fakeclaim',None)
    edit(briefing)
    page=contexts[1].new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL,wait_until='domcontentloaded');page.locator('#bookendOverlay').wait_for(state='visible',timeout=5000)
    assert 'Every city has its secrets' in page.locator('#bookendOverlay').inner_text()
    page.locator('#bookendOverlay').wait_for(state='detached',timeout=8000)
    assert page.locator('.playerHeader .identity h1').inner_text()=='Player 1'
    assert page.locator('.playerStatus').inner_text()=='ALIVE'
    assert page.locator('.playerStatus').evaluate('el=>getComputedStyle(el).color')=='rgb(101, 219, 157)'
    assert float(page.locator('.identity h1').evaluate('el=>getComputedStyle(el).fontSize').removesuffix('px'))>=26
    assert 'Investigate a target and find out their alignment' in page.locator('#roleDetails').inner_text()
    assert 'MAFIA v0.9.0' in page.locator('footer').inner_text()
    first_card=page.locator('.cardart').get_attribute('src');assert '?game=' in first_card
    first_game=state(contexts[1])['game']['gameId']
    assert first_game in first_card
    scripts=page.locator('script[src]').evaluate_all('(els)=>els.map(x=>x.getAttribute("src"))');assert scripts[0].startswith('/mafia/ui.') and scripts[0]!='/mafia/ui.js'
    print('PASS: real Chromium mobile DOM: late-arriving intro, 26px+ name, green ALIVE, exact Cop wording, versioned assets, build footer',flush=True)
    def day(s):s.update(phase='day',day=1,deadline=int(time.time()*1000)+180000,votes={},voteOrder=[],actions={},preferences={},predictions={},queuedActions={},queuedPreferences={},queuedPredictions={},events=[],winner=None)
    edit(day);page.reload(wait_until='domcontentloaded');page.locator('#action-investigate').wait_for(state='visible');assert page.locator('#bookendOverlay').count()==0
    assert page.locator('section').evaluate_all('(els)=>els.findIndex(e=>e.querySelector("#action-investigate"))<els.findIndex(e=>e.querySelector(".cardart"))')
    assert 'Locked actions will not resolve until the next night.' in page.locator('#action-investigate').inner_text()
    page.locator('#action-investigate select').select_option(ids[4]);page.locator('#action-investigate button').click();page.get_by_text('ACTION LOCKED FOR NEXT NIGHT',exact=False).wait_for(state='visible');assert state(contexts[1])['game']['me']['actions'][0]['target']==ids[4]
    assert state(contexts[1])['game']['phase']=='day';assert not state(contexts[0])['game']['me'].get('actions');assert not state(contexts[2])['game']['me']['actions']
    cmd(contexts[0],'predict',target=ids[2]);cmd(contexts[4],'action',kind='protect',target=ids[2]);cmd(contexts[5],'faction',actor=ids[5],target=ids[2])
    for c in contexts[1:4]:cmd(c,'vote',target='NO_LYNCH')
    page.locator('#cinemaOverlay').wait_for(state='visible',timeout=6000)
    assert 'It is morning...' in page.locator('#cinemaOverlay').inner_text()
    page.get_by_text('No one died during the night.',exact=True).wait_for(state='visible',timeout=5000)
    for _ in range(65):
     if state(contexts[1])['game']['day']==2 and state(contexts[1])['game']['phase']=='day':break
     time.sleep(.1)
    v=state(contexts[1])['game'];assert v['day']==2 and v['phase']=='day';assert v['me']['reports'][0]['message']=='Player 4 is Town.'
    page.reload(wait_until='domcontentloaded');page.locator('.copTown').wait_for(state='visible');assert page.locator('.copTown').evaluate('el=>getComputedStyle(el).color')=='rgb(130, 186, 255)';assert not page.locator('#action-investigate .submitted').count()
    print('PASS: real browser daytime pre-lock, artwork below controls, server night resolution, coloured Cop result, queue cleared',flush=True)
    # Set up exact negotiated triangle through real authenticated API. The engine
    # regression separately exercises the full double-NK transition.
    def triangle(s):
     s.update(phase='day',day=3,deadline=int(time.time()*1000)+180000,votes={},voteOrder=[],actions={},preferences={},predictions={},queuedActions={},queuedPreferences={},queuedPredictions={},drawVotes={},events=[],winner=None)
     for i,(id,role) in enumerate(zip(ids[1:],['town_jailkeep','townie','townie','mafia_goon','serial_killer'])):
      p=next(p for p in s['players'] if p['id']==id);p['role']=role;p['alive']=i in (0,3,4);p['reports']=[]
    edit(triangle);page.reload(wait_until='domcontentloaded');page.get_by_role('button',name='Agree to draw',exact=True).wait_for();page.get_by_role('button',name='Agree to draw',exact=True).click();page.get_by_role('button',name='Withdraw draw agreement').wait_for();assert state(contexts[1])['game']['phase']=='day'
    cmd(contexts[4],'agreeDraw',agree=True);cmd(contexts[5],'agreeDraw',agree=True)
    page.reload(wait_until='domcontentloaded');page.locator('#bookendOverlay').wait_for(state='visible');assert 'Three survivors' in page.locator('#bookendOverlay').inner_text()
    # Browser reload in the last cinematic slot, then actual expiry.
    def last_slot(s):s['endedAt']=int(time.time()*1000)-18500
    edit(last_slot);page.reload(wait_until='domcontentloaded');page.locator('#bookendOverlay').wait_for(state='visible');assert 'DRAW' in page.locator('#bookendOverlay').inner_text();page.locator('#bookendOverlay').wait_for(state='detached',timeout=5000);assert page.locator('.finalGallery .finalCard').count()==5
    dead=contexts[2].new_page();dead.goto(URL);dead.locator('.status-dead').wait_for();assert dead.locator('.status-dead').evaluate('el=>getComputedStyle(el).color')=='rgb(255, 129, 137)'
    observer=contexts[0].new_page();observer.goto(URL);observer.locator('.status-observer').wait_for();assert observer.locator('.status-observer').evaluate('el=>getComputedStyle(el).color')=='rgb(184, 196, 212)'
    # Retain the actual browser page and cookies across two rematches.
    previous=first_game
    for i in range(2):
     cmd(contexts[0],'rematch')
     for id in ids[1:]:cmd(contexts[0],'nominate',target=id)
     cmd(contexts[0],'start')
     def force_distinct_role(s):
      # Test fixture only: ensure the same client sees deliberately different artwork.
      target=next(p for p in s['players'] if p['id']==ids[1]);target['role']='mafia_goon' if i==0 else 'cop'
     edit(force_distinct_role)
     fresh=state(contexts[1])['game']['gameId'];assert fresh!=previous
     page.locator(f'.cardart[src*="{fresh}"]').wait_for(state='attached',timeout=10000)
     page.wait_for_function('()=>{const im=document.querySelector(".cardart");return im&&im.complete&&im.naturalWidth>0}')
     img=page.locator('.cardart').get_attribute('src');assert fresh in img and previous not in img
     expected='mafia_goon' if i==0 else 'cop'
     assert contexts[1].request.get(BASE+img).body()==(ROOT/'engine/private/cards'/f'{expected}.png').read_bytes()
     assert contexts[1].request.get(BASE+'/mafia/api/my-card?game='+previous).status==409
     previous=fresh
     if i==0:
      def finish_fixture(s):s.update(phase='game_over',deadline=None,winner='town',endedAt=int(time.time()*1000)-20000)
      edit(finish_fixture)
    print('PASS: two live-page rematches, same sessions, distinct game-scoped artwork URLs and image bytes',flush=True)
    assert not errors,errors
    print('PASS: real browser unanimous draw cinematic, permanent gallery, red DEAD and silver OBSERVER; no JavaScript page errors',flush=True)
    browser.close()
  finally:
   proc.terminate();proc.wait(timeout=10)

if __name__=='__main__':run()
