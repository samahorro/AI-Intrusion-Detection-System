import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SecurityConsole from "./SecurityConsole";

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getInterfaces: vi.fn(),
  getExperimentalPredictions: vi.fn(),
}));

vi.mock("../services/captureService", () => ({
  captureService: {
    getStats: mocks.getStats,
    getInterfaces: mocks.getInterfaces,
    getExperimentalPredictions: mocks.getExperimentalPredictions,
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

function renderConsole() {
  render(
    <MemoryRouter>
      <SecurityConsole />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.getStats.mockResolvedValue({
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

describe("SecurityConsole monitoring context", () => {
  it("labels network activity as telemetry rather than confirmed attacks", () => {
    mocks.getInterfaces.mockResolvedValue({
      interfaces: [],
    });

    renderConsole();

    expect(
      screen.getByRole("note"),
    ).toHaveTextContent(
      "This is traffic telemetry, not confirmed attacks.",
    );
  });
});

describe("SecurityConsole capture interface errors", () => {
  it("keeps showing the interface error after statistics load", async () => {
    mocks.getInterfaces.mockRejectedValue(
      new Error("TShark could not be found."),
    );

    renderConsole();

    const message = await screen.findByText(
      "Capture interface error: TShark could not be found.",
    );

    expect(message).toBeInTheDocument();
    expect(mocks.getStats).toHaveBeenCalled();
    expect(
      screen.getByText("Interfaces unavailable"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Ready to monitor"),
    ).not.toBeInTheDocument();
  });

  it("shows no interface error when interfaces load", async () => {
    mocks.getInterfaces.mockResolvedValue({
      interfaces: [
        {
          name: "Wi-Fi",
          description: "Wi-Fi",
        },
      ],
    });

    renderConsole();

    const hint = await screen.findByText("Ready to monitor");

    expect(hint).toBeInTheDocument();
    expect(
      screen.queryByText(/Capture interface error/),
    ).not.toBeInTheDocument();
  });
});