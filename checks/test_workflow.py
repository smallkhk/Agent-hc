import unittest

from workflow import CheckRun, STEPS


class WorkflowTests(unittest.TestCase):
    def ready(self):
        run = CheckRun()
        run.grant_consent()
        return run

    def test_order_retry_and_retry_cap(self):
        run = self.ready()
        self.assertTrue(run.begin(0, True)["capture"])
        run.finish("retry", {}, "low")
        self.assertTrue(run.begin(0, True)["capture"])
        run.finish("retry", {}, "low")
        self.assertTrue(run.begin(0, True)["capture"])
        run.finish("retry", {}, "low")
        self.assertEqual(run.steps[-1]["status"], "incomplete")
        self.assertEqual(run.status, "skipped")
        self.assertFalse(run.capture)
        self.assertTrue(run.begin(1, True)["capture"] is False)  # About is device-local.

    def test_local_only_fields_reject_identifiers(self):
        run = self.ready()
        run.begin(0, True)
        run.finish("complete", {}, "high")
        run.begin(1, True)
        with self.assertRaises(ValueError):
            run.finish("needs_review", {"comparison": "match", "uid": "raw"}, "high")
        run.finish("needs_review", {"comparison": "mismatch"}, "high")
        self.assertEqual(run.steps[-1]["observation"], {"comparison": "mismatch"})

    def test_decline_withdrawal_and_review(self):
        run = self.ready()
        result = run.begin(0, False)
        self.assertTrue(result["declined"])
        self.assertFalse(run.capture)
        run.withdraw()
        with self.assertRaises(ValueError):
            run.begin(1, True)

    def test_capture_pause_for_local_comparisons(self):
        run = self.ready()
        for index in range(len(STEPS)):
            result = run.begin(index, True)
            if index in {1, 7}:
                self.assertFalse(result["capture"])
                observation = {"comparison": "unavailable"}
            else:
                observation = {}
            run.finish("complete", observation, "medium")
        run.submit()
        run.review("reviewed")
        self.assertEqual(run.status, "reviewed")


if __name__ == "__main__":
    unittest.main()
