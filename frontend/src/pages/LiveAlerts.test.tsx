import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LiveAlerts from "./LiveAlerts";

const mocks = vi.hoisted(() => ({
  getSignatureAlerts: vi.fn(),
}));

vi.mock("../services/captureService", () => ({
  captureService: {
    getSignatureAlerts: mocks.getSignatureAlerts,
  },
}));

const portScanAlert = {
  detected: true,
  attack_type: "port_scan",
  severity: "high",
  reason: "25 unique ports contacted within 10 seconds",
  rule_id: "SIG-PORT-SCAN",
  source_ip: "10.0.0.50",
  destination_ip: "10.0.0.5",
  ports_scanned: 25,
  timestamp: "not-a-date",
  event_type: "signature_alert",
  status: "open",
  threat_score: 85,
  classification: "high",
  detection_method: "signature",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LiveAlerts", () => {
  it("shows alerts returned by the backend", async () => {
    mocks.getSignatureAlerts.mockResolvedValue({
      status: "ok",
      capture_running: true,
      alert_count: 1,
      alerts: [portScanAlert],
    });

    render(<LiveAlerts />);

    expect(
      await screen.findByText("Port Scan"),
    ).toBeInTheDocument();

    expect(screen.getByText("10.0.0.50")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.5")).toBeInTheDocument();
    expect(screen.getByText("HIGH")).toBeInTheDocument();
    expect(screen.getByText("85 / 100")).toBeInTheDocument();
    expect(screen.getByText("25")).toBeInTheDocument();
    expect(
      screen.getByText(
        "25 unique ports contacted within 10 seconds",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Network capture is running/),
    ).toBeInTheDocument();
  });

  it("does not show the old sample alerts", async () => {
    mocks.getSignatureAlerts.mockResolvedValue({
      status: "ok",
      capture_running: false,
      alert_count: 0,
      alerts: [],
    });

    render(<LiveAlerts />);

    expect(
      await screen.findByText("No security alerts available."),
    ).toBeInTheDocument();

    expect(
      screen.queryByText("192.168.1.21"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Suspicious Traffic"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Network capture is stopped/),
    ).toBeInTheDocument();
  });

  it("shows an error when alerts cannot be loaded", async () => {
    mocks.getSignatureAlerts.mockRejectedValue(
      new Error("Request failed: 500"),
    );

    render(<LiveAlerts />);

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent(
      "Unable to load security alerts: Request failed: 500",
    );
  });
});
