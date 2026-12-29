import unittest
from reviewer import Budget, FALLBACK


class ReviewerTests(unittest.TestCase):
    def test_closed_default(self):
        self.assertIsNone(Budget().reserve(3,'a',0))

    def test_mock_provider(self):
        flags = dict(enabled=True, active=True, consent=True, anonymous=True,
                     ambiguous=True, verified_free_only=True, quota=True)
        budget = Budget()
        for step in (1,2,5,6,8,11,12,13):
            self.assertIsNone(budget.reserve(step,'private',0,**flags))
        self.assertTrue(budget.reserve(3,'a',0,**flags))
        self.assertIsNone(budget.reserve(3,'a',31,**flags))
        self.assertIsNone(budget.reserve(4,'b',29,**flags))
        self.assertTrue(budget.reserve(4,'b',30,**flags))
        self.assertTrue(budget.reserve(7,'c',60,**flags))
        self.assertIsNone(budget.reserve(9,'d',90,**flags))
        self.assertTrue(budget.parse(3,dict(evidence='day',uncertain=False,review_needed=False))['review_needed'])
        self.assertEqual(budget.parse(3,{'unexpected':'result'}), FALLBACK)
        self.assertTrue(budget.stopped)
