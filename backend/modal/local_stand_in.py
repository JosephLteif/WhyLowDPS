"""Serves the worker's HTTP API from this PC, to test the app without Modal.

    python local_stand_in.py C:/path/to/simc.exe --port 8790

It runs one batch at a time, with as many threads as the PC has. Needs modal, fastapi and uvicorn.
"""

import argparse
import hashlib
import os
from concurrent.futures import ThreadPoolExecutor

import uvicorn

import whylowdps_modal as worker

parser = argparse.ArgumentParser()
parser.add_argument("simc")
parser.add_argument("--port", type=int, default=8790)
arguments = parser.parse_args()

pool = ThreadPoolExecutor(max_workers=1)
calls = {}


def run(batch):
    options = [
        f"threads={os.cpu_count()}" if option.startswith("threads=") else option
        for option in batch["options"]
    ]
    return worker.run_batch({**batch, "options": options}, simc=arguments.simc)


def start(batch):
    worker.check_options(batch["options"])
    call_id = "local-" + hashlib.sha256(batch["key"].encode()).hexdigest()[:16]
    if call_id not in calls:
        calls[call_id] = pool.submit(run, batch)
        print("started", batch["key"], flush=True)
    return {"call_id": call_id}


def status(call_id):
    call = calls.get(call_id)
    if call is None or call.cancelled():
        return {"status": "lost"}
    if not call.done():
        return {"status": "pending"}
    if call.exception():
        return {"status": "failed", "error": str(call.exception())}
    return {"status": "done", "output": call.result()}


def cancel(call_id):
    if call_id in calls:
        calls[call_id].cancel()


uvicorn.run(
    worker.routes(start, status, cancel), host="127.0.0.1", port=arguments.port, log_level="warning"
)
