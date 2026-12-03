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
  
  // End-to-end style test of the main monitoring workflow (KAN-112).
  // The capture service is replaced with a fake, so the test does not
  // need TShark or a running backend and gives the same result every run.
  
  const mocks = vi.hoisted(() => ({
    getStats: vi.fn(),
    getInterfaces: vi.fn(),
    getExperimentalPredictions: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }));
  
  vi.mock("../services/captureService", () => ({
    captureService: {
      getStats: mocks.getStats,
      getInterfaces: mocks.getInterfaces,
      getExperimentalPredictions: mocks.getExperimentalPredictions,
      start: mocks.start,
      stop: mocks.stop,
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
  
  const stoppedStats = {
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
  
  const runningStats = {
    running: true,
    interface: "Wi-Fi",
    packet_count: 1250,
    total_bytes: 48000,
    observed_source_ips: 2,
    protocols: {
      TCP: 1000,
      UDP: 250,
    },
    top_source_ips: [
      {
        ip: "192.168.1.20",
        packets: 900,
      },
      {
        ip: "192.168.1.35",
        packets: 350,
      },
    ],
    recent_packets: [
      {
        timestamp: "2026-12-02T10:15:00",
        source_ip: "192.168.1.20",
        destination_ip: "192.168.1.1",
        protocol: "TCP",
        length: 512,
        source_port: "51000",
        destination_port: "443",
      },
    ],
    last_packet_at: "2026-12-02T10:15:00",
    last_error: null,
  };
  
  function renderConsole() {
    render(
      <MemoryRouter>
        <SecurityConsole />
      </MemoryRouter>,
    );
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
  
    mocks.getStats.mockResolvedValue(stoppedStats);
  
    mocks.getExperimentalPredictions.mockResolvedValue({
      status: "experimental",
      capture_running: false,
      live_feature_equivalence_verified: false,
      alerts_enabled: false,
      active_flow_count: 0,
      prediction_count: 0,
      predictions: [],
    });
  
    mocks.start.mockResolvedValue(undefined);
    mocks.stop.mockResolvedValue(undefined);
  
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
  
  describe("SecurityConsole monitoring workflow", () => {
    it("loads the console, starts a capture, shows live telemetry, and stops", async () => {
      renderConsole();
  
      // 1. The console loads and shows the monitoring status.
      expect(
        await screen.findByText("Capture stopped"),
      ).toBeInTheDocument();
  
      // 2. The interface list loads and Wi-Fi is selected.
      const interfaceSelect = screen.getByLabelText(
        "Capture interface",
      ) as HTMLSelectElement;
  
      await waitFor(() => {
        expect(interfaceSelect.value).toBe("Wi-Fi");
      });
  
      // 3. The user starts a capture.
      mocks.getStats.mockResolvedValue(runningStats);
  
      const startButton = screen.getByRole("button", {
        name: /Start capture/,
      });
  
      fireEvent.click(startButton);
  
      await waitFor(() => {
        expect(mocks.start).toHaveBeenCalledWith("Wi-Fi");
      });
  
      // 4. The expected capture state appears.
      expect(
        await screen.findByText("Capture active"),
      ).toBeInTheDocument();
  
      expect(
        screen.getByText("Packets are being captured"),
      ).toBeInTheDocument();
  
      // 5. Live telemetry is visible: packet count, protocols, and hosts.
      expect(screen.getByText("1,250")).toBeInTheDocument();
  
      const tcpLabels = screen.getAllByText("TCP");
      expect(tcpLabels.length).toBeGreaterThan(0);
  
      const sourceAddresses = screen.getAllByText("192.168.1.20");
      expect(sourceAddresses.length).toBeGreaterThan(0);
  
      // 6. The user stops the capture.
      mocks.getStats.mockResolvedValue(stoppedStats);
  
      const stopButton = screen.getByRole("button", {
        name: /Stop capture/,
      });
  
      fireEvent.click(stopButton);
  
      await waitFor(() => {
        expect(mocks.stop).toHaveBeenCalledTimes(1);
      });
  
      expect(
        await screen.findByText("Capture stopped"),
      ).toBeInTheDocument();
    });
  });