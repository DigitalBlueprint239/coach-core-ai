"""Run with python -m unittest discover -s scripts/football-data/pro -v."""
import csv
import gzip
import json
import tempfile
import unittest
from pathlib import Path

import compile_pbp as c

class PlayTests(unittest.TestCase):
    def setUp(self):
        self.example = dict(season='2025', game_id='2025_01_AAA_BBB', play_id='42',
            season_type='REG', week='1', posteam='AAA', defteam='BBB', qtr='1', down='3',
            ydstogo='5', yardline_100='20', yards_gained='7', play_type='run',
            qb_dropback='0', qb_scramble='0', sack='0', qb_kneel='0', qb_spike='0', two_point_attempt='0',
            penalty='0', first_down='1', rush_touchdown='0', pass_touchdown='0', success='1',
            epa='0.01', desc='Do not copy', rusher_player_name='Do not copy')
    def parse(self, **update):
        return c.parse(dict(self.example, **update), 2025)
    def test_sacks_and_scrambles_are_dropbacks(self):
        for sample in [self.parse(sack='1', play_type='pass'),self.parse(qb_scramble='1'),self.parse(qb_dropback='1')]:
            self.assertEqual(sample['call'],'pass')
        self.assertEqual(self.parse()['call'],'rush')
    def test_buckets_are_exclusive(self):
        self.assertEqual([c.distance(n) for n in (1,2,3,5,6,10,11,79)],['1-2','1-2','3-5','3-5','6-10','6-10','11+','11+'])
        self.assertEqual([c.zone(n) for n in (1,20,21,49,50,79,80,99)],['red-zone','red-zone','plus','plus','midfield','midfield','own-20','own-20'])
    def test_presence_and_exclusions(self):
        for replacement in [dict(play_type='no_play'),dict(qb_spike='1'),dict(qb_kneel='1'),dict(two_point_attempt='1'),dict(penalty='1'),dict(down='NA'),dict(ydstogo='0'),dict(yardline_100='100'),dict(epa='NA'),dict(epa='NaN'),dict(yards_gained=''),dict(week='9.5')]:
            self.assertIsInstance(self.parse(**replacement),str)
    def test_possession_outcome_not_inferred_from_yards(self):
        self.assertEqual(self.parse(epa='0',success='0')['success'],0)
        self.assertEqual(self.parse(first_down='0')['conversion'],0)
        self.assertEqual(self.parse(first_down='0',rush_touchdown='1')['conversion'],1)
    def test_inconsistent_or_ambiguous_flags(self):
        self.assertEqual(self.parse(epa='-1',success='1'),'epa_indicator_mismatch')
        self.assertIsInstance(self.parse(sack='NA'),str)
        self.assertIsInstance(self.parse(success='2'),str)
    def test_cancelled_game(self):
        row = dict(self.example, season='2022',game_id='2022_17_BUF_CIN',week='17',
                   posteam='BUF',defteam='CIN')
        self.assertEqual(c.parse(row,2022),'cancelled')
    def test_cast_and_redaction(self):
        self.assertIsInstance(self.parse(posteam='sensitive'),str)
        self.assertIsInstance(self.parse(game_id='unexpected'),str)
        row = self.parse(pass_location='Unexpected free text',run_location='left')
        self.assertEqual(row['run_location'],'left')
        self.assertNotIn('copy',json.dumps(row))
        self.assertNotIn('Unexpected',json.dumps(row))
    def test_malformed_season(self):
        with self.assertRaises(ValueError):
            self.parse(season='2024')
    def test_compressed_pipeline_and_balance(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            entries = [self.example,dict(self.example,play_id='43',play_type='pass',sack='1',first_down='0',yards_gained='-8',epa='-1.23',success='0'),dict(self.example,play_id='45',penalty='1')]
            src = root/'small.csv.gz'
            def write(rows):
                with gzip.open(src,'wt',newline='',encoding='utf8') as f:
                    w=csv.DictWriter(f,fieldnames=list(self.example))
                    w.writeheader()
                    w.writerows(rows)
            write(entries)
            result = c.compile_season(src,2025,root/'clean.csv.gz',expected_games=1)
            self.assertEqual((result['retained'],result['sourceRows'],sum(result['excluded'].values())),(2,3,1))
            with gzip.open(root/'clean.csv.gz','rt') as clean:
                self.assertNotIn('copy',clean.read())
            row = result['cells'][0]
            self.assertEqual((row['pass'],row['rush'],row['passYards'],row['rushSuccess'],row['sacks']),(1,1,-8,1,1))
            self.assertEqual((row['passConversions'],row['rushConversions']),(0,1))
            with self.assertRaises(ValueError):
                c.compile_season(src,2025,root/'clean.csv.gz',expected_games=2)
            write([self.example]*2)
            with self.assertRaises(ValueError):
                c.compile_season(src,2025,root/'clean.csv.gz',expected_games=1)

if __name__ == '__main__':
    unittest.main()
