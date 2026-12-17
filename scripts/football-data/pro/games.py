"""Validate and reproduce the local game identity cross-check. Python 3.10+."""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

from compile_pbp import GAMES

URL='https://raw.githubusercontent.com/nflverse/nfldata/a9c03a2ecd023bf53a192c736e2bb4bd86d1c905/data/games.csv'
FIELDS='game_id season game_type week gameday away_team away_score home_team home_score overtime'.split()
EXPECTED='c6f0489018792a22f08a9cbbd98a2048a9f82288baf83ef44f57cd1c45a1c9a6'

def reduce_games(text):
    rows=csv.DictReader(io.StringIO(text,newline=''))
    out=io.StringIO(newline='')
    writer=csv.DictWriter(out,fieldnames=FIELDS,lineterminator='\n',extrasaction='ignore')
    writer.writeheader()
    for row in rows:
        if int(row['season']) in GAMES and row['game_type'] in ('REG','WC','DIV','CON','SB') and all(
                row[key].isdigit() for key in ['away_score','home_score']):
            writer.writerow(row)
    return out.getvalue().encode('utf8')

def validate(data):
    if hashlib.sha256(data).hexdigest()!=EXPECTED:
        raise ValueError('Sanitized schedule differs from the pinned snapshot')
    games={}
    summary={}
    for row in csv.DictReader(io.StringIO(data.decode('utf8'))):
        year=int(row['season'])
        game_id=row['game_id']
        game=dt.date.fromisoformat(row['gameday'])
        if (game_id in games or game.year not in (year,year+1)
            or game_id!='{season}_{week:02d}_{away_team}_{home_team}'.format(**dict(row,week=int(row['week'])))
            or not re.fullmatch('[0-9]{4}_[0-9]{2}_[A-Z]{2,3}_[A-Z]{2,3}',game_id)):
            raise ValueError('Invalid game ID or date')
        games[game_id]=row
        part='regular' if row['game_type']=='REG' else 'post'
        scores=[int(row[k]) for k in ['away_score','home_score']]
        counts=summary.setdefault(year,Counter())
        counts.update({part:1,'games':1,'points':sum(scores),'overtime':int(row['overtime']),
                       'oneScore':int(abs(scores[0]-scores[1])<=8),'ties':int(scores[0]==scores[1])})
    if {s:r['games'] for s,r in summary.items()}!=GAMES:
        raise ValueError('Game coverage differs from expected calendar')
    return games,dict(schema=1,level='NFL',source=URL,license=None,
        rights='nflverse/nfldata schedule for local cross-checks only. Redistribution not established.',
        sha256=EXPECTED,totalGames=len(games),
        seasons=[dict(season=s,**r) for s,r in sorted(summary.items())])

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out',type=Path,required=True)
    source=cli.add_mutually_exclusive_group()
    source.add_argument('--fetch',action='store_true',help='Download pinned schedule with curl')
    source.add_argument('--input',type=Path,help='Local source CSV')
    args=cli.parse_args()
    dest=args.out/'games.csv'
    if args.fetch:
        raw=subprocess.check_output(['curl','-fsSL','--proto','=https','--proto-redir','=https',
            '--max-time','60','--max-filesize','5000000',URL])
        data=reduce_games(raw.decode('utf-8-sig'))
    elif args.input:
        data=reduce_games(args.input.read_text('utf-8-sig'))
    else:
        data=dest.read_bytes()
    _,totals=validate(data)
    args.out.mkdir(parents=True,exist_ok=True)
    if args.fetch or args.input:
        dest.write_bytes(data)
    (args.out/'game-totals.json').write_text(json.dumps(totals,indent=2)+'\n',encoding='utf8')
    print(f"Checked {totals['totalGames']:,} completed games over {len(totals['seasons'])} seasons.")

if __name__=='__main__':
    main()
