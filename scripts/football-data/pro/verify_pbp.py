"""Recompute every exported tendency from the sanitized extracts."""
import argparse
import csv
import gzip
import hashlib
import json
import math
from collections import Counter
from pathlib import Path
import games

# nflverse PBP uses franchise abbreviations across stadium moves.
# Only map the historical schedule codes when checking a game's team pair.
def franchise(team):
    return {'OAK':'LV', 'STL':'LA', 'SD':'LAC'}.get(team,team)

def check(ok,message):
    if not ok:
        raise ValueError(message)

def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verify(root):
    manifest=json.loads((root/'manifest.json').read_text('utf8'))
    source=json.loads(Path(__file__).with_name('release.json').read_text('utf8'))
    pins={a['name']:a for a in source['assets']}
    tendencies=root/'tendencies.json'
    data=json.loads(tendencies.read_text('utf8'))
    check(sha256(tendencies)==manifest['tendenciesSHA256'],'Tendency digest mismatch')
    check(data['schema']==1 and data['level']=='NFL','Invalid schema or level')
    check(all(data[k]==manifest[k] for k in data if k!='rows'),'Summary mismatch')
    check(data['seasons']==sorted(set(data['seasons'])) and len(data['seasons'])>0,'Invalid seasons')
    check(data['seasons']==[r['season'] for r in manifest['seasonsDetail']],'Missing seasons')
    check(len(data['rows'])==manifest['cells'],'Missing cells')
    schedule,_=games.validate((root/'games.csv').read_bytes())
    valid_fields=set(('season game_id play_id season_type week posteam defteam qtr down ydstogo '
        'yardline_100 call yards_gained epa success conversion qb_scramble sack '
        'rush_touchdown pass_touchdown goal_to_go shotgun no_huddle complete_pass pass_attempt '
        'interception fumble_lost air_yards yards_after_catch score_differential quarter_seconds_remaining '
        'half_seconds_remaining game_seconds_remaining drive wp wpa xpass '
        'pass_location pass_length run_location run_gap').split())
    check(set(manifest['columns'])==valid_fields and len(valid_fields)==len(manifest['columns']),'Unexpected schema')
    stats=Counter()
    repacked={}
    report=[]
    absent={'1999_01_BAL_STL','2000_03_SD_KC','2000_06_BUF_MIA'}
    gaps=[]
    exclusions=Counter()
    for entry in manifest['seasonsDetail']:
        year=entry['season']
        expected={k for k,v in schedule.items() if int(v['season'])==year}
        pin=pins[f'play_by_play_{year}.csv.gz']
        # The 1999 asset was published without a GitHub digest. This local pin
        # records the first observed file and cannot authenticate the publisher.
        expected_hash=pin.get('sha256') or ({1999:'0875bf329eb09496ae948d0261eed6a4e5be2e11844b2656e1625242846d083d'}).get(year)
        check(entry['asset']==pin and entry['sourceBytes']==pin['bytes']
              and entry['sourceSHA256']==expected_hash,f'Unmatched source {year}')
        path=root/f'plays_{year}.csv.gz'
        check(sha256(path)==entry['cleanSHA256'] and path.stat().st_size==entry['cleanBytes'],f'Extract digest mismatch {year}')
        observed=set()
        keys=set()
        with gzip.open(path,'rt',encoding='utf8',newline='') as src:
            rows=csv.DictReader(src)
            check(rows.fieldnames==manifest['columns'],f'Invalid extract header {year}')
            for r in rows:
                g=r['game_id']
                check(g in expected and int(r['season'])==year,'Game outside season')
                game=schedule[g]
                observed.add(g)
                key=(g,int(r['play_id']))
                check(key not in keys,'Duplicate play')
                keys.add(key)
                check(int(r['week'])==int(game['week']),'Week mismatch')
                check(r['season_type']==('REG' if game['game_type']=='REG' else 'POST'),'Game type mismatch')
                check({r['posteam'],r['defteam']}=={franchise(game['home_team']),franchise(game['away_team'])},f'Team mismatch in {g}')
                down,yds,field=int(r['down']),int(r['ydstogo']),int(r['yardline_100'])
                check(1<=down<=4 and 1<=yds<=99 and 1<=field<=99,'Invalid situation')
                check(r['call'] in ('pass','rush'),'Invalid call')
                for flag in ('success','conversion','sack','qb_scramble'):
                    check(r[flag] in ('0','1'),'Invalid flag for '+flag)
                check(r['call']=='pass' or r['sack']==r['qb_scramble']=='0','Sack or scramble counted as rush')
                check(math.isfinite(float(r['epa'])) and int(r['success'])==int(float(r['epa'])>0),f'EPA disagreement in {key}')
                d='11+' if yds>=11 else '6-10' if yds>=6 else '3-5' if yds>=3 else '1-2'
                z='red-zone' if field<=20 else 'plus' if field<=49 else 'midfield' if field<=79 else 'own-20'
                bucket=repacked.setdefault((year,down,d,z),dict.fromkeys(
                    'pass rush passSuccess rushSuccess passConversions rushConversions passYards rushYards sacks'.split(),0))
                call=r['call']
                bucket[call]+=1
                bucket[call+'Success']+=int(r['success'])
                bucket[call+'Conversions']+=int(r['conversion'])
                bucket[call+'Yards']+=int(r['yards_gained'])
                bucket['sacks']+=int(r['sack'])
                stats['scrambles']+=int(r['qb_scramble'])
        check(expected-observed==expected & absent and len(observed)==entry['games'],f'Unexpected game gap for {year}')
        gaps.extend(sorted(expected-observed))
        check(len(keys)==entry['retained'] and len(keys)+sum(entry['excluded'].values())==entry['sourceRows'],
              f'Season totals out of balance for {year}')
        stats.update(dict(games=len(observed),plays=len(keys),sourceRows=entry['sourceRows']))
        exclusions.update(entry['excluded'])
        report.append(dict(season=year,plays=len(keys),games=len(observed)))
    rebuilt=[dict(season=y,down=d,distance=b,zone=z,**v) for (y,d,b,z),v in sorted(repacked.items())]
    check(gaps==manifest['absentGames'],'Game gap list mismatch')
    check(rebuilt==data['rows'],'Tendencies failed independent replay')
    check(stats['plays']==data['totalPlays'] and stats['games']==data['totalGames'] and stats['sourceRows']==manifest['sourceRows'],'Totals mismatch')
    for cell in repacked.values():
        stats.update(cell)
    result=dict(schema=1,level='NFL',verified=True,manifestSHA256=sha256(root/'manifest.json'),
        scheduleSHA256=games.EXPECTED,absentGames=gaps,totals=dict(stats),exclusions=dict(exclusions),cells=len(rebuilt),seasons=report)
    (root/'verified.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print(json.dumps(result['totals']))
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    verify(parser.parse_args().out)
