"""Run with `python -m unittest` in this folder. Needs the `modal` package, but no Modal account."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import modal

import whylowdps_modal as worker

FULL = "75d9aed5cea43212684dc3a05ee7f008ae2c40b7"
REPORT = {
    "git_revision": "75d9aed",
    "sim": {
        "players": [
            {"name": "A", "buffs": [1], "collected_data": {"dps": {"mean": 10.0}, "hps": {}}}
        ],
        "statistics": {"raid_dps": {"mean": 11.0}, "other": 1},
        "profilesets": {"metric": "Damage per Second", "results": [{"name": "Combo 1", "mean": 12.0}]},
    },
}


class RunBatch(unittest.TestCase):
    def run_script(self, body, **batch):
        with tempfile.TemporaryDirectory() as folder:
            script = Path(folder) / "simc.py"
            script.write_text("import json, sys, time\n" + body, encoding="utf-8")
            request = {"input": "x", "options": ["threads=1"], "timeout_seconds": 20, **batch}
            return worker.run_batch(request, simc=[sys.executable, str(script)])

    def test_returns_a_slim_report_and_the_notes(self):
        body = (
            "assert sys.argv[1:] == ['input.simc', 'json2=output.json', 'threads=1']\n"
            "print(\"Unknown option 'x' ignoring\"); print('other')\n"
            f"open('output.json', 'w').write({json.dumps(json.dumps(REPORT))})\n"
        )
        output = self.run_script(body)
        self.assertEqual(output["notes"], ["Unknown option 'x' ignoring"])
        self.assertNotIn("buffs", output["report"]["sim"]["players"][0])
        self.assertEqual(output["report"]["sim"]["profilesets"], REPORT["sim"]["profilesets"])
        self.assertEqual(self.run_script(body, full_report=True)["report"], REPORT)

    def test_simc_errors_and_timeouts_are_results(self):
        failed = self.run_script("sys.stderr.write('Error: bad item'); sys.exit(3)")
        self.assertEqual((failed["error"], failed["exit_code"]), ("Error: bad item", 3))
        slow = self.run_script("time.sleep(10)", timeout_seconds=1)
        self.assertIn("within 1 seconds", slow["error"])
        self.assertIn("no readable report", self.run_script("pass")["error"])

    def test_options_cannot_touch_files(self):
        for option in ["html=x", "json2=x", "input=x", "a=/etc/passwd", "file.simc", "-x"]:
            with self.assertRaises(ValueError, msg=option):
                worker.check_options([option])
        worker.check_options(["temporary_enchant=", "scale_only=crit,haste", "override.skyfury=1"])


class Calls(unittest.TestCase):
    def test_the_same_batch_starts_once(self):
        started = []

        def spawn(batch):
            started.append(batch)
            return SimpleNamespace(object_id=f"fc-{len(started)}")

        known = {}
        store = SimpleNamespace(get=known.get, put=known.__setitem__)
        batch = {"key": "job/0/1", "speed": "fast", "revision": FULL, "options": []}
        workers = {"fast": SimpleNamespace(spawn=spawn)}
        self.assertEqual(worker.start(batch, workers, store), {"call_id": "fc-1"})
        self.assertEqual(worker.start(batch, workers, store), {"call_id": "fc-1"})
        self.assertEqual(len(started), 1)

    def test_status_tells_waiting_from_failing(self):
        def check(outcome):
            def get(timeout):
                if isinstance(outcome, Exception):
                    raise outcome
                return outcome

            return worker.status("fc-1", lambda _: SimpleNamespace(get=get))["status"]

        errors = modal.exception
        self.assertEqual(check({"report": {}}), "done")
        self.assertEqual(check(errors.TimeoutError()), "pending")
        self.assertEqual(check(TimeoutError()), "pending")
        self.assertEqual(check(errors.OutputExpiredError()), "lost")
        self.assertEqual(check(errors.FunctionTimeoutError()), "failed")
        self.assertEqual(check(RuntimeError("x")), "failed")


class Routes(unittest.TestCase):
    def test_says_why_modal_refused_a_batch(self):
        from fastapi.testclient import TestClient

        def start(batch):
            raise modal.exception.ResourceExhaustedError("Workspace exceeded its spend limit")

        answer = TestClient(worker.routes(start=start)).post("/batches", json={})
        self.assertEqual(answer.status_code, 503)
        self.assertIn("spend limit", answer.text)

    def test_reports_the_versions_and_refuses_odd_names(self):
        from fastapi.testclient import TestClient

        web = TestClient(worker.routes(installed=lambda: [FULL], prepare=worker.prepare))
        self.assertEqual(
            web.get("/version").json(), {"protocol": worker.PROTOCOL, "simc_revisions": [FULL]}
        )
        self.assertEqual(web.post("/simc/master").status_code, 422)
        self.assertEqual(web.post("/simc/..%2F..%2Fetc").status_code, 404)


class Versions(unittest.TestCase):
    def test_lists_finished_versions_newest_first(self):
        files = [
            SimpleNamespace(path=path, mtime=mtime)
            for path, mtime in [("a" * 40, 1), ("b" * 40, 3), ("c" * 40 + ".part", 9), ("x", 8)]
        ]
        volume = SimpleNamespace(listdir=lambda _: files)
        self.assertEqual(worker.installed(volume), ["b" * 40, "a" * 40])

    def test_builds_a_missing_version_once(self):
        ready, known, started = [], {}, []
        call = {"status": "pending"}

        def spawn(revision):
            started.append(revision)
            return SimpleNamespace(object_id="fc-1")

        def prepare():
            return worker.prepare(
                "75d9aed",
                build=SimpleNamespace(spawn=spawn),
                installed=lambda: ready,
                status=lambda _: call,
                known=SimpleNamespace(get=known.get, put=known.__setitem__),
            )

        self.assertEqual(prepare(), {"status": "building"})
        self.assertEqual(prepare(), {"status": "building"})
        call.update(status="failed", error="no such commit")
        self.assertEqual(prepare(), {"status": "failed", "error": "no such commit"})
        self.assertEqual(started, ["75d9aed"])
        call.update(status="done", output={"revision": FULL, "seconds": 200})
        ready.append(FULL)
        self.assertEqual(prepare(), {"status": "ready", "revision": FULL, "seconds": 200})
        known.clear()
        self.assertEqual(prepare(), {"status": "ready", "revision": FULL})
        self.assertEqual(len(started), 1)


if __name__ == "__main__":
    unittest.main()
