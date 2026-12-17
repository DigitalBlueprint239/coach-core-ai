from unittest import TestCase
import compile_boxes as box

class BoxTests(TestCase):
    example=dict(thirdDownEff='2-7',fourthDownEff='0-0',completionAttempts='9/15',
                 rushingAttempts='32',firstDowns='10',totalYards='241')

    def test_counted_once(self):
        self.assertEqual(box.parse(self.example),dict(third=2,thirdAttempts=7,fourth=0,
            fourthAttempts=0,complete=9,passes=15,rush=32,first=10,yards=241))

    def test_rejects_invalid_or_unreported(self):
        for override in [dict(thirdDownEff='5-4'),dict(completionAttempts=''),
                         dict(rushingAttempts='-1'),dict(completionAttempts='0/0',rushingAttempts='0')]:
            with self.subTest(override=override), self.assertRaises(ValueError):
                box.parse(self.example | override)

    def test_all_source_years_pinned(self):
        self.assertEqual(set(map(int,box.PINS)),set(range(2004,2026)))
        for pin in box.PINS.values():
            self.assertRegex(pin['sha256'],r'^[0-9a-f]{64}$')
