"""Link faults, slow browsers, damaged files and overlapping work, driven without a web server."""

import asyncio
import dataclasses
import socket
import time

import numpy as np
import pytest

from server import app as server_app
from server import protocol
from server.__main__ import require_free_port
from server.app import Hub, ServerOptions, _Client
from server.processing import BatConfig, process_swing
from server.simulator import SwingParams, synthesize_swing
from server.storage import Settings, SettingsStore, SwingStore

RAW = synthesize_swing(SwingParams(), np.random.default_rng(1)).raw
BLOB = protocol.build_blob(RAW)
RESULT = process_swing(RAW, BatConfig())


class FakeSensor:
    """The far end of the link: holds its latest swing and sends it again when asked."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.up = False
        self.answers = True
        self.count = 0
        self.packets: list[bytes] = []
        self.resends = 0
        hub.link = self

    async def send_command(self, data: bytes) -> None:
        if not self.up:
            raise RuntimeError("sensor is not connected")
        if data == protocol.command_resend():
            self.resends += 1
            if self.answers:
                self.send(self.packets)

    def send(self, packets: list[bytes]) -> None:
        for packet in packets:
            self.hub.on_swing_packet(packet)

    def connect(self) -> None:
        self.up = True
        self.hub.on_status({"state": "connected"})
        self.live()

    def disconnect(self) -> None:
        self.up = False
        self.hub.on_status({"state": "disconnected"})

    def live(self) -> None:
        self.hub.on_live(
            protocol.build_live(
                state=0, flags=0, seq=0, q=(1, 0, 0, 0), gyro_dps=0, accel_g=1, sample_rate_hz=960, swing_count=self.count
            )
        )

    def swing(self) -> list[bytes]:
        """Records a swing and returns its packets, which the caller sends or loses."""
        self.count += 1
        blob = protocol.build_blob(dataclasses.replace(RAW, swing_id=self.count))
        self.packets = protocol.chunk_blob(blob, self.count, 240)
        if self.up:
            self.live()
        return self.packets


@pytest.fixture()
def run(tmp_path, monkeypatch):
    """Runs scenario(hub, sensor, events) with the transfer watchdog sped up."""
    monkeypatch.setattr(server_app, "TRANSFER_STALL_S", 0.05)
    monkeypatch.setattr(server_app, "WATCH_INTERVAL_S", 0.01)

    def runner(scenario):
        async def main():
            hub = Hub(ServerOptions(data_dir=tmp_path, web_dir=tmp_path / "no-dashboard"))
            events: list[dict] = []
            hub.broadcast = lambda message, droppable=False: events.append(message)
            watcher = asyncio.create_task(hub.watch_transfers())
            try:
                return await scenario(hub, FakeSensor(hub), events)
            finally:
                watcher.cancel()

        return asyncio.run(main())

    return runner


def _received(hub: Hub) -> list[int]:
    return sorted(s["device_swing_id"] for s in hub.swings.list())


def _errors(events: list[dict]) -> list[str]:
    return [e["error"] for e in events if e["type"] == "swing_error"]


def test_swing_cut_off_by_a_dropped_link_is_fetched_after_reconnecting(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.send(sensor.swing()[:40])
        sensor.disconnect()
        await asyncio.sleep(0.2)
        assert _received(hub) == [] and not _errors(events)
        sensor.connect()
        await asyncio.sleep(0.4)
        assert _received(hub) == [1] and not _errors(events)
        assert sensor.resends == 1

    run(scenario)


def test_swing_made_while_disconnected_is_fetched_after_reconnecting(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.disconnect()
        sensor.swing()
        sensor.connect()
        await asyncio.sleep(0.4)
        assert _received(hub) == [1] and not _errors(events)

    run(scenario)


def test_transfer_whose_start_is_lost_is_asked_for_again(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.send(sensor.swing()[1:])
        await asyncio.sleep(0.4)
        assert _received(hub) == [1] and not _errors(events)

    run(scenario)


def test_swings_from_before_the_server_started_are_left_alone(run):
    async def scenario(hub, sensor, events):
        sensor.swing()
        sensor.connect()
        await asyncio.sleep(0.2)
        assert sensor.resends == 0 and _received(hub) == []
        sensor.send(sensor.swing())
        await asyncio.sleep(0.2)
        assert _received(hub) == [2] and not _errors(events)

    run(scenario)


def test_swing_that_never_arrives_is_reported_once(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.answers = False
        sensor.swing()
        await asyncio.sleep(0.6)
        assert sensor.resends == server_app.MAX_RESENDS
        assert _errors(events) == ["transfer failed: no data arrived"]

    run(scenario)


def test_sensor_restart_reports_the_unsent_swing_and_starts_numbering_again(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.send(sensor.swing())
        sensor.send(sensor.swing()[:10])
        sensor.disconnect()
        sensor.count, sensor.packets = 0, []
        sensor.connect()
        assert _errors(events) == ["the sensor restarted before it was sent"]
        sensor.send(sensor.swing())  # number 1 again, but a new swing
        await asyncio.sleep(0.3)
        assert _received(hub) == [1, 1]

    run(scenario)


def test_resend_that_crosses_with_the_original_is_stored_once(run):
    async def scenario(hub, sensor, events):
        sensor.connect()
        packets = sensor.swing()
        sensor.send(packets)
        sensor.send(packets)
        await asyncio.sleep(0.2)
        assert _received(hub) == [1]

    run(scenario)


def test_slow_browser_skips_frames_but_no_events():
    async def scenario():
        client = _Client()
        client.offer({"type": "swing"}, droppable=False)
        for n in range(1000):
            client.offer({"type": "live", "n": n}, droppable=True)
        client.offer({"type": "swings_changed"}, droppable=False)
        got = [await client.next() for _ in range(3)]
        assert got == [{"type": "swing"}, {"type": "swings_changed"}, {"type": "live", "n": 999}]
        with pytest.raises(asyncio.TimeoutError):
            await asyncio.wait_for(client.next(), 0.02)

    asyncio.run(scenario())


def _slowed(monkeypatch, seconds):
    """Makes analysis take `seconds(bat)`, so that something else can happen meanwhile."""

    def slow(raw, bat):
        time.sleep(seconds(bat))
        return process_swing(raw, bat)

    monkeypatch.setattr(server_app, "process_swing", slow)


def _lengths(hub: Hub) -> list[float]:
    return [hub.swings.get(s["id"])["bat"]["length_m"] for s in hub.swings.list()]


def test_deleting_a_swing_while_it_is_reanalysed_does_not_stop_the_rest(run, monkeypatch):
    _slowed(monkeypatch, lambda bat: 0.05)

    async def scenario(hub, sensor, events):
        for n in range(1, 4):
            hub.swings.add(BLOB, RESULT, n)
        hub.settings.save(Settings(bat_length_m=0.7))
        task = asyncio.create_task(hub.reprocess_all())
        await asyncio.sleep(0.02)
        hub.swings.delete(hub.swings.list()[0]["id"])
        assert await task == 2
        assert _lengths(hub) == [0.7, 0.7]

    run(scenario)


def test_last_saved_bat_wins_when_saves_overlap(run, monkeypatch):
    _slowed(monkeypatch, lambda bat: 0.1 if bat.length_m == 0.7 else 0.0)

    async def save(hub, length):
        hub.settings.save(Settings(bat_length_m=length))
        await hub.reprocess_all()

    async def scenario(hub, sensor, events):
        for n in range(1, 4):
            hub.swings.add(BLOB, RESULT, n)
        first = asyncio.create_task(save(hub, 0.7))
        await asyncio.sleep(0.02)
        await save(hub, 0.9)
        await first
        assert _lengths(hub) == [0.9, 0.9, 0.9]

    run(scenario)


def test_swing_arriving_while_the_bat_is_changed_uses_the_new_bat(run, monkeypatch):
    _slowed(monkeypatch, lambda bat: 0.05)

    async def scenario(hub, sensor, events):
        sensor.connect()
        sensor.send(sensor.swing())
        await asyncio.sleep(0.02)
        hub.settings.save(Settings(bat_length_m=0.7))
        await hub.reprocess_all()
        await asyncio.sleep(0.3)
        assert _lengths(hub) == [0.7]

    run(scenario)


def test_damaged_files_do_not_stop_the_server(tmp_path):
    settings = tmp_path / "settings.json"
    settings.write_bytes(b"\xff\xfe\x00not text")
    assert SettingsStore(settings).current == Settings()

    good = SwingStore(tmp_path / "swings").add(BLOB, RESULT, 1)["id"]
    (tmp_path / "swings" / "20260101T000000-00001.json").write_text("[1, 2]")
    (tmp_path / "swings" / "20260101T000001-00002.json").write_text('{"id": ')
    assert [s["id"] for s in SwingStore(tmp_path / "swings").list()] == [good]


def test_port_in_use_is_explained():
    with socket.socket() as taken:
        taken.bind(("127.0.0.1", 0))
        taken.listen()
        port = taken.getsockname()[1]
        with pytest.raises(SystemExit, match=f"--port {port + 1}"):
            require_free_port("127.0.0.1", port)
    require_free_port("127.0.0.1", port)
