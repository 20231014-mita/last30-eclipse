"""Reference model, not a browser or rendering test. Run with Python 3.10+ and jsonschema."""
from pathlib import Path
import json,random,collections,statistics
from jsonschema import validate
root=Path(__file__).resolve().parents[1]
def read(x):return json.loads((root/(x+'.json')).read_text())
for folder in ['data','content']:
 for path in (root/folder).glob('*.json'):
  validate(read(folder+'/'+path.stem),read('schema/'+path.stem+'.schema'))
def db(x):return read('data/'+x)
p=db('participants');g=db('competitions');e=db('endings');v=db('vote');q=db('prediction');f=db('pilot')
for rows in [p,g,e,db('evidence')]:
 assert len(rows)==len(set(r['id'] for r in rows))
assert len(p)==100 and len(g)==31 and len(e)==25
G={r['id']:r for r in g};P={r['id']:r for r in p}
assert set(f['stages'])<=G.keys() and set(f['roster'])<=P.keys()
assert len(f['roster'])+1==f['counts'][0]
assert all(P[r['partner']]['partner']==r['id'] for r in p)
assert set(collections.Counter(x['axes'][0] for x in p).values())=={20}
assert [x['id'] for x in read('content/lines.ja')]==[x['id'] for x in read('content/lines.en')]
seen=set()
for _ in range(25):
 seen.update(x['id'] for x in e if set(x['requires'])<=seen)
assert len(seen)==25
def eligible(row,history,flags):return set(row['requires'])<=history and set(row['all'])<=flags
for r in e:
 assert eligible(r,seen,set(r['all']))
 for a in r['all']: assert not eligible(r,seen,set(r['all'])-{a})
def predict(k,t,c,h):
 return (0 if k=='L16' else t-q['T0'])+c-q['C0']+q['historyWeight']*sum(h[-q['historyLength']:])+q['offset'].get(k,0)
def public(k,s,answered):return {'sealed':True} if k in q['sealed'] and not answered else {'choice':s>0}
assert [predict(k,40,50,[]) for k in ('rescue','share','ally')]==[-6,4,-2]
for k in q['sealed']:assert public(k,4,False)==public(k,-1,False) and public(k,4,True)!=public(k,-1,True)
def fear(x):return max(0,min(100,v['base']+int((x[11]-x[12])*v['weight'])))
def ballot(roster,t,override=False):
 a=[(100 if override else fear(x))+t-x[9] for x in roster]
 return all(1+sum(w>=v[h] for w in a)>(1+len(a))/2 for h in ['call','yes'])
rng=random.Random(406)
for t in [40,55,70]:
 print('vote n=12, T=',t,sum(ballot([z['stats'] for z in rng.sample(p,11)],t) for _ in range(1000)),'/1000')
def round_score(x,id,r,rescue=False):
 cfg=G[id];b=sum(x[cfg['skill']]>=z for z in [50,60]);model=cfg['cpu'];score=0;delay=0
 for _ in range({'L36':6,'L33':5,'L30':12}[id]):
  score+=r.random()<model['success'][b]
  delay+=r.randint(*model['delayMs'][b])
 return (score,-delay-(q['rescueMs'] if rescue else 0),r.random())
def run(seed,restore,debug=''):
 r=random.Random(seed);team=['player']+f['roster'];trace=[]
 for j,id in enumerate(f['stages']):
  if restore:
   def tup(a):return tuple(map(tup,a)) if isinstance(a,list) else a
   state=json.loads(json.dumps([r.getstate(),team]));team=state[1];r.setstate(tup(state[0]))
  ranking={k:round_score([55]*15 if k=='player' else P[k]['stats'],id,r,id=='L36' and k=='player') for k in team}
  if debug:ranking['player']=(100,0,0)
  team=sorted(team,key=ranking.get,reverse=True)[:f['counts'][j+1]]
  trace.append(tuple(team))
  if j==1 and 'player' in team and (debug=='M08' or not debug and seed%3==0):
   if ballot([P[k]['stats'] for k in team if k!='player'],80 if debug else 40,bool(debug)):return trace,'M08'
 return trace,('M04' if debug=='M04' or not debug and seed%2 else 'M01') if team==['player'] else 'OUT'
for a in f['endings']:assert run(4100,True,a)[1]==a
cnt=collections.Counter()
for seed in range(4100,5100):
 a=run(seed,False);assert a==run(seed,True) and a[1] in f['endings']+['OUT'];cnt[a[1]]+=1
print('proxy, 1000 runs / round-boundary restore, outcomes',dict(cnt))
print('PASS schemas, data, flags, prediction visibility, proxy')
validate(read('tests/initial'),read('schema/save.schema'))
assert not set(a for row in e for a in row['all'])-db('flags').keys()
assert len([x for x in g if x['round']==1])==1
assert len(read('tests/cases'))==23
print('PASS save example, flags dictionary, pilot acceptance IDs')
