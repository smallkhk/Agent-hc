import asyncio
from unittest.mock import AsyncMock, Mock

import numpy as np
import pytest

from worker import config
from worker.session import SessionWatcher


@pytest.mark.parametrize("visual_shadow,text_shadow,severity", [
    ("true", None, "violation"),
    ("false", "true", "info"),
    ("false", "false", "violation"),
])
def test_keyword_review_independent_of_visual_model(monkeypatch, tmp_path, visual_shadow, text_shadow, severity):
    for key in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "WORKER_SECRET"):
        monkeypatch.setenv(key, "offline")
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("MENU_SHADOW", visual_shadow)
    monkeypatch.delenv("TEXT_SHADOW", raising=False)
    if text_shadow is not None:
        monkeypatch.setenv("TEXT_SHADOW", text_shadow)

    async def replay():
        watcher = SessionWatcher.__new__(SessionWatcher)
        watcher.cfg = config.load()
        watcher.id = 1
        watcher.text = Mock()
        watcher.text.read.return_value = ["Enable Aimbot"]
        watcher.last_text_event = {}
        watcher.client = Mock()
        watcher.client.event = AsyncMock(return_value={"id": 1})
        watcher._make_clip = AsyncMock()
        watcher._clips = set()
        watcher.smoother = Mock(corners=None)
        frame = np.zeros((480, 960, 3), np.uint8)
        quad = np.float32([[0, 0], [959, 0], [959, 479], [0, 479]])
        for _ in range(2):
            await watcher._read_text(frame, quad)
        await asyncio.gather(*watcher._clips)
        watcher.client.event.assert_awaited_once()
        event = watcher.client.event.await_args.args[0]
        assert event["severity"] == severity
        assert event["type"] == "cheat_text"
        assert "Aimbot" in event["detail"]
        assert (tmp_path / event["framePath"]).is_file()
        assert watcher._make_clip.await_count == int(severity != "info")

    asyncio.run(replay())
