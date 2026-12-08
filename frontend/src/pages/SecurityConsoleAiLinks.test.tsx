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
  
  // Tests that the AI detection links open the tab AND scroll to it.
  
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
  
  const scrollIntoView = vi.fn();
  
  function renderConsole() {
    render(
      <MemoryRouter>
        <SecurityConsole />
      </MemoryRouter>,
    );
  }
  
  beforeEach(() => {
    // The test browser does not implement scrolling, so use a fake.
    Element.prototype.scrollIntoView = scrollIntoView;
  
    mocks.getInterfaces.mockResolvedValue({
      interfaces: [
        {
          name: "Wi-Fi",
          description: "Wi-Fi",
        },
      ],
    });
  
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
  
  describe("SecurityConsole AI detection links", () => {
    it("opens the AI detections tab and scrolls to it from View AI predictions", async () => {
      renderConsole();
  
      await screen.findByText("Ready to monitor");
  
      expect(
        screen.queryByText("Experimental AI detections"),
      ).not.toBeInTheDocument();
  
      const link = screen.getByRole("button", {
        name: /View AI predictions/,
      });
  
      fireEvent.click(link);
  
      expect(
        await screen.findByText("Experimental AI detections"),
      ).toBeInTheDocument();
  
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      });
    });
  
    it("opens the AI detections tab and scrolls to it from the sidebar", async () => {
      renderConsole();
  
      await screen.findByText("Ready to monitor");
  
      const link = screen.getByRole("button", {
        name: /AI detections \(Experimental\)/,
      });
  
      fireEvent.click(link);
  
      expect(
        await screen.findByText("Experimental AI detections"),
      ).toBeInTheDocument();
  
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      });
    });
  });