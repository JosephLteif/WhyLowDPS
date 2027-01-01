"""WhyLowDps simulation worker for a user's own Modal account.

Deploy with `modal deploy whylowdps_modal.py`. Set WHYLOWDPS_SIMC_REV to build another SimC revision.

The app sends batches over HTTPS:
  POST   /batches       start a batch, returns {"call_id": ...}
  GET    /batches/{id}  {"status": "pending" | "done" | "failed" | "lost", ...}
  DELETE /batches/{id}  stop a batch
  GET    /version       protocol and SimC revision

Every route needs a Modal proxy token, which Modal checks before a request gets here.
"""

import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path

import modal

PROTOCOL = 1
SIMC_REV = os.environ.get("WHYLOWDPS_SIMC_REV", "75d9aed5cea43212684dc3a05ee7f008ae2c40b7")
SIMC = "/opt/simc/build/simc"

# Cores and containers must match `Speed` in backend/core/src/modal_offload/budget.rs.
SPEEDS = {"standard": (16, 4), "fast": (32, 8)}
# Modal stops a batch here even when WhyLowDps is gone.
MAX_BATCH_SECONDS = 900
# Modal bills idle containers. Its default of 60 seconds was a large part of the benchmark cost.
IDLE_SECONDS = 5

# SimC settings such as `iterations=1000`. Anything else could write files or read others.
OPTION = re.compile(r"[a-z_.]+=[A-Za-z0-9_.,]*")
FILE_OPTIONS = {"input", "output", "html", "json", "json2", "json3", "xml", "log", "path"}
# The app looks for these notes to explain skipped items and options.
NOTES = ("unable to download item id=", "Unknown option '")


def check_options(options):
    for option in options:
        if not OPTION.fullmatch(option) or option.split("=")[0] in FILE_OPTIONS:
            raise ValueError(f"Option is not allowed: {option}")


def slim(report):
    """Keep what ranking needs. A full report is over 600 KB."""
    sim = report["sim"]
    return {
        "git_revision": report.get("git_revision"),
        "sim": {
            "players": [
                {
                    "name": player.get("name"),
                    "collected_data": {"dps": player.get("collected_data", {}).get("dps")},
                }
                for player in sim.get("players", [])[:1]
            ],
            "statistics": {"raid_dps": sim.get("statistics", {}).get("raid_dps")},
            "profilesets": sim.get("profilesets"),
        },
    }


def run_batch(batch, simc=SIMC):
    """Run SimC once. SimC errors are part of the result, so Modal does not run them again."""
    started = time.monotonic()

    def result(**fields):
        return {"elapsed_seconds": time.monotonic() - started, **fields}

    check_options(batch["options"])
    timeout = min(max(int(batch["timeout_seconds"]), 1), MAX_BATCH_SECONDS)
    command = [simc] if isinstance(simc, str) else list(simc)
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root / "input.simc").write_text(batch["input"], encoding="utf-8")
        try:
            process = subprocess.run(
                [*command, "input.simc", "json2=output.json", *batch["options"]],
                cwd=root,
                capture_output=True,
                text=True,
                errors="replace",
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            return result(error=f"SimC did not finish within {timeout} seconds")
        lines = (process.stdout + "\n" + process.stderr).splitlines()
        notes = [line for line in lines if any(note in line for note in NOTES)][:200]
        if process.returncode != 0:
            message = (process.stderr.strip() or process.stdout.strip())[-4000:]
            return result(
                error=message or f"SimC stopped with code {process.returncode}",
                exit_code=process.returncode,
                notes=notes,
            )
        try:
            report = json.loads((root / "output.json").read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            return result(error=f"SimC wrote no readable report: {error}", notes=notes)
    return result(report=report if batch.get("full_report") else slim(report), notes=notes)


app = modal.App("whylowdps-sim")
calls = modal.Dict.from_name("whylowdps-sim-calls", create_if_missing=True)

simc_image = (
    modal.Image.from_registry("ubuntu:24.04", add_python="3.12")
    .apt_install("build-essential", "cmake", "git", "ca-certificates", "libcurl4-openssl-dev")
    .run_commands(
        "git init /opt/simc && cd /opt/simc"
        " && git remote add origin https://github.com/simulationcraft/simc.git"
        f" && git fetch --depth 1 origin {SIMC_REV} && git checkout -B midnight FETCH_HEAD",
        "cmake -S /opt/simc -B /opt/simc/build -DCMAKE_BUILD_TYPE=Release -DBUILD_GUI=OFF"
        " -DBUILD_TESTING=OFF && cmake --build /opt/simc/build --target simc -j 4",
    )
    .env({"WHYLOWDPS_SIMC_REV": SIMC_REV})
)
web_image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("fastapi[standard]>=0.115,<1")
    .env({"WHYLOWDPS_SIMC_REV": SIMC_REV})
)


def worker_settings(speed):
    cores, containers = SPEEDS[speed]
    return dict(
        image=simc_image,
        cpu=(cores, cores),
        memory=1024,
        max_containers=containers,
        timeout=MAX_BATCH_SECONDS + 60,
        scaledown_window=IDLE_SECONDS,
        retries=0,
    )


@app.function(**worker_settings("standard"))
def standard(batch):
    return run_batch(batch)


@app.function(**worker_settings("fast"))
def fast(batch):
    return run_batch(batch)


WORKERS = {"standard": standard, "fast": fast}


def start(batch, workers=WORKERS, known=calls):
    """Start a batch once. Sending it again after a lost reply returns the same call."""
    check_options(batch["options"])
    worker = workers[batch["speed"]]
    key = str(batch["key"])
    call_id = known.get(key)
    if call_id is None:
        call_id = worker.spawn(batch).object_id
        known.put(key, call_id)
    return {"call_id": call_id}


def status(call_id, find=modal.FunctionCall.from_id):
    try:
        return {"status": "done", "output": find(call_id).get(timeout=0)}
    except (modal.exception.OutputExpiredError, modal.exception.NotFoundError):
        return {"status": "lost"}
    except modal.exception.FunctionTimeoutError as error:
        return {"status": "failed", "error": str(error) or "The batch took too long"}
    except (modal.exception.TimeoutError, TimeoutError):
        return {"status": "pending"}
    except modal.exception.ConnectionError:
        raise
    except Exception as error:
        return {"status": "failed", "error": f"{type(error).__name__}: {error}"[:2000]}


def cancel(call_id):
    try:
        modal.FunctionCall.from_id(call_id).cancel(terminate_containers=True)
    except modal.exception.NotFoundError:
        pass


def routes(start=start, status=status, cancel=cancel):
    from fastapi import Body, FastAPI, HTTPException

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    # Plain functions, so FastAPI runs the blocking Modal calls in threads.
    @web.get("/version")
    def version():
        return {"protocol": PROTOCOL, "simc_revision": SIMC_REV}

    @web.post("/batches")
    def post_batch(batch: dict = Body(...)):
        try:
            return start(batch)
        except (KeyError, TypeError, ValueError) as error:
            raise HTTPException(422, str(error)) from error
        except modal.exception.Error as error:
            # Such as a spending limit. The app reads the reason.
            raise HTTPException(503, f"{type(error).__name__}: {error}"[:300]) from error

    @web.get("/batches/{call_id}")
    def get_batch(call_id: str):
        return status(call_id)

    @web.delete("/batches/{call_id}")
    def delete_batch(call_id: str):
        cancel(call_id)
        return {"status": "cancelled"}

    return web


@app.function(image=web_image, cpu=0.125, memory=256, max_containers=1, scaledown_window=30)
@modal.concurrent(max_inputs=50)
@modal.asgi_app(requires_proxy_auth=True)
def api():
    return routes()
