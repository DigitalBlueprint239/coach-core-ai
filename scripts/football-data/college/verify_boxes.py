"""Reconcile the published CSV from the pinned season inputs, independent of the compiler."""
import csv, sys, json, pathlib, collections, hashlib

def verify(folder,output):
    summary=json.loads((output/'college.json').read_bytes())
    pins=json.loads(pathlib.Path(__file__).with_name('pins.json').read_bytes())
    with (output/'college.csv').open() as f:
        table=[{k:int(v) for k,v in row.items()} for row in csv.DictReader(f)]
    if table!=summary['rows'] or [r['season'] for r in table]!=list(range(2004,2026)):
        raise ValueError('Missing seasons or inconsistent publications')
    games=0
    missing=0
    flags=collections.Counter()
    ratios=[('thirdDownEff','third'),('fourthDownEff','fourth'),('completionAttempts','complete')]
    for expected in table:
        year=str(expected['season'])
        path=folder/(year+'.csv')
        if hashlib.sha256(path.read_bytes()).hexdigest()!=pins[year]['sha256']:
            raise ValueError('Input digest mismatch')
        rows=list(csv.DictReader(path.read_text('utf-8-sig').splitlines()))
        bad=set()
        seen=collections.Counter()
        for r in rows:
            seen[r['game_id']]+=1
            if not r['thirdDownEff']:
                reason='unreported'
            elif int(r['rushingAttempts'])+int(r['completionAttempts'].split('/')[-1])==0:
                reason='no attempts'
            elif any(int(v[0])>int(v[1]) for v in [r[col].replace('/','-').split('-') for col,_ in ratios]):
                reason='impossible numerator'
            else:
                continue
            flags[reason]+=1
            bad.add(r['game_id'])
        if set(seen.values())!={2}:
            raise ValueError('Missing partner row')
        kept=[r for r in rows if r['game_id'] not in bad]
        rebuilt=dict(games=len(kept)//2,excluded=len(bad),season=int(year))
        for col,name in ratios:
            vals=[list(map(int,r[col].replace('/','-').split('-'))) for r in kept]
            rebuilt[name],rebuilt['passes' if name=='complete' else name+'Attempts']=map(sum,zip(*vals))
        for field,result in [('firstDowns','first'),('totalYards','yards'),('rushingAttempts','rush')]:
            rebuilt[result]=sum(int(r[field]) for r in kept)
        if rebuilt!=expected:
            raise ValueError('Aggregate disagreement in '+year)
        games+=rebuilt['games']
        missing+=rebuilt['excluded']
    if games!=summary['games'] or games+missing!=summary['sourceGames']:
        raise ValueError('Pair totals differ')
    print('Rebuilt',games,'paired games, excluded',missing,'affected games. Row flags',dict(flags))

if __name__=='__main__':
    verify(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
