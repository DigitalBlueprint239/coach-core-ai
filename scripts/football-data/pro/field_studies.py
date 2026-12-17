"""Offline study tables from the validated nflverse season extracts. Standard library only."""
import argparse
import csv
import gzip
import hashlib
import json
from collections import Counter, defaultdict, namedtuple
from pathlib import Path

# Each denominator uses the first three dimensions. The rest partition that context.
STUDIES = {
    'alignment': ('season', 'down', 'distance', 'shotgun_flag'),
    'clock_score': ('season', 'period', 'clock_window', 'offense_margin'),
    'dropback_map': ('season', 'down', 'distance', 'outcome_class', 'pass_length', 'pass_location'),
    'run_map': ('season', 'down', 'distance', 'run_location', 'run_gap'),
}
MEASURES = ('context_n', 'plays', 'share_pct', 'dropbacks', 'rushes', 'dropback_pct',
            'yards', 'yards_per_play', 'first_down_or_td', 'first_down_or_td_pct',
            'positive_epa', 'positive_epa_pct', 'sample_flag')


def clock(period, remaining):
    if period not in (1, 2, 3, 4):
        return 'OT', 'all_overtime'
    if not remaining or not 0 <= int(remaining) <= 900:
        return 'Q' + str(period), 'unknown'
    return 'Q' + str(period), 'last_120s' if int(remaining) <= 120 else 'over_120s'


def margin(score):
    if not score:
        return 'unknown'
    n = int(score)
    if n == 0:
        return 'tied'
    return ('ahead_' if n > 0 else 'behind_') + ('1_to_8' if abs(n) <= 8 else '9_plus')


def pass_class(row):
    if row.sack == '1':
        return 'sack', 'not_applicable', 'not_applicable'
    if row.qb_scramble == '1':
        return 'scramble', 'not_applicable', 'not_applicable'
    category = 'attempt' if row.pass_attempt == '1' else 'other_or_unknown'
    return category, row.pass_length or 'unknown', row.pass_location or 'unknown'


def pct(n, d):
    return f'{100 * n / d:.2f}'


def summarize(root, output):
    manifest = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
    if manifest['level'] != 'NFL' or manifest['seasons'] != sorted(set(manifest['seasons'])):
        raise ValueError('Invalid NFL manifest')
    if [s['season'] for s in manifest['seasonsDetail']] != manifest['seasons']:
        raise ValueError('Season list mismatch')
    Record = namedtuple('Record', manifest['columns'])
    totals = {name: Counter() for name in STUDIES}
    tables = {name: defaultdict(lambda: [0, 0, 0, 0, 0]) for name in STUDIES}

    def add(name, key, passed, yards, converted, positive):
        totals[name][key[:3]] += 1
        cell = tables[name][key]
        cell[0] += 1
        cell[1] += passed
        cell[2] += yards
        cell[3] += converted
        cell[4] += positive

    for item in manifest['seasonsDetail']:
        year = item['season']
        path = root / f'plays_{year}.csv.gz'
        if hashlib.sha256(path.read_bytes()).hexdigest() != item['cleanSHA256']:
            raise ValueError(f'Extract digest mismatch in {year}')
        count = 0
        with gzip.open(path, 'rt', encoding='utf8', newline='') as src:
            rows = csv.reader(src)
            if next(rows) != manifest['columns']:
                raise ValueError(f'Header mismatch in {year}')
            for raw in rows:
                r = Record(*raw)
                if int(r.season) != year or r.call not in ('pass', 'rush'):
                    raise ValueError(f'Unexpected season or call in {year}')
                count += 1
                n = int(r.ydstogo)
                distance = '01_to_02' if n <= 2 else '03_to_05' if n <= 5 else '06_to_10' if n <= 10 else '11_plus'
                context = year, int(r.down), distance
                flag = {'1': 'flagged', '0': 'unflagged'}.get(r.shotgun, 'unknown')
                values = r.call == 'pass', int(r.yards_gained), int(r.conversion), int(r.success)
                add('alignment', (*context, flag), *values)
                timing = clock(int(r.qtr), r.quarter_seconds_remaining)
                add('clock_score', (year, *timing, margin(r.score_differential)), *values)
                if r.call == 'pass':
                    add('dropback_map', (*context, *pass_class(r)), *values)
                else:
                    add('run_map', (*context, r.run_location or 'unknown', r.run_gap or 'unknown'), *values)
        if count != item['retained']:
            raise ValueError(f'Expected {item["retained"]} plays in {year}, observed {count}')

    if totals['dropback_map'] + totals['run_map'] != totals['alignment']:
        raise ValueError('Run and dropback partitions do not reproduce every down and distance')
    expected = {item['season']: item['retained'] for item in manifest['seasonsDetail']}
    if sum(expected.values()) != manifest['totalPlays']:
        raise ValueError('Manifest play count mismatch')
    for name in ('alignment', 'clock_score'):
        observed = Counter()
        for key, count in totals[name].items():
            observed[key[0]] += count
        if observed != expected:
            raise ValueError(f'{name} season totals mismatch')
    # The same snap appears once in each full table and once in one map.
    # Reconcile counts and outcome numerators before writing any exports.
    for i, metric in enumerate(('plays', 'dropbacks', 'yards', 'conversions', 'positive_epa')):
        sums = {name: sum(cell[i] for cell in cells.values()) for name, cells in tables.items()}
        if not sums['alignment'] == sums['clock_score'] == sums['dropback_map'] + sums['run_map']:
            raise ValueError(f'Failed numerator check for {metric}')

    output.mkdir(exist_ok=True, parents=True)
    for name, columns in STUDIES.items():
        check = Counter()
        with (output / f'{name}.csv').open('w', encoding='utf8', newline='') as dst:
            writer = csv.writer(dst, lineterminator='\n')
            writer.writerow((*columns, *MEASURES))
            for key, (n, passed, yards, converted, positive) in sorted(tables[name].items()):
                den = totals[name][key[:3]]
                check[key[:3]] += n
                writer.writerow((*key, den, n, pct(n, den), passed, n - passed, pct(passed, n),
                                 yards, f'{yards / n:.2f}', converted, pct(converted, n),
                                 positive, pct(positive, n), 'below_30' if n < 30 else '30_plus'))
        if check != totals[name]:
            raise ValueError(f'{name} context mismatch')
        print(f'{name} | {len(tables[name]):,} rows | {sum(check.values()):,} plays')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Folder containing manifest.json and plays_*.csv.gz')
    parser.add_argument('destination', type=Path, help='Directory for the four derived CSV files')
    args = parser.parse_args()
    summarize(args.source, args.destination)
