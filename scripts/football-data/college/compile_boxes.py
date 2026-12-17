"""Compile only paired game totals. No logos, names, individual records or source text."""
from collections import Counter, defaultdict
from pathlib import Path
import argparse, csv, hashlib, json, re, subprocess

SOURCE='https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_cfb_team_box'
CREDIT='SportsDataverse / cfbfastR contributors, derived from ESPN. Paired, filtered and aggregated by Coach Core.'
PINS=json.loads(Path(__file__).with_name('pins.json').read_bytes())

def parse(row):
    def split(field,sep):
        x,y=map(int,row[field].split(sep))
        if not 0<=x<=y:
            raise ValueError('impossible fraction')
        return x,y
    third,thirdAttempts=split('thirdDownEff','-')
    fourth,fourthAttempts=split('fourthDownEff','-')
    complete,passes=split('completionAttempts','/')
    rush=int(row['rushingAttempts'])
    first=int(row['firstDowns'])
    yards=int(row['totalYards'])
    if min(first,rush)<0 or rush+passes==0 or thirdAttempts>rush+passes or fourthAttempts>rush+passes:
        raise ValueError('invalid counts')
    return dict(third=third,thirdAttempts=thirdAttempts,fourth=fourth,fourthAttempts=fourthAttempts,
                complete=complete,passes=passes,rush=rush,first=first,yards=yards)

def seasonal(path,year):
    pin=PINS[str(year)]
    if path.stat().st_size!=pin['bytes'] or hashlib.sha256(path.read_bytes()).hexdigest()!=pin['sha256']:
        raise ValueError(f'Changed public asset for {year}')
    pairs=defaultdict(list)
    with path.open(encoding='utf-8-sig',newline='') as f:
        for row in csv.DictReader(f):
            if int(row['season'])!=year or not re.fullmatch('[0-9]+',row['game_id']):
                raise ValueError('Season or ID mismatch')
            pairs[row['game_id']].append(row)
    counts=Counter()
    for pair in pairs.values():
        if (len(pair)!=2 or {r['home_away'] for r in pair}!={'home','away'}
                or len({r['team_id'] for r in pair})!=2):
            raise ValueError('Unexpected team pairing')
        try:
            stats=[parse(r) for r in pair]
        except ValueError:
            counts['excluded']+=1
            continue
        for team in stats:
            counts.update(team)
        counts['games']+=1
    if not counts['games'] or counts['games']+counts['excluded']!=len(pairs):
        raise ValueError('Pair counts do not reconcile')
    return {'season':year,'excluded':0,**counts},set(pairs)

def run(folder,out,fetch=False):
    folder.mkdir(exist_ok=True,parents=True)
    out.mkdir(exist_ok=True,parents=True)
    all_ids=set()
    rows=[]
    for y in range(2004,2026):
        path=folder/f'{y}.csv'
        if fetch and not path.exists():
            url=SOURCE.replace('/tag/','/download/')+f'/team_box_{y}.csv'
            subprocess.run(['curl','-fsSL','--proto','=https','--proto-redir','=https',
                            '--max-time','60','--max-filesize','1000000','-o',str(path),url],check=True)
        row,ids=seasonal(path,y)
        if all_ids & ids:
            raise ValueError('Repeated game')
        all_ids.update(ids)
        rows.append(row)
    obj=dict(schema=1,source=SOURCE,license='https://creativecommons.org/licenses/by/4.0/',credit=CREDIT,
             sourceGames=len(all_ids),games=sum(r['games'] for r in rows),rows=rows)
    (out/'college.json').write_text(json.dumps(obj,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    with (out/'college.csv').open('w',newline='',encoding='utf8') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(obj['sourceGames'],obj['games'],rows[-1])

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--fetch',action='store_true')
    args=parser.parse_args()
    run(args.input,args.out,args.fetch)
