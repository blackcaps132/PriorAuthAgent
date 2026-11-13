import os
import sys

# Prevent tqdm progress bars from crashing background tasks on Windows (OSError Errno 22)
os.environ["TQDM_DISABLE"] = "1"
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"

for stream in (sys.stdout, sys.stderr):
    if stream is not None:
        try:
            orig_flush = stream.flush
            def _make_safe_flush(fl):
                def safe_flush():
                    try:
                        fl()
                    except OSError:
                        pass
                return safe_flush
            stream.flush = _make_safe_flush(orig_flush)
        except Exception:
            pass

import uvicorn

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8001, reload=False)

