"""KAN-282: Clear capture session data."""

from datetime import UTC, datetime

from backend.app.capture import routes as capture_routes


def make_scan_packet(port):
    return {
        "timestamp": datetime.now(UTC).isoformat(),
        "source_ip": "192.0.2.10",
        "destination_ip": "192.0.2.20",
        "source_port": 50000,
        "destination_port": port,
        "protocol": "TCP",
        "length": 60,
        "tcp_syn": True,
        "tcp_ack": False,
        "tcp_fin": False,
        "tcp_rst": False,
    }


def fill_session_with_data(service):
    """Put packet statistics and one port-scan alert in memory."""
    service.packet_count = 125
    service.total_bytes = 9000
    service.protocols["TCP"] = 125
    service.source_ips["192.0.2.10"] = 125

    for port in range(20, 40):
        service.flow_bridge.add_packet(make_scan_packet(port))


def test_reset_clears_stats_and_alerts_when_stopped(
    authenticated_client,
    monkeypatch,
):
    service = capture_routes.capture_service

    monkeypatch.setattr(service, "is_running", lambda: False)

    fill_session_with_data(service)

    assert service.packet_count == 125
    assert len(service.flow_bridge.get_alerts()) == 1

    response = authenticated_client.post("/capture/reset")

    assert response.status_code == 200
    assert response.json() == {
        "status": "reset",
        "message": "Capture session data cleared.",
    }

    stats = authenticated_client.get("/capture/stats").json()

    assert stats["packet_count"] == 0
    assert stats["total_bytes"] == 0
    assert stats["protocols"] == {}
    assert stats["top_source_ips"] == []
    assert stats["recent_packets"] == []

    alerts = authenticated_client.get("/capture/alerts").json()

    assert alerts["alert_count"] == 0
    assert alerts["alerts"] == []


def test_reset_is_refused_while_capture_is_running(
    authenticated_client,
    monkeypatch,
):
    service = capture_routes.capture_service

    fill_session_with_data(service)

    monkeypatch.setattr(service, "is_running", lambda: True)

    response = authenticated_client.post("/capture/reset")

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Stop packet capture before clearing session data."
    )

    # Nothing was cleared.
    assert service.packet_count == 125
    assert len(service.flow_bridge.get_alerts()) == 1

    # Clean up so other tests start from an empty session.
    monkeypatch.setattr(service, "is_running", lambda: False)
    service.reset_session()


def test_reset_succeeds_when_session_is_already_empty(
    authenticated_client,
    monkeypatch,
):
    service = capture_routes.capture_service

    monkeypatch.setattr(service, "is_running", lambda: False)

    first = authenticated_client.post("/capture/reset")
    second = authenticated_client.post("/capture/reset")

    assert first.status_code == 200
    assert second.status_code == 200


def test_reset_requires_authentication(client):
    response = client.post("/capture/reset")

    assert response.status_code == 401
    assert response.json()["detail"] == (
        "Authentication required."
    )
