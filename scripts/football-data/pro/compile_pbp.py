"""Compile the pinned nflverse NFL play-by-play release, 1999–2025.

Python 3.10+, standard library. No tokens. Downloads must be explicitly requested.
Only the sanitized, compressed season extracts and compact tendency cells persist.
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import re
import subprocess
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RELEASE = Path(__file__).with_name('release.json')
PBP = 'https://github.com/nflverse/nflverse-data/releases/tag/pbp'
URL = 'https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{}.csv.gz'
LICENSE = 'https://creativecommons.org/licenses/by/4.0/'
# Completed games in the independently published nflverse schedule. 2022 excludes the cancelled game.
GAMES = {season: 259 if season <= 2001 else 267 if season <= 2019 else
         269 if season == 2020 else 284 if season == 2022 else 285 for season in range(1999,2026)}
# The pinned play files lack these games entirely, before filtering any plays.
# verify_pbp checks the actual ID difference against the independent schedule.
ABSENT = {1999: {'1999_01_BAL_STL'}, 2000: {'2000_03_SD_KC', '2000_06_BUF_MIA'}}
CORE = ('season game_id play_id season_type week posteam defteam qtr down ydstogo '
        'yardline_100 yards_gained play_type qb_dropback qb_scramble sack qb_kneel qb_spike two_point_attempt '
        'penalty first_down rush_touchdown pass_touchdown epa success').split()
INTEGER = ('goal_to_go shotgun no_huddle complete_pass pass_attempt interception fumble_lost '
           'air_yards yards_after_catch score_differential quarter_seconds_remaining '
           'half_seconds_remaining game_seconds_remaining drive').split()
NUMERIC = ('wp wpa xpass').split()
CHOICES = {'pass_location': ('left','middle','right'), 'pass_length': ('short','deep'),
           'run_location': ('left','middle','right'), 'run_gap': ('end','guard','tackle')}
FIELDS = ('season game_id play_id season_type week posteam defteam qtr down ydstogo '
          'yardline_100 call yards_gained epa success conversion qb_scramble sack '
          'rush_touchdown pass_touchdown').split()+INTEGER+NUMERIC+list(CHOICES)
METRICS = ['pass','rush','passSuccess','rushSuccess','passConversions','rushConversions',
           'passYards','rushYards','sacks']
MISSING = ('',None,'NA','NaN','N/A','null')

def number(v):
    if v in MISSING:
        return None
    try:
        n = float(v)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None

def integer(v):
    n = number(v)
    return int(n) if n is not None and n.is_integer() and abs(n)<1_000_000 else None

def distance(n):
    return '1-2' if n<=2 else '3-5' if n<=5 else '6-10' if n<=10 else '11+'

def zone(n):
    return 'own-20' if n>=80 else 'midfield' if n>=50 else 'plus' if n>=21 else 'red-zone'

def parse(row,season):
    """Return a retained row or the first exclusion reason. Never copy free text."""
    if integer(row['season'])!=season:
        raise ValueError('Season mismatch')
    if row['season_type'] not in ('REG','POST'):
        return 'not_reg_or_post'
    if row['game_id']=='2022_17_BUF_CIN':
        return 'cancelled'
    if row['play_type'] not in ('pass','run'):
        return 'outside_scrimmage'
    if any(integer(row[k])!=0 for k in ['qb_kneel','qb_spike','two_point_attempt','penalty']):
        return 'special_or_penalty_or_unknown'
    fields = 'week qtr play_id down yardline_100 ydstogo yards_gained'.split()
    result = {k:integer(row[k]) for k in fields}
    if any(n is None for n in result.values()) or result['week'] not in range(1,24) or result['qtr'] not in range(1,11):
        return 'missing_situation_or_yards'
    if result['down'] not in range(1,5) or result['yardline_100'] not in range(1,100) or result['ydstogo'] not in range(1,100):
        return 'invalid_down_distance_or_field'
    game = row['game_id']
    if not re.fullmatch(fr'{season}_[0-9]{{2}}_[A-Z]{{2,3}}_[A-Z]{{2,3}}',game or ''):
        return 'invalid_game_key'
    for k in ['posteam','defteam']:
        if not re.fullmatch('[A-Z]{2,3}',row[k] or ''):
            return 'invalid_team'
    result.update({k:row[k] for k in ['game_id','posteam','defteam','season_type']})
    result['season']=season
    flags = {k:integer(row[k]) for k in ['qb_dropback','qb_scramble','sack','first_down','pass_touchdown','rush_touchdown','success']}
    if any(n not in (0,1) for n in flags.values()):
        return 'missing_indicator'
    result['epa'] = number(row['epa'])
    if result['epa'] is None:
        return 'missing_epa'
    if flags['success']!=int(result['epa']>0):
        return 'epa_indicator_mismatch'
    result['call'] = 'pass' if row['play_type']=='pass' or flags['qb_dropback'] or flags['qb_scramble'] or flags['sack'] else 'rush'
    result['conversion']=int(bool(flags['first_down'] or flags['pass_touchdown'] or flags['rush_touchdown']))
    for k in ['qb_scramble','sack','pass_touchdown','rush_touchdown','success']:
        result[k]=flags[k]
    for k in INTEGER:
        result[k]=integer(row.get(k))
    for k in NUMERIC:
        result[k]=number(row.get(k))
    for k,choices in CHOICES.items():
        result[k]=row.get(k) if row.get(k) in choices else None
    return result

def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda:handle.read(1 << 20),b''):
            h.update(chunk)
    return h.hexdigest()

def aggregate(cell,record):
    key=record['call']
    cell[key]+=1
    cell[key+'Success']+=record['success']
    cell[key+'Conversions']+=record['conversion']
    cell[key+'Yards']+=record['yards_gained']
    cell['sacks']+=record['sack']

def compile_season(src,season,dest,expected_games):
    cells={}
    seen=set()
    games=set()
    excluded=Counter()
    nulls=Counter()
    total=0
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        staged=Path(tmp)/'clean.gz'
        with gzip.open(src,'rt',encoding='utf-8-sig',newline='') as incoming, \
             staged.open('wb') as output, gzip.GzipFile(filename='',fileobj=output,mode='wb',mtime=0,compresslevel=6) as zipped, \
             io.TextIOWrapper(zipped,encoding='utf8',newline='') as handle:
            reader=csv.reader(incoming)
            header=next(reader)
            required=set(CORE)-set(header)
            if required:
                raise ValueError('Input lacks required columns: '+str(sorted(required)))
            # Select permitted fields before processing. Don't retain the descriptions or personal details.
            allowed=set(CORE+INTEGER+NUMERIC+list(CHOICES))
            selected=[(i,name) for i,name in enumerate(header) if name in allowed]
            game_column=header.index('game_id')
            absent=ABSENT.get(season,set())
            writer=csv.DictWriter(handle,fieldnames=FIELDS,lineterminator='\n')
            writer.writeheader()
            for row in reader:
                total+=1
                if len(row)!=len(header):
                    raise ValueError(f'Column count mismatch in season {season}, row {total}')
                if row[game_column] in absent:
                    raise ValueError('Previously absent game found. Reconcile the schedule and repin the release.')
                record=parse({name:row[i] for i,name in selected},season)
                if isinstance(record,str):
                    excluded[record]+=1
                    continue
                key=(record['game_id'],record['play_id'])
                if key in seen:
                    raise ValueError(f'Duplicate game and play key {key}')
                seen.add(key)
                games.add(record['game_id'])
                writer.writerow(record)
                nulls.update(k for k,v in record.items() if v is None)
                k=(record['down'],distance(record['ydstogo']),zone(record['yardline_100']))
                if k not in cells:
                    cells[k]=dict(season=season,down=k[0],distance=k[1],zone=k[2],**dict.fromkeys(METRICS,0))
                aggregate(cells[k],record)
        if len(games)!=expected_games:
            raise ValueError(f'Incomplete season {season}: {len(games)} games, expected {expected_games}')
        if total!=len(seen)+sum(excluded.values()) or len(seen)!=sum(c['pass']+c['rush'] for c in cells.values()):
            raise ValueError('Denominators do not reconcile')
        staged.replace(dest)
    return dict(season=season,games=len(games),sourceRows=total,retained=len(seen),
                excluded=dict(excluded),missing=dict(nulls),cleanSHA256=digest(dest),
                cleanBytes=dest.stat().st_size,sourceSHA256=digest(src),sourceBytes=src.stat().st_size,
                cells=[cells[k] for k in sorted(cells)])

def download(season,dest):
    cmd=['curl','-fsSL','--proto','=https','--proto-redir','=https','--max-redirs','5','--retry','3',
         '--connect-timeout','15','--max-time','240','--max-filesize','32000000','--output',str(dest),URL.format(season)]
    subprocess.run(cmd,check=True)

def run_season(asset,root,fetch,inbox):
    year=int(asset['name'][13:17])
    if year not in GAMES or asset['url']!=URL.format(year):
        raise ValueError('Unexpected release URL')
    dest=root/f'plays_{year}.csv.gz'
    index=root/f'season_{year}.json'
    if index.exists() and dest.exists():
        meta=json.loads(index.read_text('utf8'))
        if (meta.get('asset')==asset and meta['sourceBytes']==asset['bytes']
            and meta.get('compilerSHA256')==digest(Path(__file__))
            and meta['cleanSHA256']==digest(dest)):
            return meta
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        if fetch:
            src=Path(tmp)/'source.gz'
            download(year,src)
        else:
            src=inbox/asset['name']
        if src.stat().st_size!=asset['bytes'] or (asset.get('sha256') and digest(src)!=asset['sha256']):
            raise ValueError(f'Unexpected release bytes for {year}. Check the upstream version before updating the pinned metadata.')
        meta=compile_season(src,year,dest,GAMES[year]-len(ABSENT.get(year,())))
        meta.update(asset=asset,compilerSHA256=digest(Path(__file__)))
        index.write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
        print(year,'retained',meta['retained'],'plays from',meta['games'],'games',flush=True)
        return meta

def publish(root,metas):
    metas=sorted(metas,key=lambda m:m['season'])
    rows=[r for m in metas for r in m['cells']]
    summary=dict(schema=1,level='NFL',seasons=[m['season'] for m in metas],
        totalPlays=sum(m['retained'] for m in metas),totalGames=sum(m['games'] for m in metas),
        source=PBP,license=LICENSE,credit='nflverse contributors via nflfastR. Filtered, regrouped and aggregated by Coach Core.',
        rows=rows)
    data=root/'tendencies.json'
    data.write_text(json.dumps(summary,separators=(',',':'))+'\n',encoding='utf8')
    manifest=dict(**{k:v for k,v in summary.items() if k!='rows'},
        absentGames=sorted(game for y in summary['seasons'] for game in ABSENT.get(y,())),
        sourceRows=sum(m['sourceRows'] for m in metas),cells=len(rows),columns=FIELDS,
        seasonsDetail=[{k:v for k,v in m.items() if k!='cells'} for m in metas],
        tendenciesSHA256=digest(data))
    (root/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    print(f"Verified {summary['totalPlays']} plays, {summary['totalGames']} games across {len(metas)} seasons.")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    source=parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--fetch',action='store_true',help='Download the public yearly data files with curl')
    source.add_argument('--input',type=Path,help='Local folder of original .csv.gz assets')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--start',type=int,default=1999)
    parser.add_argument('--end',type=int,default=2025)
    parser.add_argument('--workers',type=int,default=3,choices=range(1,7))
    args=parser.parse_args()
    if args.start>args.end or args.start not in GAMES or args.end not in GAMES:
        parser.error('Choose completed seasons from 1999 through 2025.')
    assets={int(a['name'][13:17]):a for a in json.loads(RELEASE.read_text('utf8'))['assets']}
    args.out.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        manifests=list(executor.map(lambda year:run_season(assets[year],args.out,args.fetch,args.input),
                                    range(args.end,args.start-1,-1)))
    publish(args.out,manifests)

if __name__=='__main__':
    main()
