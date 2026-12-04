import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SecurityConsole from "./SecurityConsole";

// Tests for the Clear session data button (KAN-282).

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getInterfaces: vi.fn(),
  getExperimentalPredictions: vi.fn(),
  resetSession: vi.fn(),
}));

vi.mock("../services/captureService", () => ({
  captureService: {
    getStats: mocks.getStats,
    getInterfaces: mocks.getInterfaces,
    getExperimentalPredictions: mocks.getExperimentalPredictions,
    resetSession: mocks.resetSession,
  },
}));

vi.mock("../components/ProfileMenu", () => ({
  ProfileMenu: function ProfileMenu() {
    return null;
  },
}));

vi.mock("../components/SignatureAlertsPanel", () => ({
  default: function SignatureAlertsPanel() {
    return null;
  },
}));

const emptyStats = {
  running: false,
  interface: null,
  packet_count: 0,
  total_bytes: 0,
  observed_source_ips: 0,
  protocols: {},
  top_source_ips: [],
  recent_packets: [],
  last_packet_at: null,
  last_error: null,
};

// A stopped capture that still has data from the last session.
const stoppedStatsWithData = {
  running: false,
  interface: null,
  packet_count: 1250,
  total_bytes: 48000,
  observed_source_ips: 1,
  protocols: {
    TCP: 1250,
  },
  top_source_ips: [
    {
      ip: "192.168.1.20",
      packets: 1250,
    },
  ],
  recent_packets: [],
  last_packet_at: "2026-12-04T10:15:00",
  last_error: null,
};

const runningStats = {
  running: true,
  interface: "Wi-Fi",
  packet_count: 1250,
  total_bytes: 48000,
  observed_source_ips: 1,
  protocols: {
    TCP: 1250,
  },
  top_source_ips: [
    {
      ip: "192.168.1.20",
      packets: 1250,
    },
  ],
  recent_packets: [],
  last_packet_at: "2026-12-04T10:15:00",
  last_error: null,
};

function renderConsole() {
  render(
    <MemoryRouter>
      <SecurityConsole />
    </MemoryRouter>,
  );
}

function getClearButton() {
  return screen.getByRole("button", {
    name: "Clear session data",
  });
}

beforeEach(() => {
  mocks.getInterfaces.mockResolvedValue({
    interfaces: [
      {
        name: "Wi-Fi",
        description: "Wi-Fi",
      },
    ],
  });

  mocks.getExperimentalPredictions.mockResolvedValue({
    status: "experimental",
    capture_running: false,
    live_feature_equivalence_verified: false,
    alerts_enabled: false,
    active_flow_count: 0,
    prediction_count: 0,
    predictions: [],
  });

  mocks.resetSession.mockResolvedValue({
    status: "reset",
    message: "Capture session data cleared.",
  });

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async function json() {
        return { items: [] };
      },
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("SecurityConsole clear session data", () => {
  it("disables the button while a capture is running", async () => {
    mocks.getStats.mockResolvedValue(runningStats);

    renderConsole();

    await screen.findByText("Capture active");

    expect(getClearButton()).toBeDisabled();
    expect(mocks.resetSession).not.toHaveBeenCalled();
  });

  it("clears the displayed telemetry when clicked", async () => {
    mocks.getStats.mockResolvedValue(stoppedStatsWithData);

    renderConsole();

    // Data from the last capture is still shown after it stopped.
    expect(
      await screen.findByText("1,250"),
    ).toBeInTheDocument();

    const clearButton = getClearButton();

    expect(clearButton).not.toBeDisabled();

    // After the reset, the backend reports an empty session.
    mocks.getStats.mockResolvedValue(emptyStats);

    fireEvent.click(clearButton);

    await waitFor(() => {
      expect(mocks.resetSession).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(
        screen.queryByText("1,250"),
      ).not.toBeInTheDocument();
    });

    expect(
      screen.queryByText(/Clear session error/),
    ).not.toBeInTheDocument();
  });

  it("shows an error and keeps the data when the reset fails", async () => {
    mocks.getStats.mockResolvedValue(stoppedStatsWithData);

    mocks.resetSession.mockRejectedValue(
      new Error(
        "Stop packet capture before clearing session data.",
      ),
    );

    renderConsole();

    await screen.findByText("1,250");

    fireEvent.click(getClearButton());

    expect(
      await screen.findByText(
        "Clear session error: Stop packet capture before clearing session data.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("1,250")).toBeInTheDocument();
  });
});
